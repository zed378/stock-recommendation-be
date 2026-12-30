import type { components } from "@/api/schema";

// Typed from the API schema so an invented timeframe fails at compile time.
export type Timeframe = components["schemas"]["Timeframe"];

export const TIMEFRAMES: Timeframe[] = ["1d", "1w", "1M"];

export const ASSET_TABS = [
  "overview",
  "technical",
  "fundamental",
  "analysis",
  "forecast",
  "news",
  "decisions",
] as const;

export type AssetTab = (typeof ASSET_TABS)[number];

export function parseAssetTab(raw: string | null): AssetTab {
  if (raw && (ASSET_TABS as readonly string[]).includes(raw)) {
    return raw as AssetTab;
  }
  return "overview";
}

export function assetTabId(tab: AssetTab): string {
  return `asset-tab-${tab}`;
}

export function assetTabPanelId(tab: AssetTab): string {
  return `asset-tabpanel-${tab}`;
}
