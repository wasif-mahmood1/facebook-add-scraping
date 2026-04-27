#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { flattenAdsForAnalysis } from "./lib/formatters.js";
import { getAdsByPage, searchAds } from "./lib/facebookAdsLibrary.js";
import { saveAnalysis, updateExistingEntry } from "./storage/index.js";

function jsonText(payload) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2)
      }
    ]
  };
}

function toolDefinitions() {
  return [
    {
      name: "search_ads",
      description: "Search the Facebook Ads Library for ads by keyword or business name.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Business name or keyword to search for." },
          country: { type: "string", default: "AU" },
          activeStatus: { type: "string", enum: ["all", "active", "inactive"], default: "all" },
          maxAds: { type: "number", default: 50 },
          maxScrolls: { type: "number", default: 18 },
          scrollWaitMs: { type: "number", default: 2200 },
          headless: { type: "boolean", default: true }
        },
        required: ["query"]
      }
    },
    {
      name: "get_ads_by_page",
      description: "Fetch active or all ads for a specific Facebook page name.",
      inputSchema: {
        type: "object",
        properties: {
          page_name: { type: "string" },
          country: { type: "string", default: "AU" },
          activeStatus: { type: "string", enum: ["all", "active", "inactive"], default: "active" },
          maxAds: { type: "number", default: 100 },
          headless: { type: "boolean", default: true }
        },
        required: ["page_name"]
      }
    },
    {
      name: "format_ads_for_analysis",
      description: "Normalize ads into a Claude-friendly structure with deduplication and summary flags.",
      inputSchema: {
        type: "object",
        properties: {
          business_name: { type: "string" },
          ads: {
            type: "array",
            items: { type: "object" }
          }
        },
        required: ["ads"]
      }
    },
    {
      name: "save_analysis",
      description: "Save Claude's enriched ad analysis to CSV or Google Sheets without duplicating the same business entry.",
      inputSchema: {
        type: "object",
        properties: {
          storage: { type: "string", enum: ["csv", "google_sheets"], default: "csv" },
          csvPath: { type: "string" },
          spreadsheetId: { type: "string" },
          sheetName: { type: "string", default: "Sheet1" },
          row: {
            type: "object",
            properties: {
              "Business Name": { type: "string" },
              "Ad Weakness": { type: "string" },
              "Landing Page Weakness": { type: "string" },
              "Website Issues": { type: "string" },
              "Missed Opportunities": { type: "string" },
              "Pitch Angle": { type: "string" },
              "Priority": { type: "string", enum: ["HOT", "WARM", "COLD"] }
            },
            required: [
              "Business Name",
              "Ad Weakness",
              "Landing Page Weakness",
              "Website Issues",
              "Missed Opportunities",
              "Pitch Angle",
              "Priority"
            ]
          }
        },
        required: ["row"]
      }
    },
    {
      name: "update_existing_entry",
      description: "Update an existing analysis entry in CSV or Google Sheets.",
      inputSchema: {
        type: "object",
        properties: {
          storage: { type: "string", enum: ["csv", "google_sheets"], default: "csv" },
          csvPath: { type: "string" },
          spreadsheetId: { type: "string" },
          sheetName: { type: "string", default: "Sheet1" },
          keyField: { type: "string", default: "Business Name" },
          keyValue: { type: "string" },
          updates: {
            type: "object",
            additionalProperties: true
          }
        },
        required: ["keyValue", "updates"]
      }
    }
  ];
}

const server = new Server(
  {
    name: "facebook-ads-library-mcp",
    version: "1.0.0"
  },
  {
    capabilities: {
      tools: {}
    }
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: toolDefinitions()
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  switch (name) {
    case "search_ads":
      return jsonText(await searchAds(args));

    case "get_ads_by_page":
      return jsonText(
        await getAdsByPage({
          pageName: args.page_name,
          country: args.country,
          activeStatus: args.activeStatus,
          maxAds: args.maxAds,
          headless: args.headless
        })
      );

    case "format_ads_for_analysis":
      return jsonText(flattenAdsForAnalysis(args.ads, args.business_name));

    case "save_analysis":
      return jsonText(
        await saveAnalysis({
          storage: args.storage,
          row: args.row,
          csvPath: args.csvPath,
          spreadsheetId: args.spreadsheetId,
          sheetName: args.sheetName
        })
      );

    case "update_existing_entry":
      return jsonText(
        await updateExistingEntry({
          storage: args.storage,
          csvPath: args.csvPath,
          spreadsheetId: args.spreadsheetId,
          sheetName: args.sheetName,
          keyField: args.keyField,
          keyValue: args.keyValue,
          updates: args.updates
        })
      );

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
