import { useId, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import type { components } from "@/api/schema";
import { Button, Card, ErrorNote, Field, inputClass } from "@/components/primitives";
import { useI18n, type MessageKey } from "@/i18n/context";
import { CorrelationMatrix } from "./CorrelationMatrix";
import {
  fields, figure, hasUnpriced, isZeroDecimal, observations, portfolioRows, riskReason, riskRows, text,
} from "./figures";

type SimulationResult = components["schemas"]["SimulationResponse"];
type Holdings = components["schemas"]["PortfolioResponse"]["holdings"];

export function Simulation({ holdings, analysedAt }: { holdings: Holdings; analysedAt: number }) {
  const i18n = useI18n();
  const { t } = i18n;
  const hintId = useId();
  const [validation, setValidation] = useState<MessageKey | null>(null);
  const [edited, setEdited] = useState(false);
  const simulation = useMutation({
    mutationFn: async (body: components["schemas"]["SimulationRequest"]) => {
      const { data, error } = await api.POST("/portfolio/simulate", { body });
      if (error || !data) throw new Error(errorMessage(error, t("portfolio.simulationError")));
      return { result: data, analysedAt };
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (simulation.isPending) return;
    const form = new FormData(event.currentTarget);
    const changes = holdings
      .map(({ id, ticker }) => ({ ticker, quantity: String(form.get(id) ?? "") }))
      .filter(({ quantity }) => quantity !== "");
    if (!changes.length) return setValidation("portfolio.enterTarget");
    if (changes.length > 50) return setValidation("portfolio.changeLimit");
    if (changes.length === holdings.length && changes.every(({ quantity }) => isZeroDecimal(quantity))) {
      return setValidation("portfolio.keepHolding");
    }
    setEdited(false);
    simulation.mutate({ changes });
  }

  return (
    <Card title={t("portfolio.simulation")}>
      <p className="text-sm">{t("portfolio.simulationNote")}</p>
      <p id={hintId} className="mt-1 text-sm text-muted">{t("portfolio.targetsHint")}</p>
      <form
        aria-label={t("portfolio.simulation")}
        onSubmit={submit}
        onChange={() => {
          setValidation(null);
          if (simulation.isSuccess) setEdited(true);
          if (!simulation.isIdle) simulation.reset();
        }}
        className="mt-4 space-y-4"
      >
        <fieldset disabled={simulation.isPending} className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {holdings.map(({ ticker, id, quantity }) => (
            <div key={id}>
              <Field label={t("portfolio.target", { ticker })}>
                <input
                  name={id}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  aria-describedby={`${hintId} ${hintId}-${id}`}
                  className={`${inputClass} font-mono tnum disabled:cursor-not-allowed`}
                />
              </Field>
              <p id={`${hintId}-${id}`} className="mt-1 text-xs text-muted">
                {t("portfolio.currentQuantity", { quantity: figure(i18n, quantity, "quantity") ?? t("portfolio.noValue") })}
              </p>
            </div>
          ))}
        </fieldset>
        <Button type="submit" busy={simulation.isPending}>
          {simulation.isPending ? t("portfolio.simulating") : t("portfolio.runSimulation")}
        </Button>
        {validation && <p role="alert" className="text-sm text-fall">{t(validation)}</p>}
        {simulation.isError && <div role="alert"><ErrorNote message={simulation.error.message} /></div>}
        {edited && !validation && <p role="status" className="text-sm text-watch">{t("portfolio.targetsChanged")}</p>}
      </form>
      {simulation.data && (simulation.data.analysedAt === analysedAt ? (
        <Comparison result={simulation.data.result} />
      ) : (
        <p role="status" className="mt-4 text-sm text-watch">{t("portfolio.analysisRefreshed")}</p>
      ))}
    </Card>
  );
}

const comparisonRows = [
  ...portfolioRows,
  ...riskRows.map(([key, label]) => [key, label, "percent"] as const),
];

function Comparison({ result }: { result: SimulationResult }) {
  const i18n = useI18n();
  const { t } = i18n;
  const basisId = useId();
  const sides = [
    { label: t("portfolio.before"), data: fields(result.before) },
    { label: t("portfolio.after"), data: fields(result.after) },
  ].map(({ label, data }) => ({ label, portfolio: fields(data.portfolio), risk: fields(data.risk) }));
  const deltas = fields(result.deltas);
  if (sides.every(({ portfolio, risk }) => !Object.keys(portfolio).length && !Object.keys(risk).length)) {
    return <p role="status" className="mt-4 text-sm text-muted">{t("portfolio.noComparison")}</p>;
  }

  return (
    <div className="mt-6 space-y-3 border-t border-line pt-4">
      <h3 aria-live="polite" className="text-sm font-medium">{t("portfolio.results")}</h3>
      <div id={basisId} className="grid grid-cols-1 gap-3 text-xs leading-relaxed text-muted md:grid-cols-2">
        {sides.map(({ label, portfolio, risk }) => {
          const coverage = text(fields(risk.unavailable).coverage);
          return (
            <div key={label}>
              <p className="font-medium text-ink">{label}</p>
              <p>{text(risk.basis) ?? t("portfolio.noBasis")}</p>
              {coverage && <p className="text-watch">{coverage}</p>}
              {hasUnpriced(portfolio) && <p className="text-watch">{t("portfolio.costNote")}</p>}
            </div>
          );
        })}
      </div>
      <table aria-label={t("portfolio.results")} className="w-full table-fixed text-right text-sm max-md:block">
        <thead className="text-xs text-muted max-md:sr-only">
          <tr className="border-b border-line">
            <th scope="col" className="w-1/3 py-2 text-left font-medium">{t("portfolio.metric")}</th>
            {sides.map(({ label }) => <th key={label} scope="col" className="py-2 font-medium">{label}</th>)}
            <th scope="col" className="py-2 font-medium">{t("portfolio.delta")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line max-md:block">
          {comparisonRows.map(([key, label, unit]) => {
            // Only the server can compare the unrounded metrics. Some have no delta by design.
            const delta = figure(i18n, deltas[key], unit, true);
            return (
              <tr key={key} aria-describedby={unit === "percent" ? basisId : undefined} className="max-md:block max-md:py-3">
                <th scope="row" className="text-left font-medium max-md:block md:py-3 md:pr-2">{t(label)}</th>
                {sides.map(({ label: side, portfolio, risk }) => {
                  const source = unit === "percent" ? risk : portfolio;
                  const value = figure(i18n, source[key], unit);
                  const reason = unit === "percent" ? riskReason(risk, key) : null;
                  return (
                    <td key={side} className="max-md:mt-2 max-md:flex max-md:justify-between max-md:gap-3 md:py-3 md:pl-3">
                      <span aria-hidden className="shrink-0 text-muted md:hidden">{side}</span>
                      <div>
                        {value ? <span className="font-mono tnum">{value}</span> : (
                          <span className="text-xs text-muted">{reason ?? t("portfolio.noValue")}</span>
                        )}
                        {unit === "percent" && <p className="text-xs text-muted">{observations(i18n, risk)}</p>}
                      </div>
                    </td>
                  );
                })}
                <td className="max-md:mt-2 max-md:flex max-md:justify-between max-md:gap-3 md:py-3 md:pl-3">
                  <span aria-hidden className="shrink-0 text-muted md:hidden">{t("portfolio.delta")}</span>
                  {delta ? <span className="font-mono tnum">{delta}</span> : (
                    <span className="text-xs text-muted">
                      {t(key in deltas ? "portfolio.missingDelta" : "portfolio.noDelta")}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <h3 className="border-t border-line pt-4 text-sm font-medium">{t("portfolio.simulatedCorrelation")}</h3>
      <CorrelationMatrix data={fields(result.correlation_after)} title={t("portfolio.simulatedCorrelation")} />
    </div>
  );
}
