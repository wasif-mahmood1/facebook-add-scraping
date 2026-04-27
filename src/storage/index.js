import { resolveProjectPath } from "../lib/helpers.js";
import { appendSheetRow, updateSheetRow } from "./googleSheets.js";
import { saveAnalysisRow, updateAnalysisRow } from "./csvDataset.js";

function resolveCsvPath(customPath) {
  return customPath ? resolveProjectPath(customPath) : resolveProjectPath("output", "analysis", "enriched_ads_analysis.csv");
}

export async function saveAnalysis({ storage = "csv", row, csvPath, spreadsheetId, sheetName = "Sheet1" }) {
  if (storage === "google_sheets") {
    if (!spreadsheetId) {
      throw new Error("spreadsheetId is required for Google Sheets storage.");
    }
    return appendSheetRow(spreadsheetId, sheetName, row);
  }

  return saveAnalysisRow(resolveCsvPath(csvPath), row, {
    uniqueByField: "Business Name",
    overwriteExisting: true
  });
}

export async function updateExistingEntry({
  storage = "csv",
  keyField = "Business Name",
  keyValue,
  updates,
  csvPath,
  spreadsheetId,
  sheetName = "Sheet1"
}) {
  if (storage === "google_sheets") {
    if (!spreadsheetId) {
      throw new Error("spreadsheetId is required for Google Sheets storage.");
    }
    return updateSheetRow(spreadsheetId, sheetName, keyField, keyValue, updates);
  }

  return updateAnalysisRow(resolveCsvPath(csvPath), keyField, keyValue, updates);
}
