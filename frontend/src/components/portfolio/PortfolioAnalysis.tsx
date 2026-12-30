import { useId } from "react";
import type { components } from "@/api/schema";
import { Card } from "@/components/primitives";
import { useI18n } from "@/i18n/context";
import { CorrelationMatrix } from "./CorrelationMatrix";
import {
  fields, figure, hasUnpriced, observations, portfolioRows, riskReason, riskRows, text, type Fields,
} from "./figures";

function HistoricalRisk({ risk }: { risk: Fields }) {
  const i18n = useI18n();
  const { t } = i18n;
  const basisId = useId();
  const coverage = text(fields(risk.unavailable).coverage);
  if (!Object.keys(risk).length) {
    return <p className="text-sm text-muted">{t("portfolio.noRisk")}</p>;
  }

  return (
    <>
      <p id={basisId} className="text-sm leading-relaxed text-muted">
        {text(risk.basis) ?? t("portfolio.noBasis")}
      </p>
      {coverage && <p className="mt-2 text-sm text-watch">{coverage}</p>}
      <table aria-label={t("portfolio.risk")} className="mt-2 w-full text-sm">
        <tbody className="divide-y divide-line">
          {riskRows.map(([key, label]) => (
            <tr key={key} aria-describedby={basisId}>
              <th scope="row" className="w-1/2 py-3 pr-3 text-left font-medium">
                {t(label)}
                <span className="mt-0.5 block text-xs font-normal text-muted">{observations(i18n, risk)}</span>
              </th>
              <td className="py-3 text-right font-mono tnum">
                {figure(i18n, risk[key], "percent") ?? (
                  <span className="block text-left font-sans text-xs leading-relaxed text-muted">
                    {riskReason(risk, key) ?? t("portfolio.noValue")}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Concentration({ metrics }: { metrics: Fields }) {
  const i18n = useI18n();
  const { t } = i18n;
  const unpriced = hasUnpriced(metrics);
  const reading = new Map([
    ["highly concentrated", t("portfolio.high")],
    ["moderately concentrated", t("portfolio.moderate")],
    ["reasonably spread", t("portfolio.spread")],
    ["empty", t("portfolio.empty")],
  ]).get(text(metrics.concentration_reading) ?? "");
  const rows = [
    ...portfolioRows,
    ["total_cost", "portfolio.totalCost", "money"],
    ["priced_positions", "portfolio.pricedPositions", "count"],
    ["unrealised_pnl", "portfolio.unrealisedPnl", "money"],
    ["unrealised_pnl_pct", "portfolio.unrealisedPct", "percent"],
  ] as const;

  return (
    <>
      {reading && <p className="mb-3 text-sm font-medium">{reading}</p>}
      {unpriced && <p className="mb-3 text-sm text-watch">{t("portfolio.costNote")}</p>}
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {rows.map(([key, label, unit]) => (
          <div key={key}>
            <dt className="text-xs text-muted">{t(label)}</dt>
            <dd className="mt-1 font-mono text-sm tnum">
              {figure(i18n, metrics[key], unit) ?? (
                <span className="font-sans text-xs text-muted">
                  {unpriced && key.startsWith("unrealised_") ? t("portfolio.missingPrice") : t("portfolio.noValue")}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export function PortfolioAnalysis({ data }: { data: components["schemas"]["PortfolioAnalysisResponse"] }) {
  const { t } = useI18n();
  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title={t("portfolio.risk")}>
          <HistoricalRisk risk={fields(data.risk)} />
        </Card>
        <Card title={t("portfolio.concentration")}>
          <Concentration metrics={fields(data.metrics)} />
        </Card>
      </div>
      <Card title={t("portfolio.correlation")}>
        <CorrelationMatrix data={fields(data.correlation)} title={t("portfolio.correlation")} />
      </Card>
      {data.skipped?.length > 0 && (
        <Card title={t("analysis.skipped")}>
          <ul className="space-y-1 text-xs text-muted">
            {data.skipped.map(({ agent, reason }) => <li key={agent}>{agent}: {reason}</li>)}
          </ul>
        </Card>
      )}
    </>
  );
}
