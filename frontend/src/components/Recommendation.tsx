import { useId, type ReactNode } from "react";
import type { components } from "@/api/schema";
import { useI18n, type MessageKey } from "@/i18n/context";
import { Freshness } from "@/components/Freshness";
import { isMarketValue } from "@/components/market/values";
import { Caveat, ErrorNote, Loading, Stat } from "@/components/primitives";
import { DataTableFrame } from "@/components/workspace/DataTableFrame";

type Rec = components["schemas"]["RecommendationResponse"];

// Mirrors backend RecommendationLabel; `watchlist` is a distinct stance, not a weak buy.
const STANCE_LABELS = [
  "strong_buy",
  "buy",
  "watchlist",
  "hold",
  "reduce",
  "sell",
] as const;

export interface MissingAgentEntry {
  agent: string;
  reason?: string | null;
}

export interface RecommendationInvalidationItem {
  label: string;
  conditions: string[];
}

export interface RecommendationInvalidation {
  status: "loading" | "error" | "empty" | "mismatch" | "ready";
  groups?: RecommendationInvalidationItem[];
  errorMessage?: string;
  onRetry?: () => void;
}

export interface RecommendationProvenanceMeta {
  timeframe?: string | null;
  mode?: string | null;
  analysisResultId?: string | null;
  /** Existing endpoint timestamp when matched (never invented on this component). */
  asOf?: string | null;
}

function stanceTone(label: string): "buy" | "watch" | "hold" | "sell" {
  if (label === "strong_buy" || label === "buy") return "buy";
  if (label === "watchlist") return "watch";
  if (label === "hold") return "hold";
  return "sell";
}

const TONE_CLASSES: Record<"buy" | "watch" | "hold" | "sell", string> = {
  buy: "border-buy/50 bg-buy/10 text-buy",
  sell: "border-sell/50 bg-sell/10 text-sell",
  watch: "border-watch/50 bg-watch/10 text-watch",
  hold: "border-hold/50 bg-hold/10 text-hold",
};

/**
 * Recommendation evidence view in one fixed reading order:
 * 1. Stance (six discrete labels) and confidence components
 * 2. Supporting factors beside conflicting factors (never collapsed)
 * 3. Missing evidence (skipped, failed, and insufficient-data agents)
 * 4. Price levels and their method
 * 5. Invalidation conditions
 * 6. Provenance from fields that exist today
 */
export function Recommendation({
  rec,
  skipped,
  failed,
  invalidation,
  provenance,
}: {
  rec: Rec;
  skipped?: MissingAgentEntry[];
  failed?: MissingAgentEntry[];
  invalidation?: RecommendationInvalidation;
  provenance?: RecommendationProvenanceMeta;
}) {
  const { t, n, money, dateTime } = useI18n();
  const baseId = useId();

  const label = rec.label ?? "hold";
  const labelKey = `rec.label.${label}` as MessageKey;
  const translatedLabel = t(labelKey);
  const labelText = translatedLabel === labelKey ? label.replace(/_/g, " ") : translatedLabel;
  const tone = stanceTone(label);
  const neutral = label === "hold" || label === "watchlist";
  const hasConfidence = typeof rec.confidence === "number" && Number.isFinite(rec.confidence);
  const basis = parseBasis(rec.confidence_basis);

  const insufficientSignals = (basis?.signals ?? []).filter(
    (signal) => typeof signal.sufficiency === "string" && signal.sufficiency.toLowerCase() === "insufficient",
  );

  const hasSupport = isMarketValue(rec.support_level);
  const hasResistance = isMarketValue(rec.resistance_level);
  const hasTarget = isMarketValue(rec.target_price);
  const hasStop = isMarketValue(rec.suggested_stop);
  const levelRows = [
    {
      key: "support",
      label: t("rec.support"),
      value: hasSupport ? money(rec.support_level) : t("rec.levelUnavailable"),
      method: hasSupport ? t("rec.method.supportDefault") : null,
    },
    {
      key: "resistance",
      label: t("rec.resistance"),
      value: hasResistance ? money(rec.resistance_level) : t("rec.levelUnavailable"),
      method: hasResistance ? t("rec.method.resistanceDefault") : null,
    },
    {
      key: "target",
      label: t("rec.target"),
      value: hasTarget
        ? money(rec.target_price)
        : neutral
          ? t("rec.noTarget")
          : t("rec.levelUnavailable"),
      method: hasTarget
        ? (rec.target_price_method ?? t("rec.methodNotRecorded"))
        : null,
    },
    {
      key: "stop",
      label: t("rec.stop"),
      value: hasStop
        ? money(rec.suggested_stop)
        : neutral
          ? t("rec.noTarget")
          : t("rec.levelUnavailable"),
      method: hasStop
        ? (rec.suggested_stop_method ?? t("rec.methodNotRecorded"))
        : null,
    },
  ];

  const hasMissingLists = skipped !== undefined || failed !== undefined;
  const skippedList = skipped ?? [];
  const failedList = failed ?? [];

  return (
    <article aria-label={t("rec.title")} className="research-report">
      <EvidenceSection headingId={`${baseId}-stance`} title={t("rec.section.stance")}>
        <div className="flex flex-wrap items-start gap-6">
          <div className="min-w-0">
            <p className="text-xs text-faint">{t("rec.title")}</p>
            <p
              className={`mt-1.5 inline-block rounded-md border px-3 py-1.5 text-base font-semibold ${TONE_CLASSES[tone]}`}
            >
              {labelText}
            </p>
          </div>

          <div className="min-w-0 flex-1 basis-56">
            <p className="text-xs text-faint">{t("rec.confidence")}</p>
            <p className="mt-1.5 font-mono text-2xl tnum text-ink">
              {hasConfidence ? n(rec.confidence, 1) : t("rec.confidenceMissing")}
            </p>
            {hasConfidence && <ConfidenceBar value={rec.confidence} />}
            {/* Always shown alongside the figure so a backend explanation cannot omit this distinction. */}
            <Caveat>{t("rec.confidenceNotProbability")}</Caveat>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {basis?.explanation ? basis.explanation : t("rec.confidenceExplain")}
            </p>
          </div>

          <dl>
            <Stat
              label={t("rec.horizon")}
              value={rec.horizon ? rec.horizon : t("rec.missingField")}
              mono={false}
            />
          </dl>
        </div>

        <div className="mt-4 border-t border-line pt-3">
          <p className="mb-2 text-xs text-faint">{t("rec.allStances")}</p>
          <ul aria-label={t("rec.allStances")} className="flex flex-wrap gap-2">
            {STANCE_LABELS.map((item) => {
              const active = item === label;
              const itemTone = stanceTone(item);
              return (
                <li
                  key={item}
                  aria-current={active ? "true" : undefined}
                  className={`rounded-md px-2.5 py-1 text-xs ${
                    active
                      ? `border-2 font-semibold ${TONE_CLASSES[itemTone]}`
                      : "border border-line bg-surface text-faint"
                  }`}
                >
                  {t(`rec.label.${item}` as MessageKey)}
                  {active && <span className="sr-only"> ({t("rec.activeStance")})</span>}
                </li>
              );
            })}
          </ul>
        </div>

        <ConfidenceBasisSection basis={basis} />

        {/* Kept beside the calibrated score so the contrast stays visible without letting it count. */}
        {rec.model_self_reported_confidence !== null &&
          rec.model_self_reported_confidence !== undefined && (
            <div className="mt-4 border-t border-line pt-3">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-xs text-faint">{t("rec.modelSelfReported")}</span>
                <span className="font-mono text-sm tnum text-muted line-through decoration-faint/60">
                  {n(rec.model_self_reported_confidence, 1)}
                </span>
              </div>
              <Caveat>{t("rec.modelSelfReportedNote")}</Caveat>
            </div>
          )}
      </EvidenceSection>

      <EvidenceSection headingId={`${baseId}-factors`} title={t("rec.section.factors")}>
        {rec.reasoning && (
          <div className="mb-4 border-b border-line pb-4">
            <p className="mb-1 text-xs text-faint">{t("rec.reasoning")}</p>
            <p className="research-copy text-sm leading-relaxed text-ink/90">{rec.reasoning}</p>
          </div>
        )}

        {/* Both lists stay open and side by side from md up so counter-evidence is never hidden. */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FactorColumn
            title={t("rec.supporting")}
            items={rec.supporting_factors}
            emptyMessage={t("rec.noSupporting")}
            marker="+"
            tone="rise"
          />
          <FactorColumn
            title={t("rec.conflicting")}
            items={rec.conflicting_factors}
            emptyMessage={t("rec.noConflicting")}
            marker="-"
            tone="fall"
          />
        </div>

        {rec.risk_factors?.length ? (
          <div className="mt-4">
            <FactorColumn
              title={t("rec.risks")}
              items={rec.risk_factors}
              emptyMessage={t("common.none")}
              marker="!"
              tone="watch"
            />
          </div>
        ) : null}

        {(rec.bullish_scenario || rec.bearish_scenario) && (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {rec.bullish_scenario && (
              <div className="rounded-md border border-line bg-surface p-3">
                <p className="mb-1.5 text-xs font-medium text-muted">{t("rec.bullish")}</p>
                <p className="text-sm leading-relaxed text-ink/90">{rec.bullish_scenario}</p>
              </div>
            )}
            {rec.bearish_scenario && (
              <div className="rounded-md border border-line bg-surface p-3">
                <p className="mb-1.5 text-xs font-medium text-muted">{t("rec.bearish")}</p>
                <p className="text-sm leading-relaxed text-ink/90">{rec.bearish_scenario}</p>
              </div>
            )}
          </div>
        )}
      </EvidenceSection>

      <EvidenceSection headingId={`${baseId}-missing`} title={t("rec.missingEvidence")}>
        {!hasMissingLists ? (
          <p className="text-sm text-muted">{t("rec.missingEvidenceUnknown")}</p>
        ) : skippedList.length === 0 && failedList.length === 0 ? (
          <p className="text-sm text-muted">{t("rec.noMissingAgents")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {skippedList.length > 0 && (
              <div className="min-w-0">
                <p className="mb-1.5 text-xs font-medium text-watch">{t("analysis.skipped")}</p>
                <ul className="space-y-1.5">
                  {skippedList.map((entry, index) => (
                    <li key={`${entry.agent}-${index}`} className="text-xs leading-relaxed text-muted">
                      <span className="font-mono text-ink">{entry.agent.replace(/_/g, " ")}</span>
                      <span>: {entry.reason?.trim() ? entry.reason : t("rec.noReasonGiven")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {failedList.length > 0 && (
              <div className="min-w-0">
                <p className="mb-1.5 text-xs font-medium text-fall">{t("analysis.agentFailed")}</p>
                <ul className="space-y-1.5">
                  {failedList.map((entry, index) => (
                    <li key={`${entry.agent}-${index}`} className="text-xs leading-relaxed text-fall">
                      <span className="font-mono">{entry.agent.replace(/_/g, " ")}</span>
                      <span className="text-muted">
                        : {entry.reason?.trim() ? entry.reason : t("rec.noReasonGiven")}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {insufficientSignals.length > 0 && (
          <div className="mt-4 border-t border-line pt-3">
            <p className="mb-1.5 text-xs font-medium text-watch">{t("rec.insufficientSignals")}</p>
            <ul className="flex flex-wrap gap-2">
              {insufficientSignals.map((signal, index) => (
                <li
                  key={`${signal.agent ?? "signal"}-${index}`}
                  className="rounded border border-watch/40 bg-watch/10 px-2 py-0.5 font-mono text-xs text-watch"
                >
                  {(signal.agent ?? t("rec.valueUnknown")).replace(/_/g, " ")}
                </li>
              ))}
            </ul>
          </div>
        )}

        {skippedList.length > 0 && <Caveat>{t("analysis.skippedNote")}</Caveat>}
      </EvidenceSection>

      <EvidenceSection headingId={`${baseId}-levels`} title={t("rec.levelsTitle")}>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {levelRows.map((row) => (
            <div key={row.key} className="min-w-0 rounded-md border border-line bg-surface p-3">
              <dt className="text-xs text-faint">{row.label}</dt>
              <dd className="mt-1 font-mono text-sm tnum text-ink">{row.value}</dd>
              {row.method && (
                <dd className="mt-1.5 text-xs leading-relaxed text-faint">
                  {t("rec.method")}: {row.method}
                </dd>
              )}
            </div>
          ))}
        </dl>

        {neutral && !hasTarget && <Caveat>{t("rec.noTargetReason")}</Caveat>}
        <Caveat>{t("rec.levelsCaveat")}</Caveat>
      </EvidenceSection>

      <EvidenceSection headingId={`${baseId}-invalidation`} title={t("rec.invalidationTitle")}>
        <InvalidationContent invalidation={invalidation} />
      </EvidenceSection>

      <EvidenceSection headingId={`${baseId}-provenance`} title={t("rec.provenance")}>
        <Freshness data={rec} label="freshness.priceData" />
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label={t("rec.model")} value={rec.model ?? t("rec.valueUnknown")} mono={false} />
          <Stat label={t("rec.modelProvider")} value={rec.provider ?? t("rec.valueUnknown")} mono={false} />
          <Stat
            label={t("rec.promptVersion")}
            value={rec.prompt_version ?? t("rec.valueUnknown")}
          />
          <Stat
            label={t("rec.attempts")}
            value={
              rec.attempts !== null && rec.attempts !== undefined
                ? String(rec.attempts)
                : t("rec.valueUnknown")
            }
          />
          <Stat
            label={t("rec.language")}
            value={rec.language ?? t("rec.valueUnknown")}
            mono={false}
          />
          {provenance?.timeframe && (
            <Stat label={t("rec.timeframe")} value={provenance.timeframe} />
          )}
          {provenance?.mode && (
            <Stat label={t("rec.mode")} value={provenance.mode} mono={false} />
          )}
          {provenance?.analysisResultId && (
            <Stat
              label={t("rec.analysisId")}
              value={<span className="break-all">{provenance.analysisResultId}</span>}
            />
          )}
          <Stat
            label={t("rec.generatedAt")}
            value={provenance?.asOf ? dateTime(provenance.asOf) : t("rec.timeUnknown")}
            mono={Boolean(provenance?.asOf)}
          />
        </dl>
        <Caveat>{t("rec.provenanceNote")}</Caveat>
      </EvidenceSection>
    </article>
  );
}

function EvidenceSection({
  headingId,
  title,
  children,
}: {
  headingId: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="research-section rounded-lg border border-line bg-raised">
      <header className="research-section__header border-b border-line px-4 py-3">
        <h4 id={headingId} className="research-section__title text-sm font-medium text-ink">
          {title}
        </h4>
      </header>
      <div className="research-section__body p-4">{children}</div>
    </section>
  );
}

function InvalidationContent({ invalidation }: { invalidation?: RecommendationInvalidation }) {
  const { t } = useI18n();

  if (!invalidation || invalidation.status === "empty") {
    return <p className="text-sm text-muted">{t("rec.invalidationUnavailable")}</p>;
  }
  if (invalidation.status === "loading") {
    return <Loading label={t("rec.invalidationLoading")} />;
  }
  if (invalidation.status === "error") {
    return (
      <ErrorNote
        message={invalidation.errorMessage ?? t("rec.invalidationError")}
        onRetry={invalidation.onRetry}
      />
    );
  }
  if (invalidation.status === "mismatch") {
    return <Caveat>{t("rec.invalidationMismatch")}</Caveat>;
  }

  const groups = invalidation.groups ?? [];
  if (!groups.length) {
    return <p className="text-sm text-muted">{t("rec.invalidationUnavailable")}</p>;
  }

  return (
    <div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {groups.map((group) => (
          <div key={group.label} className="min-w-0 rounded-md border border-line bg-surface p-3">
            <p className="mb-1.5 text-xs font-medium text-muted">{group.label}</p>
            {group.conditions.length > 0 ? (
              <ul className="space-y-1.5">
                {group.conditions.map((line, index) => (
                  <li key={index} className="flex gap-2 text-sm leading-relaxed text-fall">
                    <span aria-hidden="true" className="shrink-0 font-mono">
                      !
                    </span>
                    <span className="min-w-0">{line}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t("rec.invalidationUnavailable")}</p>
            )}
          </div>
        ))}
      </div>
      <Caveat>{t("rec.invalidationNote")}</Caveat>
    </div>
  );
}

interface Basis {
  explanation?: string;
  components?: { coverage?: number; agreement?: number; balance?: number };
  signals?: { agent?: string; direction?: number; sufficiency?: string }[];
  confidence?: number;
  raw: unknown;
}

/** Read defensively because the API types `confidence_basis` as a bare object. */
function parseBasis(value: unknown): Basis | null {
  if (!value) return null;
  if (typeof value === "string") return { explanation: value, raw: value };
  if (typeof value !== "object") return null;

  const node = value as Record<string, unknown>;
  return {
    explanation: typeof node.explanation === "string" ? node.explanation : undefined,
    components:
      node.components && typeof node.components === "object"
        ? (node.components as Basis["components"])
        : undefined,
    signals: Array.isArray(node.signals) ? (node.signals as Basis["signals"]) : undefined,
    confidence: typeof node.confidence === "number" ? node.confidence : undefined,
    raw: value,
  };
}

function ConfidenceBasisSection({ basis }: { basis: Basis | null }) {
  const { t, n } = useI18n();
  const components = basis?.components;

  const rows: { key: MessageKey; whatKey: MessageKey; value: number | undefined }[] = [
    {
      key: "rec.component.coverage",
      whatKey: "rec.component.coverageWhat",
      value: typeof components?.coverage === "number" && Number.isFinite(components.coverage)
        ? components.coverage
        : undefined,
    },
    {
      key: "rec.component.agreement",
      whatKey: "rec.component.agreementWhat",
      value: typeof components?.agreement === "number" && Number.isFinite(components.agreement)
        ? components.agreement
        : undefined,
    },
    {
      key: "rec.component.balance",
      whatKey: "rec.component.balanceWhat",
      value: typeof components?.balance === "number" && Number.isFinite(components.balance)
        ? components.balance
        : undefined,
    },
  ];
  const hasAnyComponent = rows.some((row) => row.value !== undefined);

  const directionLabel = (direction: number | undefined) => {
    if (direction === undefined) return t("rec.valueUnknown");
    if (direction > 0) return t("rec.direction.bullish");
    if (direction < 0) return t("rec.direction.bearish");
    return t("rec.direction.neutral");
  };

  const directionTone = (direction: number | undefined) =>
    direction === undefined || direction === 0
      ? "text-muted"
      : direction > 0
        ? "text-rise"
        : "text-fall";

  const sufficiencyLabel = (value: string | undefined) => {
    if (!value) return t("rec.valueUnknown");
    const key = `rec.sufficiency.${value.toLowerCase()}` as MessageKey;
    const translated = t(key);
    return translated === key ? value : translated;
  };

  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="mb-3 text-xs font-medium text-muted">{t("rec.components")}</p>

      {hasAnyComponent ? (
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {rows.map((row) => (
            <div key={row.key} className="grid min-w-0 grid-cols-[1fr_auto] items-baseline gap-x-2">
              <dt className="text-xs text-ink">{t(row.key)}</dt>
              <dd className="font-mono text-xs tnum text-ink">
                {row.value !== undefined ? `${n(row.value * 100, 0)}%` : t("rec.componentMissing")}
              </dd>
              <dd className="col-span-2">
                {row.value !== undefined && (
                  <div aria-hidden="true" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full rounded-full bg-muted"
                      style={{ width: `${Math.max(0, Math.min(1, row.value)) * 100}%` }}
                    />
                  </div>
                )}
                <p className="mt-1 text-xs leading-relaxed text-faint">{t(row.whatKey)}</p>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-xs text-muted">{t("rec.componentsUnavailable")}</p>
      )}

      {basis?.signals?.length ? (
        <div className="mt-4 border-t border-line pt-3">
          <p className="mb-2 text-xs text-faint">{t("rec.signals")}</p>
          <DataTableFrame label={t("rec.signals")}>
            <table className="w-full min-w-[20rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-faint">
                  <th scope="col" className="pb-1.5 pr-4 font-medium">{t("rec.signal.agent")}</th>
                  <th scope="col" className="pb-1.5 pr-4 font-medium">{t("rec.signal.direction")}</th>
                  <th scope="col" className="pb-1.5 font-medium">{t("rec.signal.sufficiency")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {basis.signals.map((signal, index) => (
                  <tr key={index}>
                    <td className="py-1.5 pr-4 font-mono text-xs text-ink">
                      {(signal.agent ?? t("rec.valueUnknown")).replace(/_/g, " ")}
                    </td>
                    <td className={`py-1.5 pr-4 text-xs ${directionTone(signal.direction)}`}>
                      {directionLabel(signal.direction)}
                    </td>
                    <td className="py-1.5 text-xs text-muted">
                      {sufficiencyLabel(signal.sufficiency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableFrame>
        </div>
      ) : null}

      {basis && (
        <details className="mt-4 border-t border-line pt-3">
          <summary className="rounded text-xs text-faint hover:text-muted max-sm:flex max-sm:min-h-11 max-sm:items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise">
            {t("rec.rawBasis")}
          </summary>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap wrap-break-word rounded bg-surface p-2.5 font-mono text-xs leading-relaxed text-muted">
            {JSON.stringify(basis.raw, null, 2)}
          </pre>
        </details>
      )}
    </div>
  );
}

function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div aria-hidden="true" className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
      {/* Single neutral fill so the bar never reads as a red-to-green probability scale. */}
      <div className="h-full rounded-full bg-muted" style={{ width: `${pct}%` }} />
    </div>
  );
}

function FactorColumn({
  title,
  items,
  emptyMessage,
  marker,
  tone,
}: {
  title: string;
  items: string[] | null | undefined;
  emptyMessage: string;
  marker: "+" | "-" | "!";
  tone: "rise" | "fall" | "watch";
}) {
  const headingTone = {
    rise: "text-rise",
    fall: "text-fall",
    watch: "text-watch",
  };
  const markerTone = {
    rise: "text-rise",
    fall: "text-fall",
    watch: "text-watch",
  };

  return (
    <div className="min-w-0 rounded-md border border-line bg-surface p-3">
      <p className={`mb-2 text-xs font-medium ${headingTone[tone]}`}>{title}</p>
      {items?.length ? (
        <ul className="space-y-2">
          {items.map((item, index) => (
            <li key={index} className="flex gap-2 text-sm leading-relaxed text-ink/90">
              <span aria-hidden="true" className={`shrink-0 font-mono ${markerTone[tone]}`}>
                {marker}
              </span>
              <span className="min-w-0">{item}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{emptyMessage}</p>
      )}
    </div>
  );
}
