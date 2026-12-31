import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { Freshness } from "@/components/Freshness";
import { DirectionValue, MissingValue } from "@/components/market/DirectionValue";
import { ViewMeta } from "@/components/market/ViewMeta";
import {
  decimalSign,
  formatMetricNumber,
  formatSignedPct,
  moverDirection,
  type MarketMover,
} from "@/components/market/format";
import { Card, Empty, ErrorNote, Loading } from "@/components/primitives";
import { useI18n } from "@/i18n/context";
import { WIDGET_META } from "./types";

const MAX_MOVERS = 5;
const MAX_SECTORS = 5;

export function MarketOverviewWidget() {
  const { t, n, money } = useI18n();
  const meta = WIDGET_META.market_overview;

  const query = useQuery({
    queryKey: ["market-overview", "latest", MAX_MOVERS],
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/market-overview", {
        params: { query: { movers_limit: MAX_MOVERS } },
        signal,
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
    staleTime: 60_000,
  });

  const data = query.data;
  const isEmpty =
    !query.isLoading &&
    !query.isError &&
    (!data || data.session_date === null || data.completeness.status === "no_data");

  const renderMoverList = (title: string, rows: MarketMover[]) => (
    <div className="min-w-0 space-y-2">
      <h3 className="text-xs font-medium text-muted">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-faint">{t("dashboard.widget.market_overview.noMovers")}</p>
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line bg-surface">
          {rows.slice(0, MAX_MOVERS).map((row) => {
            const dir = moverDirection(row);
            return (
              <li
                key={row.ticker}
                className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2"
              >
                <div className="flex min-w-0 items-baseline gap-2">
                  <Link
                    to={`/assets/${encodeURIComponent(row.ticker)}`}
                    className="inline-flex items-center font-mono text-xs font-semibold text-ink hover:text-rise focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise max-sm:min-h-11 max-sm:min-w-11"
                  >
                    {row.ticker}
                  </Link>
                  <span className="font-mono text-xs tnum text-muted">
                    {row.close !== null && row.close !== undefined ? (
                      money(row.close)
                    ) : (
                      <MissingValue reason={t("market.missing.close")} />
                    )}
                  </span>
                </div>
                <DirectionValue
                  direction={dir}
                  value={formatSignedPct(row.change_pct, dir, n)}
                  missingLabel={t("market.missing.change")}
                  className="text-xs"
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return (
    <div data-testid="widget-market_overview" className="workspace-dashboard-widget min-w-0">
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
          <Loading label={t("dashboard.widget.market_overview.loading")} />
        ) : query.isError ? (
          <div role="alert">
            <ErrorNote message={query.error.message} onRetry={() => query.refetch()} />
          </div>
        ) : isEmpty || !data ? (
          <Empty message={t("market.emptyTitle")} hint={t("market.emptyHint")} />
        ) : (
          <div className="space-y-4">
            <ViewMeta
              sessionDate={data.session_date}
              completeness={data.completeness}
              coverage={data.breadth.coverage}
            />

            {data.completeness.status === "incomplete_session" && (
              <div
                role="alert"
                className="rounded-md border border-watch/40 bg-watch/5 px-3 py-2 text-xs text-watch"
              >
                <p className="font-medium">{t("market.completeness.incomplete_session")}</p>
                <p className="mt-0.5 text-muted">
                  {t("market.completeness.detail.incomplete", {
                    rows: n(data.completeness.row_count, 0),
                    threshold: formatMetricNumber(data.completeness.threshold_row_count, n),
                    pct: formatMetricNumber(data.completeness.threshold_pct, n),
                    median: formatMetricNumber(data.completeness.prior_median_row_count, n),
                    window: n(data.completeness.prior_window, 0),
                  })}
                </p>
              </div>
            )}

            {data.completeness.status === "insufficient_prior_sessions" && (
              <div
                role="status"
                className="rounded-md border border-watch/40 bg-watch/5 px-3 py-2 text-xs text-watch"
              >
                <p className="font-medium">{t("market.completeness.insufficient_prior_sessions")}</p>
                <p className="mt-0.5 text-muted">
                  {t("market.completeness.detail.unknown", {
                    available: n(data.completeness.prior_sessions_available, 0),
                    window: n(data.completeness.prior_window, 0),
                  })}
                </p>
              </div>
            )}

            {data.breadth.advancers === null ||
            data.breadth.decliners === null ||
            data.breadth.unchanged === null ? (
              <p className="text-sm text-muted">{t("market.missing.noEligibleRows")}</p>
            ) : (
              <div className="space-y-2">
              <dl className="workspace-pilot-breadth grid gap-2">
                  <div className="rounded-md border border-line bg-surface px-3 py-2">
                    <dt className="text-xs font-medium text-rise">
                      {t("market.breadth.advancers")} (+)
                    </dt>
                    <dd className="mt-0.5 font-mono text-lg font-semibold tnum text-ink">
                      {n(data.breadth.advancers, 0)}
                    </dd>
                  </div>
                  <div className="rounded-md border border-line bg-surface px-3 py-2">
                    <dt className="text-xs font-medium text-fall">
                      {t("market.breadth.decliners")} (-)
                    </dt>
                    <dd className="mt-0.5 font-mono text-lg font-semibold tnum text-ink">
                      {n(data.breadth.decliners, 0)}
                    </dd>
                  </div>
                  <div className="rounded-md border border-line bg-surface px-3 py-2">
                    <dt className="text-xs font-medium text-muted">
                      {t("market.breadth.unchanged")} (=)
                    </dt>
                    <dd className="mt-0.5 font-mono text-lg font-semibold tnum text-ink">
                      {n(data.breadth.unchanged, 0)}
                    </dd>
                  </div>
                </dl>
                {data.breadth.advancers + data.breadth.decliners + data.breadth.unchanged > 0 && (
                  <div
                    role="img"
                    aria-label={`${t("market.breadth.barLabel")}: ${t("market.sectors.breadthSummary", {
                      adv: n(data.breadth.advancers, 0),
                      dec: n(data.breadth.decliners, 0),
                      unc: n(data.breadth.unchanged, 0),
                    })}`}
                    className="flex h-2.5 w-full overflow-hidden rounded border border-line bg-surface"
                  >
                    {data.breadth.advancers > 0 && (
                      <div className="h-full bg-rise" style={{ flexGrow: data.breadth.advancers }} />
                    )}
                    {data.breadth.unchanged > 0 && (
                      <div className="h-full bg-faint" style={{ flexGrow: data.breadth.unchanged }} />
                    )}
                    {data.breadth.decliners > 0 && (
                      <div className="h-full bg-fall" style={{ flexGrow: data.breadth.decliners }} />
                    )}
                  </div>
                )}
              </div>
            )}

          <div className="workspace-pilot-movers grid gap-4">
              {renderMoverList(
                t("dashboard.widget.market_overview.gainers"),
                data.top_movers.gainers ?? [],
              )}
              {renderMoverList(
                t("dashboard.widget.market_overview.losers"),
                data.top_movers.losers ?? [],
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-medium text-muted">
                {t("dashboard.widget.market_overview.sectors")}
              </h3>
              {(data.sector_performance.sectors ?? []).length === 0 ? (
                <p className="text-xs text-faint">{t("market.sectors.empty")}</p>
              ) : (
                <ul className="divide-y divide-line rounded-md border border-line bg-surface">
                  {(data.sector_performance.sectors ?? []).slice(0, MAX_SECTORS).map((sector) => {
                    const dir = decimalSign(sector.equal_weight_change_pct);
                    return (
                      <li
                        key={sector.sector}
                        className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-ink">{sector.sector}</span>
                          <span className="ml-2 tnum text-faint">
                            ({t("market.sectors.col.issuers")}: {n(sector.issuers_covered, 0)})
                          </span>
                        </div>
                        <DirectionValue
                          direction={dir}
                          value={formatSignedPct(sector.equal_weight_change_pct, dir, n)}
                          missingLabel={t("market.missing.unavailable")}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="border-t border-line pt-2.5">
              <Freshness
                label="freshness.priceData"
                data={{
                  data_source:
                    data.source === "daily_trading_summaries"
                      ? "idx_trading_summary"
                      : data.source,
                  latest_data_at: data.session_date,
                  is_delayed: null,
                }}
              />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
