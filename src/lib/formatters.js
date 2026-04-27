import {
  daysBetween,
  isFacebookUrl,
  normalizeWhitespace,
  parseDateLabel,
  pickFirstNonEmpty,
  toArray,
  uniqueBy
} from "./helpers.js";

function recursiveFindAds(value, found = []) {
  if (Array.isArray(value)) {
    for (const item of value) {
      recursiveFindAds(item, found);
    }
    return found;
  }

  if (value && typeof value === "object") {
    if (value.ad_archive_id || value.adArchiveID) {
      found.push(value);
    }

    for (const nested of Object.values(value)) {
      recursiveFindAds(nested, found);
    }
  }

  return found;
}

function parseDomText(text) {
  const normalized = normalizeWhitespace(text);
  const adId = normalized.match(/Library ID:\s*(\d+)/i)?.[1] ?? "";
  const pageName = normalized.match(/See ad details\s+(.+?)\s+Sponsored\b/i)?.[1] ?? "";
  const rangeMatch = normalized.match(
    /(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})\s*-\s*(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/
  );
  const startedOn = normalized.match(/Started running on\s+(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/i)?.[1] ?? "";
  const ctaMatch = normalized.match(
    /\b(Learn more|Shop now|Get quote|Sign up|Send message|Contact us|Apply now|Get directions|See more|Watch more|Get in touch|Visit Instagram profile)\b/i
  );

  let adCopy = normalized.split(/\bSponsored\b/i)[1] ?? normalized;
  adCopy = normalizeWhitespace(adCopy);

  return {
    adId,
    pageName: normalizeWhitespace(pageName),
    startDateLabel: rangeMatch?.[1] ?? startedOn,
    endDateLabel: rangeMatch?.[2] ?? "",
    ctaText: ctaMatch?.[1] ?? "",
    adCopy
  };
}

function detectCreativeType(rawAd) {
  const snapshot = rawAd.snapshot ?? {};
  const cards = Array.isArray(snapshot.cards) ? snapshot.cards : [];
  const firstCard = cards[0] ?? {};

  if (rawAd.creative_type) {
    return rawAd.creative_type;
  }
  if (firstCard.video_hd_url || firstCard.video_sd_url || firstCard.video_preview_image_url) {
    return "video";
  }
  if (firstCard.original_image_url || firstCard.resized_image_url) {
    return "image";
  }
  if (snapshot.videos?.length) {
    return "video";
  }
  if (snapshot.images?.length) {
    return "image";
  }
  if (rawAd._dom?.hasVideo) {
    return "video";
  }
  return "unknown";
}

function detectLandingPageUrl(rawAd) {
  const snapshot = rawAd.snapshot ?? {};
  const cards = Array.isArray(snapshot.cards) ? snapshot.cards : [];
  const firstCard = cards[0] ?? {};
  const candidates = [
    snapshot.link_url,
    firstCard.link_url,
    ...(rawAd._dom?.anchors ?? []),
    rawAd.url
  ].filter(Boolean);

  return candidates.find((candidate) => !isFacebookUrl(candidate)) ?? candidates[0] ?? "";
}

function detectPlatforms(rawAd) {
  const platformSet = new Set();

  for (const value of toArray(rawAd.publisher_platform)) {
    if (value) {
      platformSet.add(String(value));
    }
  }

  for (const value of toArray(rawAd.platforms)) {
    if (value) {
      platformSet.add(String(value));
    }
  }

  return Array.from(platformSet);
}

function cleanAdCopy(rawAd) {
  const snapshot = rawAd.snapshot ?? {};
  const bodyText = normalizeWhitespace(snapshot.body?.text ?? "");
  const title = normalizeWhitespace(snapshot.title ?? "");
  const caption = normalizeWhitespace(snapshot.caption ?? "");
  const firstCard = Array.isArray(snapshot.cards) ? snapshot.cards[0] ?? {} : {};
  const firstCardBody = normalizeWhitespace(firstCard.body ?? "");
  const firstCardTitle = normalizeWhitespace(firstCard.title ?? "");

  const combined = [bodyText, title, firstCardTitle, firstCardBody, caption]
    .filter(Boolean)
    .join(" | ");

  return normalizeWhitespace(combined);
}

export function formatRawAd(rawAd) {
  const snapshot = rawAd.snapshot ?? {};
  const pageName = normalizeWhitespace(rawAd.page_name ?? snapshot.page_name ?? "");
  const adCopy = cleanAdCopy(rawAd);
  const landingPageUrl = detectLandingPageUrl(rawAd);
  const creativeType = detectCreativeType(rawAd);
  const startDateLabel = rawAd.start_date_formatted ?? "";
  const endDateLabel = rawAd.end_date_formatted ?? "";
  const startDateIso = rawAd.start_date ? new Date(Number(rawAd.start_date) * 1000).toISOString() : parseDateLabel(startDateLabel);
  const endDateIso = rawAd.end_date ? new Date(Number(rawAd.end_date) * 1000).toISOString() : parseDateLabel(endDateLabel);

  return {
    ad_id: String(rawAd.ad_archive_id ?? rawAd.adArchiveID ?? ""),
    page_name: pageName,
    ad_copy: adCopy,
    ad_creative_type: creativeType,
    ad_start_date: startDateIso || startDateLabel,
    ad_end_date: endDateIso || endDateLabel,
    platforms: detectPlatforms(rawAd),
    landing_page_url: landingPageUrl,
    cta_text: snapshot.cta_text ?? snapshot.cards?.[0]?.cta_text ?? "",
    ad_library_url: rawAd.ad_library_url ?? `https://www.facebook.com/ads/library/?id=${rawAd.ad_archive_id ?? rawAd.adArchiveID ?? ""}`,
    is_active: Boolean(rawAd.is_active),
    page_id: rawAd.page_id ?? snapshot.page_id ?? "",
    page_profile_url: snapshot.page_profile_uri ?? "",
    search_query: rawAd._search_query ?? "",
    country: rawAd._country ?? "",
    raw: rawAd
  };
}

export function formatDomAd(rawDomAd) {
  const parsed = parseDomText(rawDomAd.text ?? "");
  const landingPageUrl =
    rawDomAd.anchors?.find((candidate) => !isFacebookUrl(candidate)) ??
    rawDomAd.anchors?.[0] ??
    "";

  return {
    ad_id: parsed.adId,
    page_name: parsed.pageName,
    ad_copy: parsed.adCopy,
    ad_creative_type: rawDomAd.hasVideo ? "video" : rawDomAd.images?.length ? "image" : "unknown",
    ad_start_date: parseDateLabel(parsed.startDateLabel) || parsed.startDateLabel,
    ad_end_date: parseDateLabel(parsed.endDateLabel) || parsed.endDateLabel,
    platforms: rawDomAd.platforms ?? [],
    landing_page_url: landingPageUrl,
    cta_text: parsed.ctaText,
    ad_library_url: parsed.adId ? `https://www.facebook.com/ads/library/?id=${parsed.adId}` : "",
    is_active: /^active\b/i.test(normalizeWhitespace(rawDomAd.text ?? "")),
    page_id: "",
    page_profile_url: rawDomAd.anchors?.[0] ?? "",
    search_query: rawDomAd.search_query ?? "",
    country: rawDomAd.country ?? "",
    raw: rawDomAd
  };
}

export function flattenAdsForAnalysis(ads, businessName = "") {
  const deduped = uniqueBy(
    ads.filter((ad) => ad.ad_id),
    (ad) => ad.ad_id
  );

  const creativeTypeCounts = deduped.reduce((accumulator, ad) => {
    const key = ad.ad_creative_type || "unknown";
    accumulator[key] = (accumulator[key] ?? 0) + 1;
    return accumulator;
  }, {});

  const platformMix = Array.from(
    new Set(
      deduped.flatMap((ad) => (Array.isArray(ad.platforms) ? ad.platforms : [])).filter(Boolean)
    )
  );

  const longestRunningAd = deduped
    .map((ad) => ({
      ad_id: ad.ad_id,
      page_name: ad.page_name,
      running_days: daysBetween(ad.ad_start_date)
    }))
    .filter((ad) => ad.running_days !== null)
    .sort((left, right) => right.running_days - left.running_days)[0] ?? null;

  return {
    business_name: businessName || pickFirstNonEmpty(deduped.map((ad) => ad.page_name)),
    multiple_ads: deduped.length > 1 ? "Yes" : "No",
    ad_count: deduped.length,
    creative_type_breakdown: creativeTypeCounts,
    platform_mix: platformMix,
    longest_running_ad: longestRunningAd,
    ads: deduped.map((ad) => ({
      ...ad,
      running_days: daysBetween(ad.ad_start_date)
    }))
  };
}

export function extractAdsFromPayload(payload) {
  return recursiveFindAds(payload);
}
