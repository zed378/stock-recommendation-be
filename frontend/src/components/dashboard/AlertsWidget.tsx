import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { Freshness } from "@/components/Freshness";
import { Card, Empty, ErrorNote, Loading, tickerLinkHitArea } from "@/components/primitives";
import { useI18n } from "@/i18n/context";
import { alertKindKey, WIDGET_META } from "./types";

const MAX_ALERTS = 6;

export function AlertsWidget() {
  const { t, dateTime } = useI18n();
  const meta = WIDGET_META.alerts;

  const query = useQuery({
    queryKey: ["alerts", "dashboard"],
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/alerts", {
        params: { query: { limit: MAX_ALERTS } },
        signal,
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data ?? [];
    },
    refetchInterval: 30_000,
  });

  const alerts = query.data ?? [];

  return (
    <div data-testid="widget-alerts" className="workspace-dashboard-widget min-w-0">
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
          <Loading label={t("dashboard.widget.alerts.loading")} />
        ) : query.isError ? (
          <div role="alert">
            <ErrorNote message={query.error.message} onRetry={() => query.refetch()} />
          </div>
        ) : alerts.length === 0 ? (
          <Empty message={t("alerts.empty")} hint={t("alerts.emptyHint")} />
        ) : (
          <ul className="divide-y divide-line">
            {alerts.map((alert) => {
              const hasPriceRef =
                alert.observed_price != null ||
                alert.reference_price != null ||
                Boolean(alert.context?.to);
              return (
                <li key={alert.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link
                      to={`/assets/${encodeURIComponent(alert.ticker)}`}
                      className={`font-mono text-sm font-semibold text-ink hover:text-rise focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise ${tickerLinkHitArea}`}
                    >
                      {alert.ticker}
                    </Link>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-xs ${
                        alert.direction === "up"
                          ? "border-rise/30 text-rise"
                          : alert.direction === "down"
                            ? "border-fall/30 text-fall"
                            : "border-line text-muted"
                      }`}
                    >
                      {t(alertKindKey(alert.kind, alert.direction))}
                    </span>
                    <span className="text-xs text-muted">
                      {alert.acknowledged_at
                        ? t("alerts.acknowledged")
                        : t("dashboard.widget.alerts.unacknowledged")}
                    </span>
                    <span className="ml-auto text-xs text-faint">
                      {dateTime(alert.triggered_at)}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-ink">{alert.message}</p>
                  {hasPriceRef && <Freshness data={alert} label="freshness.observedPriceData" />}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
