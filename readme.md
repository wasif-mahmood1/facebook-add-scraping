# Facebook Ads Library MCP Server

An MCP server that lets an MCP-compatible client search Meta's public Facebook Ads Library, normalize ad data for analysis, and save enriched lead notes to CSV or Google Sheets.

The project also includes the original Python scraper in `facebook_ads_bot.py` for command-line scraping and JSON-to-CSV conversion.

## What It Does

- Searches Facebook Ads Library by keyword or business name with Playwright.
- Extracts ad IDs, page names, copy, creative type, dates, platforms, CTAs, and landing-page URLs.
- Deduplicates and formats ads into analysis-ready JSON.
- Saves analysis rows to a local CSV file.
- Optionally writes and updates rows in Google Sheets.
- Includes Node and Python tests for the core formatting/export behavior.

## Project Structure

```text
.
|-- src/
|   |-- server.js                  # MCP server entrypoint
|   |-- lib/
|   |   |-- facebookAdsLibrary.js  # Playwright Ads Library scraper
|   |   |-- formatters.js          # Ad normalization and analysis formatting
|   |   `-- helpers.js             # Shared helpers
|   `-- storage/
|       |-- csvDataset.js          # Local CSV read/write/upsert support
|       |-- googleSheets.js        # Optional Google Sheets support
|       `-- index.js               # Storage routing
|-- tests/
|   |-- formatter.test.js          # Node tests
|   `-- test_export.py             # Python tests
|-- facebook_ads_bot.py            # Optional Python scraper utility
|-- keywords.txt                   # Example keyword list
|-- package.json
`-- requirements.txt
```

## Important Notes

This project uses browser automation against Meta's public Ads Library page. Meta can change the page structure at any time, so scraper selectors may occasionally need maintenance.

Use the project responsibly and follow Meta's terms, applicable laws, and any rate limits that apply to your use case.

Generated scrape files are written under `output/` by default and are intentionally ignored by Git. Local lead CSVs, local summaries, `.env` files, and service account JSON files are also ignored so private analysis and credentials do not get pushed.

## Requirements

- Node.js 20 or newer
- npm
- Git
- Python 3.10 or newer, only if you want to use the Python scraper
- An MCP-compatible client such as Claude Desktop, Cursor, or another host that supports stdio MCP servers

## Fresh Setup

Clone the repo and install the Node dependencies:

```powershell
git clone https://github.com/wasif-mahmood1/facebook-add-scraping.git
cd facebook-add-scraping
npm.cmd install
npx.cmd playwright install chromium
```

If you also want to use the Python scraper:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m playwright install chromium
```

On macOS or Linux, use `npm` instead of `npm.cmd` and activate the Python environment with `source .venv/bin/activate`.

## Run the MCP Server

```powershell
npm.cmd start
```

The server uses stdio transport. You normally do not run it manually for daily use; your MCP client starts it automatically using the config below.

## MCP Client Configuration

Add this server to your MCP client config, replacing the path with the absolute path to this project on your machine:

```json
{
  "mcpServers": {
    "facebook-ads-library": {
      "command": "node",
      "args": ["C:/path/to/facebook data scrapping/src/server.js"]
    }
  }
}
```

For this workspace, the path currently looks like:

```json
{
  "mcpServers": {
    "facebook-ads-library": {
      "command": "node",
      "args": ["C:/Users/Hp/Music/facebook data scrapping/src/server.js"]
    }
  }
}
```

Restart your MCP client after updating the config.

## Available MCP Tools

### `search_ads`

Searches Ads Library by keyword or business name.

```json
{
  "query": "Aussie Oncall Plumbing",
  "country": "AU",
  "activeStatus": "active",
  "maxAds": 25,
  "headless": true
}
```

Returns:

- `query`
- `country`
- `active_status`
- `total_ads`
- `ads`
- `summary`

### `get_ads_by_page`

Searches by page name and filters results toward that page.

```json
{
  "page_name": "Aussie Oncall Plumbing",
  "country": "AU",
  "activeStatus": "active",
  "maxAds": 50
}
```

### `format_ads_for_analysis`

Deduplicates and formats ads into a compact analysis object.

```json
{
  "business_name": "Aussie Oncall Plumbing",
  "ads": []
}
```

Pass the `ads` array returned by `search_ads` or `get_ads_by_page`.

### `save_analysis`

Saves an enriched analysis row to CSV by default.

```json
{
  "storage": "csv",
  "row": {
    "Business Name": "Aussie Oncall Plumbing",
    "Ad Weakness": "Mostly static creatives and repetitive hooks.",
    "Landing Page Weakness": "Weak urgency and no clear proof stack.",
    "Website Issues": "Mobile lead form is buried too far down.",
    "Missed Opportunities": "No video ads, no retargeting angle, no offer urgency.",
    "Pitch Angle": "Your ads are running, but the creative and funnel leave money on the table. We can improve lead quality with stronger hooks and a tighter landing page.",
    "Priority": "HOT"
  }
}
```

Default CSV output:

```text
output/analysis/enriched_ads_analysis.csv
```

You can override it with `csvPath`:

```json
{
  "storage": "csv",
  "csvPath": "output/analysis/custom-file.csv",
  "row": {
    "Business Name": "Example Business",
    "Ad Weakness": "Weak hook",
    "Landing Page Weakness": "CTA is unclear",
    "Website Issues": "Slow page",
    "Missed Opportunities": "No retargeting",
    "Pitch Angle": "Refresh the offer and landing page",
    "Priority": "WARM"
  }
}
```

### `update_existing_entry`

Updates an existing row by key.

```json
{
  "storage": "csv",
  "keyField": "Business Name",
  "keyValue": "Aussie Oncall Plumbing",
  "updates": {
    "Priority": "WARM"
  }
}
```

## Google Sheets Storage

Create a Google Cloud service account, enable the Google Sheets API, and share the target spreadsheet with the service account email.

Set the service account JSON in your shell before starting the MCP client:

```powershell
$env:GOOGLE_SERVICE_ACCOUNT_JSON = Get-Content .\service-account.json -Raw
```

Then call `save_analysis` with `storage: "google_sheets"`:

```json
{
  "storage": "google_sheets",
  "spreadsheetId": "your-spreadsheet-id",
  "sheetName": "Sheet1",
  "row": {
    "Business Name": "Aussie Oncall Plumbing",
    "Ad Weakness": "Mostly static creatives",
    "Landing Page Weakness": "Weak CTA",
    "Website Issues": "Slow mobile page",
    "Missed Opportunities": "No retargeting",
    "Pitch Angle": "Improve hooks and conversion flow",
    "Priority": "HOT"
  }
}
```

Do not commit service account JSON files or `.env` files.

## Python Scraper Usage

Install Python dependencies first:

```powershell
python -m pip install -r requirements.txt
python -m playwright install chromium
```

Scrape one keyword:

```powershell
python facebook_ads_bot.py scrape --country AU --keyword plumbing --output-dir output
```

Scrape multiple keywords from `keywords.txt`:

```powershell
python facebook_ads_bot.py scrape --country AU --keywords-file keywords.txt --output-dir output
```

Run with a visible browser for debugging:

```powershell
python facebook_ads_bot.py scrape --country AU --keyword plumbing --headed
```

Convert an existing JSON or NDJSON export to CSV:

```powershell
python facebook_ads_bot.py json-to-csv --input output/raw/plumbing.json --output-dir output --keyword plumbing
```

## Run Tests

Node tests:

```powershell
npm.cmd test
```

Python tests:

```powershell
python -m unittest discover -s tests
```

## Troubleshooting

If Playwright cannot find Chromium, run:

```powershell
npx.cmd playwright install chromium
python -m playwright install chromium
```

If scraping returns no ads, try:

- Set `headless` to `false` for MCP calls or use `--headed` for the Python scraper.
- Reduce `maxAds` and increase `maxScrolls`.
- Confirm the keyword has active Ads Library results in the browser.
- Check whether Meta changed the Ads Library layout.

If Google Sheets writes fail, confirm:

- `GOOGLE_SERVICE_ACCOUNT_JSON` is set in the same environment that starts the MCP server.
- The spreadsheet is shared with the service account email.
- The sheet has the expected columns: `Business Name`, `Ad Weakness`, `Landing Page Weakness`, `Website Issues`, `Missed Opportunities`, `Pitch Angle`, `Priority`.
