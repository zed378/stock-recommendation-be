import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n } from "@/i18n/context";
import { Freshness } from "@/components/Freshness";
import { isMarketValue } from "@/components/market/values";
import { Button, ErrorNote } from "@/components/primitives";
import { PageHeader, PageLayout } from "@/components/workspace/Page";
import "@/components/asset/workspace-research.css";
import { AssetTabs } from "@/components/asset/AssetTabs";
import { AssetOverviewTab } from "@/components/asset/AssetOverviewTab";
import { AssetIndicatorsTab } from "@/components/asset/AssetIndicatorsTab";
import { AssetFundamentalsTab } from "@/components/asset/AssetFundamentalsTab";
import { AssetAnalysisTab } from "@/components/asset/AssetAnalysisTab";
import { AssetForecastTab } from "@/components/asset/AssetForecastTab";
import { AssetNewsTab } from "@/components/asset/AssetNewsTab";
import { AssetDecisionsTab } from "@/components/asset/AssetDecisionsTab";
import {
  TIMEFRAMES,
  assetTabId,
  assetTabPanelId,
  parseAssetTab,
  type AssetTab,
  type Timeframe,
} from "@/components/asset/types";

export function AssetDetail() {
  const { ticker = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, n, money } = useI18n();
  const queryClient = useQueryClient();

  const tab = parseAssetTab(searchParams.get("tab"));
  const [timeframe, setTimeframe] = useState<Timeframe>("1d");

  const selectTab = (nextTab: AssetTab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", nextTab);
    setSearchParams(next);
  };

  const candles = useQuery({
    queryKey: ["candles", ticker, timeframe],
    queryFn: async () => {
      const { data, error } = await api.GET("/assets/{ticker}/candles", {
        params: { path: { ticker }, query: { timeframe, limit: 400 } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data ?? [];
    },
  });

  // Distinguishes a listed issuer not yet added locally from a genuine 404.
  const unregistered =
    candles.isError && /not yet\s+added to your platform/.test(
      (candles.error as Error).message,
    );

  const registerIssuer = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/assets/{ticker}/register", {
        params: { path: { ticker } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
    onSuccess: () => {
      // Every tab answered 404 before registration, so reload the full ticker set.
      queryClient.invalidateQueries({ queryKey: ["candles", ticker] });
      queryClient.invalidateQueries({ queryKey: ["indicators", ticker] });
      queryClient.invalidateQueries({ queryKey: ["fundamentals", ticker] });
      queryClient.invalidateQueries({ queryKey: ["evidence", ticker] });
      queryClient.invalidateQueries({ queryKey: ["strategy", ticker] });
      queryClient.invalidateQueries({ queryKey: ["analysis", ticker] });
      queryClient.invalidateQueries({ queryKey: ["news", ticker] });
      queryClient.invalidateQueries({ queryKey: ["trading-decisions", ticker] });
    },
  });

  const ingest = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/assets/{ticker}/ingest", {
        params: { path: { ticker } },
        body: { timeframe, days: 400 },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["candles", ticker] });
      queryClient.invalidateQueries({ queryKey: ["indicators", ticker] });
    },
  });

  const latest = candles.data?.at(-1);
  const previous = candles.data?.at(-2);
  const close = latest?.close;
  const priorClose = isMarketValue(previous?.close) ? Number(previous.close) : null;
  const change = isMarketValue(close) && priorClose !== null ? Number(close) - priorClose : null;
  const changePct = change !== null && priorClose !== null && priorClose > 0 ? change / priorClose : null;

  const tabs: { id: AssetTab; label: string }[] = [
    { id: "overview", label: t("tab.overview") },
    { id: "technical", label: t("tab.technical") },
    { id: "fundamental", label: t("tab.fundamental") },
    { id: "analysis", label: t("tab.aiAnalysis") },
    { id: "forecast", label: t("tab.forecast") },
    { id: "news", label: t("tab.news") },
    { id: "decisions", label: t("tab.decisions") },
  ];

  return (
    <PageLayout>
      <div className="asset-research">
        <header aria-label={ticker.toUpperCase()}>
          <PageHeader
            title={ticker.toUpperCase()}
            description={latest && (
                <div className="asset-research__quote">
                  {isMarketValue(close) ? (
                    <span className="font-mono text-lg tnum text-ink">{money(close)}</span>
                  ) : (
                    <span className="text-sm text-muted">{t("freshness.noClose")}</span>
                  )}
                  {change !== null && changePct !== null && (
                    <span
                      className={`font-mono text-sm tnum ${change >= 0 ? "text-rise" : "text-fall"}`}
                    >
                      {change >= 0 ? "+" : ""}
                      {n(change, 2)} ({change >= 0 ? "+" : ""}
                      {n(changePct * 100, 2)}%)
                    </span>
                  )}
                </div>
            )}
            context={latest && (
                <Freshness data={{ ...latest, latest_data_at: latest.latest_data_at ?? latest.timestamp }} />
            )}
            actions={
              <div className="asset-research__toolbar">
                <div
                  role="group"
                  aria-label={t("timeframe.label")}
                  className="asset-research__timeframes"
                >
                  {TIMEFRAMES.map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={timeframe === option}
                      onClick={() => setTimeframe(option)}
                      className={`px-2.5 py-1 font-mono text-xs transition-colors aria-pressed:underline max-sm:min-h-11 max-sm:min-w-11 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-rise ${
                        timeframe === option ? "bg-hover text-ink" : "text-muted hover:text-ink"
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
                <Button variant="ghost" busy={ingest.isPending} onClick={() => ingest.mutate()}>
                  {ingest.isPending ? t("asset.ingesting") : t("asset.ingest")}
                </Button>
              </div>
            }
          />
        </header>

        {/* Kept above the tabs because every tab 404s until the issuer is added. */}
        {unregistered && (
          <div className="rounded-lg border border-watch/25 bg-watch/5 px-4 py-3">
            <p className="text-sm font-medium text-watch">
              {t("asset.notAdded", { ticker: ticker.toUpperCase() })}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              {t("asset.notAddedHint")}
            </p>
            <div className="mt-3">
              <Button busy={registerIssuer.isPending} onClick={() => registerIssuer.mutate()}>
                {t("asset.add")}
              </Button>
            </div>
            {registerIssuer.isError && (
              <p className="mt-2 text-xs text-fall">
                {(registerIssuer.error as Error).message}
              </p>
            )}
          </div>
        )}

        {registerIssuer.isSuccess && registerIssuer.data && (
          <p className="rounded-md border border-rise/25 bg-rise/5 px-3 py-2 text-xs text-rise">
            {typeof registerIssuer.data.seeded_bars === "number"
              ? t("asset.added", { count: registerIssuer.data.seeded_bars })
              : t("asset.addedNoCount")}
          </p>
        )}

        {ingest.isSuccess && ingest.data && (
          <p className="rounded-md border border-rise/25 bg-rise/5 px-3 py-2 text-xs text-rise">
            {t("asset.ingestDone", { count: ingest.data.inserted + ingest.data.updated })}
          </p>
        )}
        {ingest.isError && <ErrorNote message={(ingest.error as Error).message} />}

        <AssetTabs
          tabs={tabs}
          active={tab}
          onChange={selectTab}
          label={t("asset.tabsLabel")}
        />

        <div
          role="tabpanel"
          id={assetTabPanelId(tab)}
          aria-labelledby={assetTabId(tab)}
          tabIndex={0}
          className="asset-research__tab-panel focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rise"
        >
          {tab === "overview" && (
            <AssetOverviewTab
              ticker={ticker}
              candles={candles.data}
              isLoading={candles.isLoading}
              isError={candles.isError}
              error={candles.error as Error | null}
              unregistered={unregistered}
              isIngesting={ingest.isPending}
              onRetry={() => candles.refetch()}
              onIngest={() => ingest.mutate()}
            />
          )}

          {tab === "technical" && (
            <AssetIndicatorsTab
              ticker={ticker}
              timeframe={timeframe}
              candlesPending={candles.isLoading}
              unregistered={unregistered}
            />
          )}
          {tab === "fundamental" && (
            <AssetFundamentalsTab
              ticker={ticker}
              candlesPending={candles.isLoading}
              unregistered={unregistered}
            />
          )}
          {tab === "analysis" && (
            <AssetAnalysisTab
              ticker={ticker}
              timeframe={timeframe}
              candlesPending={candles.isLoading}
              unregistered={unregistered}
            />
          )}
          {tab === "forecast" && (
            <AssetForecastTab
              ticker={ticker}
              timeframe={timeframe}
              candlesPending={candles.isLoading}
              unregistered={unregistered}
            />
          )}
          {tab === "news" && (
            <AssetNewsTab
              ticker={ticker}
              candlesPending={candles.isLoading}
              unregistered={unregistered}
            />
          )}
          {tab === "decisions" && (
            <AssetDecisionsTab
              ticker={ticker}
              candlesPending={candles.isLoading}
              unregistered={unregistered}
            />
          )}
        </div>
      </div>
    </PageLayout>
  );
}
