import { google } from "googleapis";
import { ANALYSIS_HEADERS } from "./csvDataset.js";

function loadCredentials() {
  const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!json) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is required for Google Sheets storage.");
  }
  return JSON.parse(json);
}

async function getSheetsClient() {
  const credentials = loadCredentials();
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"]
  });

  return google.sheets({
    version: "v4",
    auth: await auth.getClient()
  });
}

export async function appendSheetRow(spreadsheetId, sheetName, row) {
  const sheets = await getSheetsClient();
  const values = [ANALYSIS_HEADERS.map((header) => row[header] ?? "")];

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${sheetName}!A:G`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values }
  });

  return row;
}

export async function updateSheetRow(spreadsheetId, sheetName, keyField, keyValue, updates) {
  if (keyField !== "Business Name") {
    throw new Error("Google Sheets updater currently supports keyField='Business Name' only.");
  }

  const sheets = await getSheetsClient();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetName}!A:G`
  });

  const rows = response.data.values ?? [];
  if (!rows.length) {
    throw new Error("The target sheet is empty.");
  }

  const headers = rows[0];
  const businessNameIndex = headers.indexOf("Business Name");
  if (businessNameIndex === -1) {
    throw new Error("The Google Sheet must contain a 'Business Name' header.");
  }

  const rowIndex = rows.findIndex(
    (row, index) => index > 0 && String(row[businessNameIndex] ?? "") === String(keyValue ?? "")
  );

  if (rowIndex === -1) {
    throw new Error(`No row found for ${keyField}=${keyValue}`);
  }

  const current = Object.fromEntries(headers.map((header, index) => [header, rows[rowIndex][index] ?? ""]));
  const merged = { ...current, ...updates };
  const values = [headers.map((header) => merged[header] ?? "")];

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${sheetName}!A${rowIndex + 1}:G${rowIndex + 1}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values }
  });

  return merged;
}
