import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n } from "@/i18n/context";
import { Freshness } from "@/components/Freshness";
import {
  Button,
  Card,
  Caveat,
  Empty,
  ErrorNote,
  inlineControlClass,
  Loading,
} from "@/components/primitives";
import {
  Recommendation,
  type RecommendationInvalidation,
  type RecommendationProvenanceMeta,
} from "@/components/Recommendation";
import { LanguageSwitch, TranslationNotice } from "@/components/TranslateToggle";
import { TradingAgentsPanel } from "@/components/TradingAgentsPanel";
import { useTranslation } from "@/components/useTranslation";
import type { components } from "@/api/schema";
import type { Timeframe } from "./types";

type AgentPayload = {
  language?: string;
  translations?: Record<string, { fields?: Record<string, unknown> }>;
  [key: string]: unknown;
};

// Reading the latest analysis takes no timeframe; running one passes it in the body.
export function AssetAnalysisTab({
  ticker,
  timeframe,
  candlesPending = false,
  unregistered = false,
}: {
  ticker: string;
  timeframe: Timeframe;
  candlesPending?: boolean;
  unregistered?: boolean;
}) {
  const { t, dateTime, locale } = useI18n();
  const queryClient = useQueryClient();

  const existing = useQuery({
    queryKey: ["analysis", ticker],
    enabled: !candlesPending && !unregistered,
    queryFn: async () => {
      const { data, error, response } = await api.GET("/assets/{ticker}/analysis", {
        params: { path: { ticker } },
      });
      if (response.status === 404) return null;
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data ?? null;
    },
  });

  // Queued via background job so proxy timeouts (e.g. Cloudflare 100s) cannot drop a multi-agent run.
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [analysisMode, setAnalysisMode] = useState<"standard" | "trading_agents">("standard");

  const start = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/assets/{ticker}/analysis/background", {
        params: { path: { ticker } },
        body: {
          timeframe,
          exchange: "IDX",
          include_recommendation: true,
          mode: analysisMode,
          max_debate_rounds: 2,
          max_risk_rounds: 1,
          include_social_vendors: analysisMode === "trading_agents",
        },
      });
      if (error) throw new Error(errorMessage(error, t("analysis.failed")));
      return data;
    },
    onSuccess: (data) => {
      setJobError(null);
      setJobId(String(data.job_id));
    },
  });

  const job = useQuery({
    queryKey: ["analysis-job", jobId],
    enabled: jobId !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/jobs/{job_id}", {
        params: { path: { job_id: jobId as string } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && ["succeeded", "failed", "dead"].includes(status) ? false : 4000;
    },
  });

  useEffect(() => {
    const status = job.data?.status;
    if (!status) return;

    if (status === "succeeded") {
      queryClient.invalidateQueries({ queryKey: ["analysis", ticker] });
      queryClient.invalidateQueries({ queryKey: ["trading-decisions", ticker] });
      queryClient.invalidateQueries({ queryKey: ["strategy", ticker] });
      queryClient.invalidateQueries({ queryKey: ["evidence", ticker] });
      setJobId(null);
    } else if (status === "failed" || status === "dead") {
      setJobError(job.data?.last_error || t("analysis.failed"));
      setJobId(null);
    }
  }, [job.data?.status, job.data?.last_error, queryClient, ticker, t]);

  const running = start.isPending || jobId !== null;
  const result = existing.data;

  const bothLanguagesReady = useMemo(() => {
    const agents = (result?.agents ?? {}) as Record<string, AgentPayload>;
    const entries = Object.values(agents);
    if (!entries.length) return false;
    const source = entries[0]?.language ?? "en";
    const target = source === "id" ? "en" : "id";
    return entries.some((agent) => agent?.translations?.[target]?.fields);
  }, [result]);

  const analysisLanguage = useMemo(() => {
    const agents = (result?.agents ?? {}) as Record<string, AgentPayload>;
    return Object.values(agents)[0]?.language ?? "en";
  }, [result]);

  // Kept above early returns so hook order stays stable across loading states.
  const translation = useTranslation(
    (result?.recommendation ?? {}) as unknown as Record<string, unknown>,
  );

  const strategy = useQuery({
    queryKey: ["strategy", ticker],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/assets/{ticker}/strategy", {
        params: { path: { ticker } },
      });
      if (response.status === 404) return null;
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data ?? null;
    },
    enabled: Boolean(result),
  });

  const {
    data: strategyData,
    isLoading: strategyLoading,
    isError: strategyIsError,
    error: strategyError,
    refetch: refetchStrategy,
  } = strategy;

  const rec = result?.recommendation ?? null;
  const strategyMatchesRec = Boolean(
    rec &&
      strategyData &&
      result?.analysis_result_id &&
      strategyData.analysis_result_id === result.analysis_result_id &&
      strategyData.label === rec.label &&
      Math.abs(strategyData.confidence - rec.confidence) < 0.01,
  );

  const invalidation: RecommendationInvalidation | undefined = useMemo(() => {
    if (!rec) return undefined;
    if (strategyLoading) return { status: "loading" };
    if (strategyIsError) {
      return {
        status: "error",
        errorMessage: (strategyError as Error).message,
        onRetry: () => {
          refetchStrategy();
        },
      };
    }
    if (!strategyData) return { status: "empty" };
    if (!strategyMatchesRec) return { status: "mismatch" };

    const activeLang = translation.showing ? translation.target : translation.source;
    const translations = (strategyData.translations ?? {}) as Record<
      string,
      {
        not_holding?: { invalidated_if?: string[] };
        holding?: { invalidated_if?: string[] };
      }
    >;
    const localized =
      activeLang === "en"
        ? strategyData
        : (translations[activeLang] ?? translations[locale] ?? strategyData);

    return {
      status: "ready",
      groups: [
        {
          label: t("strategy.notHolding"),
          conditions: localized.not_holding?.invalidated_if ?? [],
        },
        {
          label: t("strategy.holding"),
          conditions: localized.holding?.invalidated_if ?? [],
        },
      ],
    };
  }, [
    rec,
    strategyLoading,
    strategyIsError,
    strategyError,
    strategyData,
    refetchStrategy,
    strategyMatchesRec,
    translation.showing,
    translation.target,
    translation.source,
    locale,
    t,
  ]);

  const provenanceMeta: RecommendationProvenanceMeta | undefined = result
    ? {
        timeframe: result.timeframe,
        mode: result.mode,
        analysisResultId: result.analysis_result_id,
        asOf: strategyMatchesRec ? strategy.data?.as_of ?? null : null,
      }
    : undefined;

  const exportPdf = useMutation({
    mutationFn: async (language: string) => {
      const { buildAnalysisPdf, downloadPdf } = await import("@/export/analysisPdf");
        const { loadPdfMarketData } = await import("@/export/analysisPdfData");
        const reportTimeframe = result?.timeframe ?? timeframe;
        const marketData = await loadPdfMarketData(ticker, reportTimeframe,
          result?.recommendation?.latest_data_at ?? result?.latest_data_at);
      const blob = await buildAnalysisPdf({
        ticker: ticker.toUpperCase(),
        language,
          timeframe: reportTimeframe,
        generatedAt: dateTime(new Date().toISOString()),
          marketData,
        recommendation: result?.recommendation ?? null,
          strategy: strategyMatchesRec ? strategy.data ?? null : null,
        agents: (result?.agents ?? {}) as Record<string, Record<string, unknown>>,
        labels: {
          title: t("analysis.title"),
          generated: t("export.generated"),
          timeframe: t("export.timeframe"),
          recommendation: t("rec.title"),
          confidence: t("rec.confidence"),
          horizon: t("rec.horizon"),
          entry: t("export.entry"),
          target: t("rec.target"),
          stop: t("rec.stop"),
          rationale: t("rec.reasoning"),
          strategy: t("tab.strategy"),
          notHolding: t("strategy.notHolding"),
          holding: t("strategy.holding"),
          conditions: t("strategy.conditions"),
          invalidatedIf: t("strategy.invalidatedIf"),
          agents: t("export.agents"),
          disclaimer: t("disclaimer.title"),
          disclaimerBody: t("disclaimer.long"),
          page: t("export.page"),
        },
      });
      downloadPdf(blob, `${ticker.toUpperCase()}-analysis-${language}.pdf`);
    },
  });

  const runButton = (
    <div className="flex flex-wrap items-center gap-2">
      <select
        className={`${inlineControlClass} text-xs`}
        value={analysisMode}
        disabled={running}
        onChange={(e) => setAnalysisMode(e.target.value as "standard" | "trading_agents")}
        aria-label={t("rec.mode")}
      >
        <option value="standard">{t("analysis.standard")}</option>
        <option value="trading_agents">{t("agents.title")}</option>
      </select>
      <Button busy={running} onClick={() => start.mutate()}>
        {running ? t("analysis.running") : t("analysis.run")}
      </Button>
    </div>
  );

  if (candlesPending) return <Loading />;
  if (unregistered) {
    return (
      <Card>
        <Empty message={t("asset.notAdded", { ticker: ticker.toUpperCase() })} />
      </Card>
    );
  }
  if (existing.isLoading) return <Loading />;
  if (existing.isError) {
    return (
      <ErrorNote
        message={(existing.error as Error).message}
        onRetry={() => existing.refetch()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-ink">{t("analysis.title")}</h2>
        <div className="flex flex-wrap items-center gap-2 [&_button]:whitespace-nowrap">
          {result && !running && bothLanguagesReady && (
            <LanguageSwitch
              showing={translation.showing}
              isPending={translation.isPending}
              source={translation.source}
              target={translation.target}
              onOriginal={translation.showOriginal}
              onTranslate={translation.showTranslation}
            />
          )}
          {result && !running && (
            bothLanguagesReady ? (
              <select
                className={`${inlineControlClass} text-xs`}
                value=""
                disabled={exportPdf.isPending}
                onChange={(event) => {
                  if (event.target.value) exportPdf.mutate(event.target.value);
                  event.target.value = "";
                }}
                aria-label={t("export.pdf")}
              >
                <option value="">
                  {exportPdf.isPending ? t("export.building") : t("export.pdf")}
                </option>
                <option value="en">{t("export.inEnglish")}</option>
                <option value="id">{t("export.inIndonesian")}</option>
              </select>
            ) : (
              <Button
                variant="ghost"
                busy={exportPdf.isPending}
                onClick={() => exportPdf.mutate(analysisLanguage)}
              >
                {t("export.pdf")}
              </Button>
            )
          )}
          {runButton}
        </div>
      </div>

      {exportPdf.isError && (
        <ErrorNote message={(exportPdf.error as Error).message} />
      )}

      {running && (
        <Card>
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <Loading label={t("analysis.running")} />
            <p className="text-xs text-faint">{t("analysis.runningHint")}</p>
          </div>
        </Card>
      )}

      {start.isError && <ErrorNote message={(start.error as Error).message} />}
      {jobError && <ErrorNote message={jobError} onRetry={() => setJobError(null)} />}

      {!running && !result && (
        <Card>
          <Empty message={t("analysis.empty")} />
        </Card>
      )}

      {result && !running && (
        <>
          <Freshness data={result} label="analysis.title" />
          {result.recommendation && (
            <RecommendationPanel
              rec={result.recommendation}
              rendered={translation.rendered}
              showing={translation.showing}
              error={translation.error}
              skipped={result.skipped}
              failed={result.failed}
              invalidation={invalidation}
              provenance={provenanceMeta}
            />
          )}
          <AgentRoster result={result} showMissing={!result.recommendation} />
          <AgentReports agents={result.agents} showing={translation.showing} />
          <TradingAgentsPanel ticker={ticker} trace={result.trading_agents} provenance={result} />
        </>
      )}
    </div>
  );
}

function RecommendationPanel({
  rec,
  rendered,
  showing,
  error,
  skipped,
  failed,
  invalidation,
  provenance,
}: {
  rec: NonNullable<components["schemas"]["AnalysisResponse"]["recommendation"]>;
  rendered: Record<string, unknown>;
  showing: boolean;
  error: string | null;
  skipped: components["schemas"]["AnalysisResponse"]["skipped"];
  failed: components["schemas"]["AnalysisResponse"]["failed"];
  invalidation?: RecommendationInvalidation;
  provenance?: RecommendationProvenanceMeta;
}) {
  const { t } = useI18n();

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-medium text-ink">{t("rec.title")}</h3>

      <TranslationNotice showing={false} error={error} />

      <Recommendation
        rec={{
          ...rec,
          ...rendered,
          data_source: rec.data_source,
          latest_data_at: rec.latest_data_at,
          is_delayed: rec.is_delayed,
        }}
        skipped={skipped}
        failed={failed}
        invalidation={invalidation}
        provenance={provenance}
      />

      <TranslationNotice showing={showing} error={null} />
    </div>
  );
}

function AgentReports({
  agents,
  showing,
}: {
  agents: unknown;
  showing: boolean;
}) {
  const { t } = useI18n();

  const entries = useMemo(() => {
    if (!agents || typeof agents !== "object") return [];
    return Object.entries(agents as Record<string, AgentPayload>);
  }, [agents]);

  if (!entries.length) return null;

  // Derived from the agents themselves in case an older run mismatches the recommendation locale tag.
  const source = entries[0][1]?.language ?? "en";
  const target = source === "id" ? "en" : "id";
  const available = entries.some((entry) => entry[1]?.translations?.[target]?.fields);

  return (
    <Card title={t("analysis.agentFindings")}>
      {showing && !available && (
        <div className="mb-4 rounded-md border border-watch/30 bg-watch/5 px-3 py-2">
          <p className="text-xs leading-relaxed text-watch">
            {t("analysis.noAgentTranslation")}
          </p>
        </div>
      )}

      <div className="space-y-5">
        {entries.map(([name, payload]) => (
          <AgentReport
            key={name}
            name={name}
            payload={payload}
            translated={showing ? payload?.translations?.[target]?.fields : undefined}
          />
        ))}
      </div>
    </Card>
  );
}

function AgentReport({
  name,
  payload,
  translated,
}: {
  name: string;
  payload: AgentPayload;
  translated: Record<string, unknown> | undefined;
}) {
  const { t } = useI18n();
  const fields = { ...payload, ...(translated ?? {}) };

  const prose = ["summary", "reasoning"]
    .map((key) => fields[key])
    .filter((value): value is string => typeof value === "string" && value.length > 0);

  const lists = (
    [
      ["signals", "analysis.signals"],
      ["supporting_factors", "rec.supporting"],
      ["conflicting_factors", "rec.conflicting"],
      ["risk_factors", "rec.risks"],
      ["watch_items", "analysis.watchItems"],
      ["disagreements", "analysis.disagreements"],
    ] as const
  )
    .map(([key, label]) => [label, fields[key]] as const)
    .filter(([, value]) => Array.isArray(value) && value.length > 0);

  if (!prose.length && !lists.length) return null;

  return (
    <section>
      <h3 className="mb-1.5 font-mono text-xs uppercase tracking-wide text-muted">
        {name.replace(/_/g, " ")}
      </h3>
      {prose.map((text) => (
        <p key={text.slice(0, 40)} className="text-sm leading-relaxed text-ink/90">
          {text}
        </p>
      ))}
      {lists.map(([label, value]) => (
        <div key={label} className="mt-2">
          <p className="text-xs text-faint">{t(label)}</p>
          <ul className="mt-0.5 space-y-0.5">
            {(value as unknown[]).map((item, index) => (
              <li key={index} className="text-xs leading-relaxed text-muted">
                {typeof item === "string" ? item : JSON.stringify(item)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function AgentRoster({
  result,
  showMissing = true,
}: {
  result: { agents?: unknown; skipped?: unknown; failed?: unknown };
  showMissing?: boolean;
}) {
  const { t } = useI18n();

  // The API returns `agents` keyed by name, not as an array.
  const agents =
    result.agents && typeof result.agents === "object"
      ? Object.keys(result.agents as Record<string, unknown>)
      : [];
  const skipped = showMissing && Array.isArray(result.skipped) ? result.skipped : [];
  const failed = showMissing && Array.isArray(result.failed) ? result.failed : [];

  const nameOf = (entry: unknown) =>
    typeof entry === "string" ? entry : String((entry as { agent?: string })?.agent ?? "");
  const reasonOf = (entry: unknown) =>
    typeof entry === "object" && entry
      ? String((entry as { reason?: string }).reason ?? "")
      : "";

  return (
    <Card>
      <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
        <div>
          <p className="mb-1.5 text-xs text-faint">{t("analysis.agentsRan")}</p>
          <div className="flex flex-wrap gap-1.5">
            {agents.map((agent, index) => (
              <span
                key={index}
                className="rounded border border-rise/25 bg-rise/5 px-2 py-0.5 font-mono text-xs text-rise"
              >
                {nameOf(agent).replace(/_/g, " ")}
              </span>
            ))}
          </div>
        </div>

        {skipped.length > 0 && (
          <div className="min-w-0 flex-1 basis-56">
            <p className="mb-1.5 text-xs text-faint">{t("analysis.skipped")}</p>
            <ul className="space-y-1">
              {skipped.map((entry, index) => (
                <li key={index} className="text-xs text-muted">
                  <span className="font-mono text-watch">
                    {nameOf(entry).replace(/_/g, " ")}
                  </span>
                  {reasonOf(entry) && <span className="text-faint">: {reasonOf(entry)}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {failed.length > 0 && (
          <div className="min-w-0 flex-1 basis-56">
            <p className="mb-1.5 text-xs text-faint">{t("analysis.agentFailed")}</p>
            <ul className="space-y-1">
              {failed.map((entry, index) => (
                <li key={index} className="text-xs text-fall">
                  <span className="font-mono">{nameOf(entry).replace(/_/g, " ")}</span>
                  {reasonOf(entry) && <span className="text-faint">: {reasonOf(entry)}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {skipped.length > 0 && <Caveat>{t("analysis.skippedNote")}</Caveat>}
    </Card>
  );
}
