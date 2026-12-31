import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { Freshness, type PriceMetadata } from "@/components/Freshness";
import { isMarketValue } from "@/components/market/values";
import { Card, Empty, ErrorNote, Loading, tickerLinkHitArea } from "@/components/primitives";
import { useI18n } from "@/i18n/context";
import { WIDGET_META } from "./types";

const MAX_PICKS = 5;

interface PickRow extends PriceMetadata {
  ticker: string;
  name: string | null;
  sector: string | null;
  close: string | null;
  score: number;
  out_of: number;
  met: { key: string; describes: string; weight: number }[];
}

export function StockPicksWidget() {
  const { t, n, money } = useI18n();
  const meta = WIDGET_META.stock_picks;

  const query = useQuery({
    queryKey: ["stock-picks", "dashboard", "7d", MAX_PICKS],
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/stock-picks", {
        params: { query: { horizon: "7d", limit: MAX_PICKS } },
        signal,
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
  });

  const picks = (query.data?.picks ?? []) as unknown as PickRow[];

  return (
    <div data-testid="widget-stock_picks" className="workspace-dashboard-widget min-w-0">
      <Card
        title={t(meta.title)}
        action={
          <Link
            to={meta.to}
            className="workspace-pilot-link inline-flex items-center text-xs font-medium text-rise hover:text-ink max-sm:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
          >
            {t(meta.openLabel)}
          </Link>
        }
      >
        {query.isLoading ? (
          <Loading label={t("dashboard.widget.stock_picks.loading")} />
        ) : query.isError ? (
          <div role="alert">
            <ErrorNote message={query.error.message} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-md border border-watch/30 bg-watch/5 px-3 py-2">
              <p className="text-xs font-medium text-watch">{t("picks.notAForecast")}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                {query.data?.caveat ?? t("picks.horizonNote")}
              </p>
            </div>

            <p className="text-xs text-faint">
              {t("picks.considered", { count: query.data?.considered ?? 0 })}
              {query.data?.insufficient_history?.length ? (
                <>
                  {" · "}
                  {t("picks.insufficient", {
                    count: query.data.insufficient_history.length,
                  })}
                </>
              ) : null}
            </p>

            {picks.length === 0 ? (
              <Empty message={t("picks.empty")} hint={t("picks.emptyHint")} />
            ) : (
              <ul className="divide-y divide-line">
                {picks.map((pick) => {
                  const firstCondition = pick.met?.[0]?.describes;
                  const extraCount = Math.max(0, (pick.met?.length ?? 0) - 1);
                  return (
                    <li key={pick.ticker} className="space-y-1 py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <Link
                          to={`/assets/${encodeURIComponent(pick.ticker)}`}
                          className={`font-mono text-sm font-semibold text-ink hover:text-rise focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise ${tickerLinkHitArea}`}
                        >
                          {pick.ticker}
                        </Link>
                        {pick.name && (
                          <span className="min-w-0 truncate text-xs text-muted">{pick.name}</span>
                        )}
                        <span className="ml-auto font-mono text-sm tnum text-ink">
                          {isMarketValue(pick.close) ? money(pick.close) : t("freshness.noClose")}
                        </span>
                        <span className="font-mono text-xs tnum text-muted">
                          {t("picks.score")} {n(pick.score, 1)}/{n(pick.out_of, 1)}
                        </span>
                      </div>
                      {firstCondition && (
                        <p className="text-xs text-muted">
                          {firstCondition}
                          {extraCount > 0 && (
                            <span className="ml-1.5 text-faint">
                              {t("dashboard.widget.stock_picks.moreConditions", {
                                count: extraCount,
                              })}
                            </span>
                          )}
                        </p>
                      )}
                      <Freshness data={pick} />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
