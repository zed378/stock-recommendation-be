import type { components } from "@/api/schema";
import type { I18n, Locale, MessageKey } from "@/i18n/context";

export type MarketOverviewData = components["schemas"]["MarketOverviewResponse"];
export type OverviewCoverage = components["schemas"]["OverviewCoverageResponse"];
export type SessionCompleteness = components["schemas"]["SessionCompletenessResponse"];
export type MarketBreadth = components["schemas"]["MarketBreadthResponse"];
export type MarketTotals = components["schemas"]["MarketTotalsResponse"];
export type MarketMover = components["schemas"]["MarketMoverResponse"];
export type MarketMovers = components["schemas"]["MarketMoversResponse"];
export type SectorPerformanceItem = components["schemas"]["SectorPerformanceItemResponse"];
export type SectorPerformance = components["schemas"]["SectorPerformanceResponse"];

export type Direction = -1 | 0 | 1;

const DECIMAL_RE = /^([+-])?(\d+)(?:\.(\d+))?$/;

// Inspect the decimal string directly so tiny negative moves or wide decimals
// never lose their sign to floating-point rounding.
export function decimalSign(raw: string | null | undefined): Direction | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  const match = DECIMAL_RE.exec(trimmed);
  if (!match) return null;
  const [, sign = "", whole, frac = ""] = match;
  const isZero = /^0+$/.test(whole) && (frac === "" || /^0+$/.test(frac));
  if (isZero) return 0;
  return sign === "-" ? -1 : 1;
}

// Prefer unrounded `change` over rounded `change_pct` so a move like -0.001%
// that rounds to "0.00" is still reported as down rather than unchanged.
export function moverDirection(
  mover: Pick<MarketMover, "ticker" | "change" | "change_pct">,
): Direction | null {
  const fromChange = decimalSign(mover.change);
  if (fromChange !== null) return fromChange;
  return decimalSign(mover.change_pct);
}

export function formatSignedPct(
  raw: string | null | undefined,
  direction: Direction | null,
  formatNumber: I18n["n"],
): string | null {
  if (raw === null || raw === undefined || raw.trim() === "") return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return null;
  const abs = Math.abs(parsed);
  if (Number(abs.toFixed(2)) === 0) return `${formatNumber(0, 2)}%`;
  const sign = direction === -1 || parsed < 0 ? "-" : direction === 1 || parsed > 0 ? "+" : "";
  return `${sign}${formatNumber(abs, 2)}%`;
}

export function formatCompactCount(
  raw: string | number | null | undefined,
  locale: Locale,
  formatNumber: I18n["n"],
): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const parsed = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(parsed)) return null;
  const abs = Math.abs(parsed);
  const units: [number, string, string][] = [
    [1e12, "T", "T"],
    [1e9, "M", "B"],
    [1e6, "jt", "M"],
  ];
  for (const [scale, idSuffix, enSuffix] of units) {
    if (abs >= scale) {
      return `${formatNumber(parsed / scale, 2)} ${locale === "id" ? idSuffix : enSuffix}`;
    }
  }
  return formatNumber(parsed, 0);
}

export function formatSignedMoney(
  raw: string | null | undefined,
  direction: Direction | null,
  formatMoney: I18n["money"],
): string | null {
  if (raw === null || raw === undefined || raw.trim() === "") return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return null;
  const absFormatted = formatMoney(Math.abs(parsed));
  if (direction === 1 && parsed > 0) return `+${absFormatted}`;
  if (direction === -1 && parsed < 0) return `-${absFormatted}`;
  return absFormatted;
}

const KNOWN_REASON_KEYS: Record<string, MessageKey> = {
  missing_volume: "market.reason.missing_volume",
  zero_volume: "market.reason.zero_volume",
  missing_value: "market.reason.missing_value",
  missing_close: "market.reason.missing_close",
  missing_previous_close: "market.reason.missing_previous_close",
  missing_sector: "market.reason.missing_sector",
};

export function formatExclusionReasons(
  reasons: Record<string, number> | undefined,
  t: I18n["t"],
): Array<{ key: string; label: string; count: number }> {
  if (!reasons) return [];
  return Object.entries(reasons)
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, count]) => {
      const msgKey = KNOWN_REASON_KEYS[key];
      const label = msgKey ? t(msgKey) : key.replace(/_/g, " ");
      return { key, label, count };
    });
}

export function formatSessionDate(
  sessionDate: string | null,
  formatDate: I18n["date"],
  t: I18n["t"],
): string {
  if (!sessionDate) return t("market.meta.sessionNone");
  return t("market.meta.session", { date: formatDate(sessionDate) });
}

export function formatCompletenessLabel(
  status: SessionCompleteness["status"],
  t: I18n["t"],
): string {
  switch (status) {
    case "complete":
      return t("market.completeness.complete");
    case "incomplete_session":
      return t("market.completeness.incomplete_session");
    case "insufficient_prior_sessions":
      return t("market.completeness.insufficient_prior_sessions");
    case "no_data":
      return t("market.completeness.no_data");
  }
}

export function directionText(direction: Direction, t: I18n["t"]): string {
  if (direction === 1) return t("market.direction.up");
  if (direction === -1) return t("market.direction.down");
  return t("market.direction.flat");
}

export function formatMetricNumber(raw: string | null | undefined, formatNumber: I18n["n"]): string {
  if (!raw) return "";
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return raw;
  return Number.isInteger(parsed) ? formatNumber(parsed, 0) : formatNumber(parsed, 1);
}
