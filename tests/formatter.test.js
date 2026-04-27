import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

import { flattenAdsForAnalysis, formatDomAd } from "../src/lib/formatters.js";
import { readCsvRows, saveAnalysisRow, updateAnalysisRow } from "../src/storage/csvDataset.js";
import { resolveProjectPath } from "../src/lib/helpers.js";

test("formatDomAd maps DOM extracted fields", () => {
  const ad = formatDomAd({
    text: "Active Library ID: 123 Started running on 7 Oct 2025 Platforms Open Drop-down See ad details Aussie Oncall Plumbing Sponsored Same-day plumbing help Learn more",
    anchors: ["https://aussieoncallplumbing.com.au/"],
    images: ["https://example.com/image.jpg"],
    hasVideo: false,
    country: "AU",
    search_query: "plumbing"
  });

  assert.equal(ad.ad_id, "123");
  assert.equal(ad.page_name, "Aussie Oncall Plumbing");
  assert.equal(ad.ad_creative_type, "image");
  assert.equal(ad.landing_page_url, "https://aussieoncallplumbing.com.au/");
});

test("flattenAdsForAnalysis creates summary flags", () => {
  const result = flattenAdsForAnalysis([
    {
      ad_id: "1",
      page_name: "North Lakes Plumbing",
      ad_creative_type: "image",
      ad_start_date: "2025-01-01T00:00:00.000Z",
      platforms: ["FACEBOOK"]
    },
    {
      ad_id: "2",
      page_name: "North Lakes Plumbing",
      ad_creative_type: "video",
      ad_start_date: "2025-02-01T00:00:00.000Z",
      platforms: ["INSTAGRAM"]
    }
  ]);

  assert.equal(result.multiple_ads, "Yes");
  assert.equal(result.ad_count, 2);
  assert.equal(result.creative_type_breakdown.image, 1);
  assert.equal(result.creative_type_breakdown.video, 1);
});

test("csv dataset can save and update analysis rows", async () => {
  const target = resolveProjectPath("output", "test-analysis.csv");
  await fs.rm(target, { force: true });

  await saveAnalysisRow(target, {
    "Business Name": "Aussie Oncall Plumbing",
    "Ad Weakness": "Static creatives only",
    "Landing Page Weakness": "Weak above-the-fold CTA",
    "Website Issues": "Slow mobile layout",
    "Missed Opportunities": "No retargeting",
    "Pitch Angle": "Fresh creative plus funnel cleanup",
    "Priority": "HOT"
  });

  const updated = await updateAnalysisRow(target, "Business Name", "Aussie Oncall Plumbing", {
    "Priority": "WARM"
  });

  assert.equal(updated["Priority"], "WARM");
  await fs.rm(target, { force: true });
});

test("saveAnalysisRow upserts instead of duplicating the same business", async () => {
  const target = resolveProjectPath("output", "test-analysis-upsert.csv");
  await fs.rm(target, { force: true });

  await saveAnalysisRow(target, {
    "Business Name": "Aussie Oncall Plumbing",
    "Ad Weakness": "Static creatives only",
    "Landing Page Weakness": "Weak CTA",
    "Website Issues": "Slow mobile layout",
    "Missed Opportunities": "No retargeting",
    "Pitch Angle": "Refresh creative",
    "Priority": "HOT"
  });

  await saveAnalysisRow(target, {
    "Business Name": "Aussie Oncall Plumbing",
    "Ad Weakness": "Updated weakness",
    "Landing Page Weakness": "Updated CTA issue",
    "Website Issues": "Updated issue",
    "Missed Opportunities": "Updated opportunity",
    "Pitch Angle": "Updated pitch",
    "Priority": "WARM"
  });

  const rows = await readCsvRows(target);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]["Priority"], "WARM");
  assert.equal(rows[0]["Ad Weakness"], "Updated weakness");

  await fs.rm(target, { force: true });
});
