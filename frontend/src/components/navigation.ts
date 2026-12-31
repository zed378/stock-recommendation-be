import type { MessageKey } from "@/i18n/context";
import { useAuth } from "@/auth/context";

/**
 * Primary navigation groups and items.
 *
 * Kept apart from components that render it so Vite HMR stays healthy
 * (mixing a hook and a component in one module disables hot reload).
 */

type Item = { to: string; label: MessageKey; end?: boolean };
type Group = { label: MessageKey; items: Item[] };

const INTELLIGENCE: Group = {
  label: "nav.group.intelligence",
  items: [
    { to: "/dashboard", label: "nav.dashboard" },
    { to: "/picks", label: "nav.picks" },
    { to: "/market-overview", label: "nav.marketOverview" },
  ],
};

const RESEARCH: Group = {
  label: "nav.group.research",
  items: [
    { to: "/screens", label: "nav.screens" },
    { to: "/market-chat", label: "nav.marketChat" },
    { to: "/chat", label: "nav.chat" },
  ],
};

const PORTFOLIO: Group = {
  label: "nav.group.portfolio",
  items: [
    { to: "/portfolio", label: "nav.portfolio" },
    { to: "/journal", label: "nav.journal" },
  ],
};

const MONITORING: Group = {
  label: "nav.group.monitoring",
  items: [
    { to: "/watchlist", label: "nav.watchlist" },
    { to: "/monitoring", label: "nav.monitoring" },
    { to: "/agenda", label: "nav.agenda" },
  ],
};

/**
 * The Trader's operator surface. Offered only to roles that operate or
 * oversee trading; the Trader API enforces authorization itself.
 */
const TRADER: Group = {
  label: "nav.group.trader",
  items: [
    { to: "/trader", label: "nav.trader", end: true },
    { to: "/trader/approvals", label: "nav.traderApprovals" },
    { to: "/trader/strategies", label: "nav.traderStrategies" },
    { to: "/trader/parameters", label: "nav.traderStrategy" },
    { to: "/trader/paper", label: "nav.traderPaper" },
    { to: "/trader/credentials", label: "nav.traderCredentials" },
    { to: "/trader/signals", label: "nav.traderSignals" },
    { to: "/trader/limits", label: "nav.traderLimits" },
  ],
};

const SYSTEM_ITEMS: Item[] = [
  { to: "/profile", label: "nav.profile" },
  { to: "/shared", label: "nav.shared" },
];

const ADMIN_ITEMS: Item[] = [
  { to: "/admin", label: "admin.tab.overview", end: true },
  { to: "/admin/users", label: "admin.tab.users" },
  { to: "/admin/news", label: "admin.tab.news" },
  { to: "/admin/issuers", label: "admin.tab.issuers" },
  { to: "/admin/queue", label: "admin.tab.queue" },
  { to: "/admin/providers", label: "admin.tab.providers" },
  { to: "/admin/settings", label: "admin.tab.settings" },
  { to: "/admin/budget", label: "admin.tab.budget" },
  { to: "/admin/audit", label: "admin.tab.audit" },
];

export function useNavigationGroups(): Group[] {
  const { user } = useAuth();
  // Hidden rather than guarded: routes and APIs stand on their own.
  const groups: Group[] = [INTELLIGENCE, RESEARCH, PORTFOLIO, MONITORING];
  if (user?.role === "trader" || user?.role === "admin") groups.push(TRADER);
  groups.push({
    label: "nav.group.system",
    items: user?.role === "admin" ? [...SYSTEM_ITEMS, ...ADMIN_ITEMS] : SYSTEM_ITEMS,
  });
  return groups;
}
