import type { I18n } from "@/i18n/context";

// The OpenAPI schema leaves the analysis and simulation dictionaries untyped.
export type Fields = Record<string, unknown>;

export function fields(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Fields : {};
}

export function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

export const riskRows = [
  ["annualised_volatility", "portfolio.volatility"],
  ["max_drawdown", "portfolio.maxDrawdown"],
  ["current_drawdown", "portfolio.currentDrawdown"],
  ["var_95", "portfolio.var95"],
  ["expected_shortfall_95", "portfolio.shortfall95"],
] as const;

export const portfolioRows = [
  ["total_value", "portfolio.totalValue", "money"],
  ["position_count", "portfolio.positionCount", "count"],
  ["concentration_hhi", "portfolio.positionHhi", "index"],
  ["sector_concentration_hhi", "portfolio.sectorHhi", "index"],
  ["diversification_score", "portfolio.diversification", "score"],
] as const;

type RiskKey = (typeof riskRows)[number][0];
type Unit = (typeof portfolioRows)[number][2] | "percent" | "quantity";

export function riskReason(risk: Fields, key: RiskKey) {
  const reasons = fields(risk.unavailable);
  // Short histories have one shared tail reason, keyed only by VaR.
  const tail = key === "expected_shortfall_95" && risk.var_95 == null ? text(reasons.var_95) : null;
  return text(reasons[key]) ?? tail ?? text(reasons.all);
}

export function observations({ t, n }: I18n, data: Fields) {
  const count = data.observations;
  return typeof count === "number" && Number.isInteger(count) && count >= 0
    ? t(count === 1 ? "portfolio.observation" : "portfolio.observations", { count: n(count, 0) })
    : t("portfolio.noObservations");
}

export function hasUnpriced(metrics: Fields) {
  return typeof metrics.priced_positions === "number" && typeof metrics.position_count === "number"
    && metrics.priced_positions < metrics.position_count;
}

export function isZeroDecimal(value: string) {
  return !/[1-9]/.test(value.split(/[eE]/)[0]);
}

// A saved amount may acquire trailing zeroes when the database reads it back.
export function amountChanged(saved: string, analysed: unknown) {
  const trim = (value: string) => value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  return typeof analysed === "string" && trim(saved) !== trim(analysed);
}

export function figure({ locale, t }: I18n, value: unknown, unit: Unit, delta = false): string | null {
  const signDisplay = delta ? "exceptZero" : "auto";
  if (unit === "money" || unit === "quantity") {
    // Intl accepts decimal strings directly, so large balances need no float conversion.
    if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value)) return null;
    const options: Intl.NumberFormatOptions = {
      style: unit === "money" ? "currency" : "decimal", currency: "IDR", currencyDisplay: "narrowSymbol",
      minimumFractionDigits: 0, maximumFractionDigits: 16, signDisplay,
    };
    const format = new Intl.NumberFormat(locale, options);
    const amount = value as Intl.StringNumericLiteral;
    const result = format.format(amount);
    // Simulated quantities can be more precise than stored holdings.
    if (!isZeroDecimal(value) && result === format.format(value.startsWith("-") ? -0 : 0)) {
      return new Intl.NumberFormat(locale, { ...options, notation: "scientific" }).format(amount);
    }
    return result;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (unit === "count") return new Intl.NumberFormat(locale, { signDisplay }).format(value);
  if (unit === "percent" && delta) {
    const points = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2, maximumFractionDigits: 4, signDisplay,
    });
    return t("portfolio.points", { value: points.format(value * 100) });
  }
  return new Intl.NumberFormat(locale, {
    style: unit === "percent" ? "percent" : "decimal",
    signDisplay,
    minimumFractionDigits: unit === "index" ? 4 : 2,
    maximumFractionDigits: unit === "percent" ? 4 : 6,
  }).format(value);
}
