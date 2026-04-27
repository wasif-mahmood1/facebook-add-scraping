import path from "node:path";
import { fileURLToPath } from "node:url";

export function normalizeWhitespace(value = "") {
  return String(value).replace(/\u200b/g, " ").replace(/\s+/g, " ").trim();
}

export function uniqueBy(items, keyFn) {
  const seen = new Set();
  const result = [];

  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(item);
  }

  return result;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseDateLabel(label = "") {
  const cleaned = normalizeWhitespace(label);
  if (!cleaned) {
    return "";
  }

  const parsed = new Date(cleaned);
  if (Number.isNaN(parsed.getTime())) {
    return cleaned;
  }

  return parsed.toISOString();
}

export function daysBetween(startLabel) {
  const parsed = new Date(startLabel);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const diffMs = Date.now() - parsed.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function toArray(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (value === undefined || value === null || value === "") {
    return [];
  }
  return [value];
}

export function pickFirstNonEmpty(values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== "") {
      return value;
    }
  }
  return "";
}

export function isFacebookUrl(url = "") {
  return /facebook\.com|fb\.me|instagram\.com/i.test(url);
}

export function resolveProjectPath(...segments) {
  const currentFile = fileURLToPath(import.meta.url);
  const root = path.resolve(path.dirname(currentFile), "..", "..");
  return path.resolve(root, ...segments);
}
