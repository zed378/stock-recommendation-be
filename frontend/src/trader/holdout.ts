import type { MessageKey } from "@/i18n/context";
import { traderApi } from "@/trader/client";
import { useTraderQuery } from "@/trader/hooks";

/**
 * The held-out backtest window (S3). The server computes and enforces all of it; this file only
 * mirrors the rules so the form can say "needs your password" before the request, not after a
 * refusal. The server still decides.
 */

export type BacktestWindow = "all" | "development" | "holdout";

export interface HoldoutInfo {
  holdout_start: string | null;
  history_start: string | null;
  history_end: string | null;
  /** Start of the most recent 25 percent of the common history; computed, never stored. */
  suggested_start: string | null;
  strategies_tested: number;
  runs: number;
}

type Call = Promise<{ data?: unknown; error?: unknown; response: Response }>;

interface HoldoutClient {
  GET(path: "/trader/v1/backtest-holdout"): Call;
  PUT(
    path: "/trader/v1/backtest-holdout",
    init: { params: { header: Record<string, string> }; body: { holdout_start: string | null } },
  ): Call;
}

/**
 * The two holdout routes are typed here by hand until the generated schema carries them
 * (`python -m aidss_trader.api.openapi`, then `openapi-typescript`); this is the only cast.
 */
export const holdoutApi = traderApi as unknown as HoldoutClient;

const ISO = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/;

/** Parse what the owner typed as a UTC instant. A bare date means midnight UTC; null if it is not one. */
export function parseHoldoutText(raw: string): Date | null {
  const v = raw.trim();
  if (!ISO.test(v)) return null;
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(v);
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(v);
  const text = dateOnly ? `${v}T00:00:00Z` : hasZone ? v.replace(" ", "T") : `${v.replace(" ", "T")}Z`;
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Empty is valid: it means "no holdout". Mirrors the server: a real instant, not in the future. */
export function holdoutProblem(raw: string, now: Date = new Date()): MessageKey | null {
  if (raw.trim() === "") return null;
  const d = parseHoldoutText(raw);
  if (d === null) return "trader.holdout.invalid";
  return d.getTime() > now.getTime() ? "trader.holdout.future" : null;
}

/** The text sent to the server: a UTC ISO instant, or null for none. */
export function holdoutBody(raw: string): string | null {
  const d = parseHoldoutText(raw);
  return d === null ? null : d.toISOString();
}

/**
 * Whether saving `next` over `current` releases data back to development, which the server answers
 * with a password: a later start, or clearing the holdout. Setting one where none existed, or
 * moving it earlier, protects more data and needs no password.
 */
export function holdoutLoosens(current: string | null, next: string): boolean {
  if (current === null) return false;
  if (next.trim() === "") return true;
  const a = new Date(current).getTime();
  const b = parseHoldoutText(next)?.getTime();
  return b !== undefined && b > a;
}

/** The holdout query, shared so the window selector knows whether a holdout exists. */
export function useHoldout() {
  return useTraderQuery<HoldoutInfo>(["holdout"], () => holdoutApi.GET("/trader/v1/backtest-holdout"), {
    interval: false,
  });
}

/** What the text box shows for a stored instant. */
export function holdoutText(iso: string | null | undefined): string {
  return typeof iso === "string" ? iso.replace(".000Z", "Z") : "";
}
