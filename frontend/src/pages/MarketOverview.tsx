import { useId } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n } from "@/i18n/context";
import {
  Button,
  Card,
  Caveat,
  Empty,
  ErrorNote,
  Loading,
  inlineControlClass,
} from "@/components/primitives";
import { BreadthCard } from "@/components/market/BreadthCard";
import { TotalsCard } from "@/components/market/TotalsCard";
import { TopMoversCard } from "@/components/market/TopMoversCard";
import { SectorPerformanceCard } from "@/components/market/SectorPerformanceCard";
import { formatMetricNumber } from "@/components/market/format";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MOVERS_LIMITS = [5, 10, 20, 50] as const;
const DEFAULT_LIMIT = 10;

function parseDateParam(raw: string | null): string {
  if (!raw) return "";
  return DATE_RE.test(raw) ? raw : "";
}

function parseLimitParam(raw: string | null): number {
  if (!raw) return DEFAULT_LIMIT;
  const parsed = Number(raw);
  return MOVERS_LIMITS.includes(parsed as (typeof MOVERS_LIMITS)[number])
    ? parsed
    : DEFAULT_LIMIT;
}

export function MarketOverview() {
  const { t, n, date } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const dateInputId = useId();
  const limitSelectId = useId();

  const selectedDate = parseDateParam(searchParams.get("session_date"));
  const moversLimit = parseLimitParam(searchParams.get("limit"));

  const updateParams = (nextDate: string, nextLimit: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextDate) next.set("session_date", nextDate);
    else next.delete("session_date");
    if (nextLimit !== DEFAULT_LIMIT) next.set("limit", String(nextLimit));
    else next.delete("limit");
    setSearchParams(next, { replace: true });
  };

  const query = useQuery({
    queryKey: ["market-overview", selectedDate || "latest", moversLimit],
    queryFn: async () => {
      const { data, error } = await api.GET("/market-overview", {
        params: {
          query: {
            session_date: selectedDate || undefined,
            movers_limit: moversLimit,
          },
        },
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-ink">{t("market.title")}</h1>
          <p className="mt-1 text-xs text-muted">{t("market.subtitle")}</p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor={dateInputId} className="text-xs font-medium text-muted">
              {t("market.sessionDateLabel")}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id={dateInputId}
                type="date"
                value={selectedDate}
                onChange={(event) => updateParams(event.target.value, moversLimit)}
                className={`${inlineControlClass} scheme-dark focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-rise`}
              />
              {selectedDate && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => updateParams("", moversLimit)}
                >
                  {t("market.latestSession")}
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={limitSelectId} className="text-xs font-medium text-muted">
              {t("market.limitLabel")}
            </label>
            <select
              id={limitSelectId}
              value={moversLimit}
              onChange={(event) => updateParams(selectedDate, Number(event.target.value))}
              className={inlineControlClass}
            >
              {MOVERS_LIMITS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            busy={query.isFetching && !query.isLoading}
            onClick={() => query.refetch()}
          >
            {t("market.refresh")}
          </Button>
        </div>
      </div>

      {query.isFetching && !query.isLoading && (
        <p role="status" className="text-xs text-muted">
          {t("market.refreshing")}
        </p>
      )}

      {query.isLoading ? (
        <Loading label={t("market.loading")} />
      ) : query.isError ? (
        <div className="space-y-3">
          <ErrorNote
            message={(query.error as Error).message}
            onRetry={() => query.refetch()}
          />
          {selectedDate && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => updateParams("", moversLimit)}
            >
              {t("market.latestSession")}
            </Button>
          )}
        </div>
      ) : isEmpty || !data ? (
        <Card>
          <Empty
            message={
              selectedDate
                ? t("market.emptyDateTitle", { date: date(selectedDate) })
                : t("market.emptyTitle")
            }
            hint={selectedDate ? t("market.emptyDateHint") : t("market.emptyHint")}
            action={
              selectedDate ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => updateParams("", moversLimit)}
                >
                  {t("market.latestSession")}
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          {data.completeness.status === "incomplete_session" && (
            <div
              role="alert"
              className="rounded-lg border border-watch/40 bg-watch/5 px-4 py-3"
            >
              <p className="text-sm font-medium text-watch">
                {t("market.completeness.incomplete_session")}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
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
              className="rounded-lg border border-watch/40 bg-watch/5 px-4 py-3"
            >
              <p className="text-sm font-medium text-watch">
                {t("market.completeness.insufficient_prior_sessions")}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {t("market.completeness.detail.unknown", {
                  available: n(data.completeness.prior_sessions_available, 0),
                  window: n(data.completeness.prior_window, 0),
                })}
              </p>
            </div>
          )}

          <Caveat>{data.caveat}</Caveat>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <BreadthCard
              sessionDate={data.session_date}
              completeness={data.completeness}
              breadth={data.breadth}
              className="lg:col-span-7"
            />
            <TotalsCard
              sessionDate={data.session_date}
              completeness={data.completeness}
              totals={data.totals}
              className="lg:col-span-5"
            />
          </div>

          <TopMoversCard
            sessionDate={data.session_date}
            completeness={data.completeness}
            movers={data.top_movers}
          />

          <SectorPerformanceCard
            sessionDate={data.session_date}
            completeness={data.completeness}
            sectorPerformance={data.sector_performance}
          />

          <div className="space-y-1 border-t border-line pt-3 text-xs text-faint">
            <p>{t("market.provenance.source")}</p>
            <p>{t("market.provenance.sectorSource")}</p>
            <p>{t("market.provenance.unadjusted")}</p>
          </div>
        </>
      )}
    </div>
  );
}
