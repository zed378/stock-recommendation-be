import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { Freshness, type PriceMetadata } from "@/components/Freshness";
import {
  amountChanged,
  fields,
  figure,
  hasUnpriced,
  observations,
  riskReason,
  text,
  type Fields,
} from "@/components/portfolio/figures";
import { Card, Empty, ErrorNote, Loading } from "@/components/primitives";
import { useI18n } from "@/i18n/context";
import { WIDGET_META } from "./types";

function oldestPricedHolding(holdings: unknown): { ticker: string; meta: PriceMetadata } | null {
  if (!Array.isArray(holdings)) return null;
  let best: { ticker: string; ms: number; meta: PriceMetadata } | null = null;
  let fallback: { ticker: string; meta: PriceMetadata } | null = null;

  for (const raw of holdings) {
    const row = fields(raw);
    const ticker = text(row.ticker);
    if (!ticker) continue;
    if (row.valued_at_cost === true || row.last_price == null) continue;
    const meta: PriceMetadata = {
      data_source: text(row.data_source),
      latest_data_at: text(row.latest_data_at),
      is_delayed: typeof row.is_delayed === "boolean" ? row.is_delayed : null,
    };
    if (!fallback) fallback = { ticker, meta };
    const ms = meta.latest_data_at ? Date.parse(meta.latest_data_at) : Number.NaN;
    if (Number.isFinite(ms) && (!best || ms < best.ms)) {
      best = { ticker, ms, meta };
    }
  }

  return best ? { ticker: best.ticker, meta: best.meta } : fallback;
}

export function PortfolioWidget() {
  const i18n = useI18n();
  const { t } = i18n;
  const meta = WIDGET_META.portfolio;

  const portfolio = useQuery({
    queryKey: ["portfolio"],
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/portfolio", { signal });
      if (error || !data) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
  });

  const holdings = portfolio.isSuccess ? portfolio.data.holdings : [];
  const snapshot = JSON.stringify(
    holdings.map((h) => [h.id, h.updated_at, h.quantity, h.average_price]),
  );
  const analysis = useQuery({
    queryKey: ["portfolio", "analysis", snapshot],
    enabled: holdings.length > 0,
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/portfolio/analysis", { signal });
      if (error || !data) throw new Error(errorMessage(error, t("portfolio.readError")));
      return data;
    },
  });

  const valuations = new Map(analysis.data?.holdings?.map((item) => [item.ticker, item]));
  const changed = Boolean(
    analysis.data &&
      (valuations.size !== holdings.length ||
        holdings.some((holding) => {
          const valuation = valuations.get(holding.ticker);
          return (
            !valuation ||
            amountChanged(holding.quantity, valuation.quantity) ||
            amountChanged(holding.average_price, valuation.average_price)
          );
        })),
  );

  const metrics: Fields = fields(analysis.data?.metrics);
  const risk: Fields = fields(analysis.data?.risk);
  const unpriced = hasUnpriced(metrics);
  const reading = new Map([
    ["highly concentrated", t("portfolio.high")],
    ["moderately concentrated", t("portfolio.moderate")],
    ["reasonably spread", t("portfolio.spread")],
    ["empty", t("portfolio.empty")],
  ]).get(text(metrics.concentration_reading) ?? "");
  const coverage = text(fields(risk.unavailable).coverage);
  const oldest = oldestPricedHolding(analysis.data?.holdings);

  return (
    <div data-testid="widget-portfolio" className="workspace-dashboard-widget min-w-0">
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
        {portfolio.isLoading ? (
          <Loading label={t("dashboard.widget.portfolio.loading")} />
        ) : portfolio.isError ? (
          <div role="alert">
            <ErrorNote message={portfolio.error.message} onRetry={() => portfolio.refetch()} />
          </div>
        ) : holdings.length === 0 ? (
          <Empty
            message={t("portfolio.empty")}
            hint={t("portfolio.emptyHint")}
            action={
              <Link
                to={meta.to}
                className="inline-flex items-center rounded-md border border-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-hover max-sm:min-h-11"
              >
                {t(meta.openLabel)}
              </Link>
            }
          />
        ) : changed ? (
          <div role="alert">
            <ErrorNote
              message={t("portfolio.holdingsChanged")}
              onRetry={() => {
                void portfolio.refetch();
                void analysis.refetch();
              }}
            />
          </div>
        ) : analysis.isLoading ? (
          <Loading label={t("dashboard.widget.portfolio.riskLoading")} />
        ) : analysis.isError ? (
          <div role="alert">
            <ErrorNote message={analysis.error.message} onRetry={() => analysis.refetch()} />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs leading-relaxed text-muted">
                {text(risk.basis) ?? t("portfolio.noBasis")}
              </p>
              {unpriced && <p className="text-xs text-watch">{t("portfolio.costNote")}</p>}
              {coverage && <p className="text-xs text-watch">{coverage}</p>}
            </div>

            <dl className="workspace-pilot-stats grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-md border border-line bg-surface p-3">
                <dt className="text-xs text-faint">{t("portfolio.totalValue")}</dt>
                <dd className="mt-1 font-mono text-sm tnum text-ink">
                  {figure(i18n, metrics.total_value, "money") ?? (
                    <span className="font-sans text-xs text-muted">{t("portfolio.noValue")}</span>
                  )}
                </dd>
                <dd className="mt-1 text-xs text-faint">
                  {t("portfolio.positionCount")}:{" "}
                  {figure(i18n, metrics.position_count, "count") ?? t("portfolio.noValue")}
                </dd>
              </div>

              <div className="rounded-md border border-line bg-surface p-3">
                <dt className="text-xs text-faint">{t("portfolio.positionHhi")}</dt>
                <dd className="mt-1 font-mono text-sm tnum text-ink">
                  {figure(i18n, metrics.concentration_hhi, "index") ?? (
                    <span className="font-sans text-xs text-muted">{t("portfolio.noValue")}</span>
                  )}
                </dd>
                {reading && <dd className="mt-1 text-xs text-muted">{reading}</dd>}
              </div>

              <div className="rounded-md border border-line bg-surface p-3">
                <dt className="text-xs text-faint">{t("portfolio.maxDrawdown")}</dt>
                <dd className="mt-1 font-mono text-sm tnum text-ink">
                  {figure(i18n, risk.max_drawdown, "percent") ?? (
                    <span className="font-sans text-xs leading-relaxed text-muted">
                      {riskReason(risk, "max_drawdown") ?? t("portfolio.noValue")}
                    </span>
                  )}
                </dd>
                <dd className="mt-1 text-xs text-faint">
                  {t("portfolio.currentDrawdown")}:{" "}
                  <span className="font-mono tnum">
                    {figure(i18n, risk.current_drawdown, "percent") ??
                      riskReason(risk, "current_drawdown") ??
                      t("portfolio.noValue")}
                  </span>
                </dd>
              </div>

              <div className="rounded-md border border-line bg-surface p-3">
                <dt className="text-xs text-faint">{t("portfolio.var95")}</dt>
                <dd className="mt-1 font-mono text-sm tnum text-ink">
                  {figure(i18n, risk.var_95, "percent") ?? (
                    <span className="font-sans text-xs leading-relaxed text-muted">
                      {riskReason(risk, "var_95") ?? t("portfolio.noValue")}
                    </span>
                  )}
                </dd>
                <dd className="mt-1 text-xs text-faint">{observations(i18n, risk)}</dd>
              </div>
            </dl>

            <div className="border-t border-line pt-2.5">
              {oldest ? (
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-xs font-medium text-ink">
                    {t("dashboard.widget.portfolio.oldestPrice", { ticker: oldest.ticker })}
                  </span>
                  <Freshness data={oldest.meta} />
                </div>
              ) : (
                <>
                  <p className="text-xs text-watch">{t("portfolio.unpriced")}</p>
                  <Freshness data={null} label="freshness.priceData" />
                </>
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
