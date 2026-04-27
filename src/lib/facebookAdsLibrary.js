import fs from "node:fs";
import { chromium } from "playwright";
import { extractAdsFromPayload, flattenAdsForAnalysis, formatDomAd, formatRawAd } from "./formatters.js";
import { normalizeWhitespace, sleep, uniqueBy } from "./helpers.js";

function buildSearchUrl({ query, country = "AU", activeStatus = "all" }) {
  const params = new URLSearchParams({
    active_status: activeStatus,
    ad_type: "all",
    country,
    is_targeted_country: "false",
    media_type: "all",
    q: query,
    search_type: "keyword_unordered"
  });

  return `https://www.facebook.com/ads/library/?${params.toString()}`;
}

function resolveChromiumExecutablePath() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    "C:\\Users\\Hp\\AppData\\Local\\ms-playwright\\chromium-1208\\chrome-win64\\chrome.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Chromium\\Application\\chrome.exe"
  ].filter(Boolean);

  return candidates.find((candidate) => fs.existsSync(candidate)) ?? undefined;
}

async function extractDomAds(page, query, country) {
  const buttons = page.getByText("See ad details");
  const count = await buttons.count();
  const rows = [];

  for (let index = 0; index < count; index += 1) {
    const button = buttons.nth(index);

    try {
      const payload = await button.evaluate((el) => {
        let node = el;
        let chosen = el.parentElement || el;

        for (let i = 0; i < 12 && node; i += 1) {
          node = node.parentElement;
          if (!node) {
            break;
          }

          const text = (node.innerText || "").trim();
          const matches = (text.match(/Library ID:/g) || []).length;
          if (matches === 1 && text.includes("Sponsored")) {
            chosen = node;
            break;
          }
        }

        const text = (chosen.innerText || "").trim();
        const anchors = Array.from(chosen.querySelectorAll("a"))
          .map((anchor) => anchor.href)
          .filter(Boolean);
        const images = Array.from(chosen.querySelectorAll("img"))
          .map((image) => image.src)
          .filter(Boolean);
        const hasVideo = Boolean(chosen.querySelector("video")) || /0:00\s*\/\s*\d/.test(text);

        return { text, anchors, images, hasVideo };
      });

      const normalized = normalizeWhitespace(payload.text ?? "");
      if (!normalized.includes("Library ID:")) {
        continue;
      }

      rows.push({
        ...payload,
        search_query: query,
        country
      });
    } catch {
      continue;
    }
  }

  return uniqueBy(
    rows.map((row) => formatDomAd(row)).filter((row) => row.ad_id),
    (row) => row.ad_id
  );
}

async function captureStructuredAds(page, query, country) {
  const captured = new Map();

  page.on("response", async (response) => {
    const contentType = response.headers()["content-type"] ?? "";
    if (!contentType.includes("json")) {
      return;
    }

    try {
      const payload = await response.json();
      const ads = extractAdsFromPayload(payload);
      for (const ad of ads) {
        const adId = String(ad.ad_archive_id ?? ad.adArchiveID ?? "");
        if (!adId) {
          continue;
        }
        captured.set(adId, {
          ...ad,
          _search_query: query,
          _country: country
        });
      }
    } catch {
      // Ignore non-JSON and partial payload failures.
    }
  });

  return captured;
}

async function autoScroll(page, maxScrolls, scrollWaitMs) {
  for (let index = 0; index < maxScrolls; index += 1) {
    await page.mouse.wheel(0, 5000);
    await sleep(scrollWaitMs + Math.floor(Math.random() * 700));
  }
}

export async function searchAds({
  query,
  country = "AU",
  activeStatus = "all",
  maxAds = 50,
  maxScrolls = 18,
  scrollWaitMs = 2200,
  headless = true
}) {
  if (!query) {
    throw new Error("searchAds requires a query.");
  }

  const executablePath = resolveChromiumExecutablePath();
  const browser = await chromium.launch({
    headless,
    executablePath
  });
  const context = await browser.newContext({
    locale: "en-AU",
    timezoneId: "Australia/Sydney",
    viewport: { width: 1440, height: 1800 }
  });
  const page = await context.newPage();
  const captured = await captureStructuredAds(page, query, country);

  const url = buildSearchUrl({ query, country, activeStatus });
  await page.goto(url, { waitUntil: "networkidle", timeout: 120000 });
  await autoScroll(page, maxScrolls, scrollWaitMs);
  await page.waitForTimeout(1500);

  let ads = Array.from(captured.values()).map((ad) => formatRawAd(ad));
  if (!ads.length) {
    ads = await extractDomAds(page, query, country);
  }

  await browser.close();

  const dedupedAds = uniqueBy(ads, (ad) => ad.ad_id).slice(0, maxAds);
  return {
    query,
    country,
    active_status: activeStatus,
    total_ads: dedupedAds.length,
    ads: dedupedAds,
    summary: flattenAdsForAnalysis(dedupedAds)
  };
}

export async function getAdsByPage({
  pageName,
  country = "AU",
  maxAds = 100,
  activeStatus = "active",
  headless = true
}) {
  if (!pageName) {
    throw new Error("getAdsByPage requires a pageName.");
  }

  const result = await searchAds({
    query: pageName,
    country,
    activeStatus,
    maxAds,
    headless
  });

  const normalizedTarget = normalizeWhitespace(pageName).toLowerCase();
  const exact = result.ads.filter(
    (ad) => normalizeWhitespace(ad.page_name).toLowerCase() === normalizedTarget
  );
  const partial = result.ads.filter((ad) =>
    normalizeWhitespace(ad.page_name).toLowerCase().includes(normalizedTarget)
  );
  const filtered = exact.length ? exact : partial;

  return {
    ...result,
    page_name: pageName,
    total_ads: filtered.length,
    ads: filtered,
    summary: flattenAdsForAnalysis(filtered, pageName)
  };
}
