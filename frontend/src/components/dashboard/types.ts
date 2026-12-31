import type { components } from "@/api/schema";
import type { MessageKey } from "@/i18n/context";

export type DashboardLayoutData = components["schemas"]["DashboardLayoutResponse"];
export type DashboardWidgetId = DashboardLayoutData["available_widgets"][number];

export interface WidgetMeta {
  title: MessageKey;
  description: MessageKey;
  openLabel: MessageKey;
  to: string;
}

export const WIDGET_META: Record<DashboardWidgetId, WidgetMeta> = {
  watchlist: {
    title: "dashboard.widget.watchlist.title",
    description: "dashboard.widget.watchlist.desc",
    openLabel: "dashboard.widget.watchlist.open",
    to: "/watchlist",
  },
  portfolio: {
    title: "dashboard.widget.portfolio.title",
    description: "dashboard.widget.portfolio.desc",
    openLabel: "dashboard.widget.portfolio.open",
    to: "/portfolio",
  },
  market_overview: {
    title: "dashboard.widget.market_overview.title",
    description: "dashboard.widget.market_overview.desc",
    openLabel: "dashboard.widget.market_overview.open",
    to: "/market-overview",
  },
  alerts: {
    title: "dashboard.widget.alerts.title",
    description: "dashboard.widget.alerts.desc",
    openLabel: "dashboard.widget.alerts.open",
    to: "/monitoring",
  },
  stock_picks: {
    title: "dashboard.widget.stock_picks.title",
    description: "dashboard.widget.stock_picks.desc",
    openLabel: "dashboard.widget.stock_picks.open",
    to: "/picks",
  },
};

export function alertKindKey(kind: string, direction: string): MessageKey {
  if (kind === "level_approached") return "alert.resistance_approached";
  if (kind === "level_crossed") {
    if (direction === "up") return "alert.resistance_broken";
    if (direction === "down") return "alert.support_broken";
  }
  return `alert.${kind}` as MessageKey;
}
