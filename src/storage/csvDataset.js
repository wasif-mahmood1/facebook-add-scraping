import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";

export const ANALYSIS_HEADERS = [
  "Business Name",
  "Ad Weakness",
  "Landing Page Weakness",
  "Website Issues",
  "Missed Opportunities",
  "Pitch Angle",
  "Priority"
];

function normalizeKey(value) {
  return String(value ?? "").trim().toLowerCase();
}

async function ensureDirectory(filePath) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

export async function readCsvRows(filePath) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return parse(raw, {
      columns: true,
      skip_empty_lines: true,
      bom: true
    });
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export async function writeCsvRows(filePath, rows) {
  await ensureDirectory(filePath);

  const headers = Array.from(
    new Set([
      ...ANALYSIS_HEADERS,
      ...rows.flatMap((row) => Object.keys(row))
    ])
  );

  const output = stringify(rows, {
    header: true,
    columns: headers,
    bom: true
  });

  await fs.writeFile(filePath, output, "utf8");
}

export async function saveAnalysisRow(
  filePath,
  row,
  { uniqueByField = "Business Name", overwriteExisting = true } = {}
) {
  const rows = await readCsvRows(filePath);
  const normalizedIncomingKey = normalizeKey(row[uniqueByField]);

  if (normalizedIncomingKey) {
    const existingIndex = rows.findIndex(
      (existingRow) => normalizeKey(existingRow[uniqueByField]) === normalizedIncomingKey
    );

    if (existingIndex !== -1) {
      const nextRow = overwriteExisting ? { ...rows[existingIndex], ...row } : rows[existingIndex];
      rows[existingIndex] = nextRow;
      await writeCsvRows(filePath, rows);
      return nextRow;
    }
  }

  rows.push(row);
  await writeCsvRows(filePath, rows);
  return row;
}

export async function updateAnalysisRow(filePath, keyField, keyValue, updates) {
  const rows = await readCsvRows(filePath);
  const index = rows.findIndex((row) => String(row[keyField] ?? "") === String(keyValue ?? ""));

  if (index === -1) {
    throw new Error(`No row found for ${keyField}=${keyValue}`);
  }

  const updatedRow = { ...rows[index], ...updates };
  rows[index] = updatedRow;
  await writeCsvRows(filePath, rows);
  return updatedRow;
}
