import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n, type MessageKey } from "@/i18n/context";
import { Freshness } from "@/components/Freshness";
import { Card, Caveat, Empty, ErrorNote, Loading } from "@/components/primitives";
import type { components } from "@/api/schema";

type Guidance = components["schemas"]["GuidanceResponse"];

type Translated = {
  not_holding: Guidance;
  holding: Guidance;
  disclaimer: string;
};

/**
 * Both position readings (holding and not holding) rendered side by side so
 * an asset worth keeping but not worth buying today stays legible.
 */
export function Strategy({ ticker }: { ticker: string }) {
  const { t, n, dateTime, locale } = useI18n();
  // Independent of the header locale so readers can compare hand-written EN/ID copy.
  const [language, setLanguage] = useState<string>(locale);

  const query = useQuery({
    queryKey: ["strategy", ticker],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/assets/{ticker}/strategy", {
        params: { path: { ticker } },
      });
      if (response.status === 404) return null;
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data ?? null;
    },
  });

  if (query.isLoading) return <Loading />;
  if (query.isError) {
    return <ErrorNote message={(query.error as Error).message} onRetry={() => query.refetch()} />;
  }
  if (!query.data) {
    return (
      <Card>
        <Empty message={t("strategy.empty")} hint={t("strategy.emptyHint")} />
      </Card>
    );
  }

  const data = query.data;
  const other = (data.translations ?? {}) as Record<string, Translated>;
  const available = ["en", ...Object.keys(other)];
  const shown = available.includes(language) ? language : "en";
  const view = shown === "en" ? data : (other[shown] ?? data);

  const labelKey = `rec.label.${data.label}` as MessageKey;
  const translatedLabel = t(labelKey);
  const labelText = translatedLabel === labelKey ? data.label.replace(/_/g, " ") : translatedLabel;
  const hasConfidence = typeof data.confidence === "number" && Number.isFinite(data.confidence);

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <div>
              <p className="text-xs text-faint">{t("rec.title")}</p>
              <p className="mt-0.5 text-sm font-medium text-ink">{labelText}</p>
            </div>
            <div>
              <p className="text-xs text-faint">{t("rec.confidence")}</p>
              <p className="mt-0.5 font-mono text-sm tnum text-ink">
                {hasConfidence ? n(data.confidence, 1) : t("rec.confidenceMissing")}
              </p>
            </div>
            <div>
              <p className="text-xs text-faint">{t("strategy.asOf")}</p>
              <p className="mt-0.5 font-mono text-xs tnum text-muted">
                {data.as_of ? dateTime(data.as_of) : t("rec.timeUnknown")}
              </p>
            </div>
          </div>

          {available.length > 1 && (
            <div
              role="group"
              aria-label={t("strategy.language")}
              className="flex overflow-hidden rounded-md border border-line"
            >
              {available.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setLanguage(option)}
                  aria-pressed={shown === option}
                  className={`px-2.5 py-1 text-xs uppercase transition-colors aria-pressed:underline max-sm:min-h-11 max-sm:min-w-11 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-rise ${
                    shown === option ? "bg-hover text-ink" : "text-faint hover:text-muted"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
        </div>
        <Freshness data={data} label="freshness.priceData" />
        <Caveat>{t("rec.confidenceNotProbability")}</Caveat>
        <Caveat>{t("strategy.bothNote")}</Caveat>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <GuidancePanel title={t("strategy.notHolding")} guidance={view.not_holding} />
        <GuidancePanel title={t("strategy.holding")} guidance={view.holding} />
      </div>

      <p className="text-xs leading-relaxed text-faint">{view.disclaimer}</p>
    </div>
  );
}

function GuidancePanel({ title, guidance }: { title: string; guidance: Guidance }) {
  const { t } = useI18n();
  const stanceKey = `stance.${guidance.stance}` as MessageKey;
  const translatedStance = t(stanceKey);
  const stanceText =
    translatedStance === stanceKey ? guidance.stance.replace(/_/g, " ") : translatedStance;

  const tone =
    guidance.stance === "entry_candidate" || guidance.stance === "accumulate_candidate"
      ? "border-buy/40 bg-buy/10 text-buy"
      : guidance.stance === "exit_candidate" || guidance.stance === "avoid"
        ? "border-sell/40 bg-sell/10 text-sell"
        : guidance.stance === "trim_candidate" || guidance.stance === "wait_for_level"
          ? "border-watch/40 bg-watch/10 text-watch"
          : "border-hold/40 bg-hold/10 text-hold";

  const levelLabel = (key: string) => {
    const msgKey = `strategy.level.${key}` as MessageKey;
    const translated = t(msgKey);
    return translated === msgKey ? key.replace(/_/g, " ") : translated;
  };

  return (
    <Card title={title} className="h-full">
      <p className={`inline-block rounded-md border px-2.5 py-1 text-sm font-medium ${tone}`}>
        {stanceText}
      </p>

      <p className="mt-3 text-sm leading-relaxed text-ink/90">{guidance.rationale}</p>

      {guidance.conditions.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs text-faint">{t("strategy.conditions")}</p>
          <ul className="space-y-1.5">
            {guidance.conditions.map((line, index) => (
              <li key={index} className="flex gap-2 text-sm leading-relaxed text-ink/90">
                <span aria-hidden="true" className="shrink-0 font-mono text-muted">
                  +
                </span>
                <span className="min-w-0">{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 border-t border-line pt-3">
        <p className="mb-1.5 text-xs text-faint">{t("strategy.invalidatedIf")}</p>
        {guidance.invalidated_if.length > 0 ? (
          <ul className="space-y-1.5">
            {guidance.invalidated_if.map((line, index) => (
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

      {Object.keys(guidance.reference_levels).length > 0 && (
        <dl className="mt-4 grid grid-cols-1 gap-x-4 gap-y-2 border-t border-line pt-3 sm:grid-cols-2">
          {Object.entries(guidance.reference_levels).map(([key, value]) => (
            <div key={key} className="flex items-baseline justify-between gap-2">
              <dt className="text-xs text-faint">{levelLabel(key)}</dt>
              <dd className="font-mono text-xs tnum text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}
