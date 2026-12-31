import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { Freshness } from "@/components/Freshness";
import { DirectionValue, MissingValue } from "@/components/market/DirectionValue";
import { formatSignedPct, type Direction } from "@/components/market/format";
import { isMarketValue } from "@/components/market/values";
import { Card, Caveat, Empty, ErrorNote, Loading, tickerLinkHitArea } from "@/components/primitives";
import { useI18n } from "@/i18n/context";
import { WIDGET_META } from "./types";

const MAX_ROWS = 10;

export function WatchlistWidget() {
  const { t, n, money } = useI18n();
  const meta = WIDGET_META.watchlist;

  const query = useQuery({
    queryKey: ["monitoring-quotes"],
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/monitoring/quotes", { signal });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data ?? [];
    },
    refetchInterval: 30_000,
  });

  const rows = query.data ?? [];
  const visible = rows.slice(0, MAX_ROWS);

  return (
    <div data-testid="widget-watchlist" className="workspace-dashboard-widget min-w-0">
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
          <Loading label={t("dashboard.widget.watchlist.loading")} />
        ) : query.isError ? (
          <div role="alert">
            <ErrorNote message={query.error.message} onRetry={() => query.refetch()} />
          </div>
        ) : rows.length === 0 ? (
          <Empty
            message={t("monitoring.empty")}
            hint={t("monitoring.emptyHint")}
            action={
              <Link
                to={meta.to}
                className="inline-flex items-center rounded-md border border-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-hover max-sm:min-h-11"
              >
                {t(meta.openLabel)}
              </Link>
            }
          />
        ) : (
          <>
            <ul className="divide-y divide-line">
              {visible.map((quote) => {
                const hasPrice = isMarketValue(quote.price);
                const prev = isMarketValue(quote.previous_close) ? Number(quote.previous_close) : null;
                const observed = Boolean(quote.observed_at || quote.quoted_at || hasPrice);
                const rawDiff =
                  hasPrice && prev !== null && prev > 0 ? Number(quote.price) - prev : null;
                const direction: Direction | null =
                  rawDiff === null ? null : rawDiff > 0 ? 1 : rawDiff < 0 ? -1 : 0;
                const changePct =
                  rawDiff !== null && prev !== null ? ((rawDiff / prev) * 100).toFixed(4) : null;

                return (
                  <li key={quote.ticker} className="space-y-1 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <Link
                        to={`/assets/${encodeURIComponent(quote.ticker)}`}
                        className={`font-mono text-sm font-semibold text-ink hover:text-rise focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise ${tickerLinkHitArea}`}
                      >
                        {quote.ticker}
                      </Link>
                      <div className="flex flex-wrap items-baseline justify-end gap-x-3 gap-y-1">
                        {hasPrice ? (
                          <span className="font-mono text-sm tnum text-ink">
                            {money(quote.price)}
                          </span>
                        ) : (
                          <MissingValue reason={t("monitoring.noQuote")} />
                        )}
                        <DirectionValue
                          direction={direction}
                          value={formatSignedPct(changePct, direction, n)}
                          missingLabel={t("monitoring.noComparison")}
                          className="text-xs"
                        />
                      </div>
                    </div>
                    <Freshness
                      data={{
                        data_source: quote.source,
                        latest_data_at: quote.quoted_at,
                        is_delayed: observed ? quote.is_delayed : null,
                      }}
                    />
                  </li>
                );
              })}
            </ul>
            {rows.length > MAX_ROWS && (
              <p className="mt-3 text-xs text-muted">
                {t("dashboard.widget.watchlist.more", {
                  shown: visible.length,
                  total: rows.length,
                })}
              </p>
            )}
            <Caveat>{t("monitoring.delayedNote")}</Caveat>
          </>
        )}
      </Card>
    </div>
  );
}
