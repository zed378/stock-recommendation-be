import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n, type MessageKey } from "@/i18n/context";
import { Freshness } from "@/components/Freshness";
import {
  Button,
  Card,
  Caveat,
  Empty,
  ErrorNote,
  inlineControlClass,
  Loading,
  Stat,
} from "@/components/primitives";
import type { components } from "@/api/schema";

type Timeframe = components["schemas"]["Timeframe"];
type KronosForecast = components["schemas"]["KronosForecastResponse"];

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function biasTone(bias: string): string {
  const normalized = bias.toLowerCase();
  if (normalized === "bullish") return "border-rise/40 bg-rise/10 text-rise";
  if (normalized === "bearish") return "border-fall/40 bg-fall/10 text-fall";
  return "border-line bg-surface text-muted";
}

export function KronosForecastPanel({
  ticker,
  timeframe,
}: {
  ticker: string;
  timeframe: Timeframe;
}) {
  const { t, n, money, date } = useI18n();
  const horizonId = useId();
  const [predLen, setPredLen] = useState<number>(5);
  const [forecast, setForecast] = useState<KronosForecast | null>(null);

  const runForecast = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/assets/{ticker}/forecast", {
        params: { path: { ticker } },
        body: {
          timeframe,
          exchange: "IDX",
          pred_len: predLen,
          temperature: 1.0,
          top_p: 0.9,
          sample_count: 1,
        },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data as KronosForecast;
    },
    onSuccess: (data) => {
      setForecast(data);
    },
  });

  const formatPrice = (value: number | null | undefined, exchange: string) => {
    if (!isFiniteNumber(value)) return t("asset.missingValue");
    return exchange.toUpperCase() === "IDX" ? money(value) : n(value, 2);
  };

  const biasText = (bias: string | null | undefined) => {
    if (!bias) return t("asset.missingValue");
    const key = `kronos.bias.${bias.toLowerCase()}` as MessageKey;
    const translated = t(key);
    return translated === key ? bias : translated;
  };

  return (
    <Card>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
          <div className="min-w-0 flex-1 basis-60 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-watch/40 bg-watch/10 px-2 py-0.5 text-xs font-medium text-watch">
                {t("kronos.badge")}
              </span>
              <h2 className="text-sm font-medium text-ink">{t("kronos.title")}</h2>
            </div>
            <p className="text-xs leading-relaxed text-faint">{t("kronos.subtitle")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={horizonId} className="text-xs text-muted">
              {t("kronos.horizonLabel")}
            </label>
            <select
              id={horizonId}
              className={`${inlineControlClass} text-xs`}
              value={predLen}
              disabled={runForecast.isPending}
              onChange={(e) => setPredLen(Number(e.target.value))}
            >
              <option value={5}>{t("kronos.horizonOption", { count: 5 })}</option>
              <option value={10}>{t("kronos.horizonOption", { count: 10 })}</option>
              <option value={20}>{t("kronos.horizonOption", { count: 20 })}</option>
            </select>
            <Button
              variant="ghost"
              busy={runForecast.isPending}
              onClick={() => runForecast.mutate()}
            >
              {runForecast.isPending ? t("kronos.running") : t("kronos.run")}
            </Button>
          </div>
        </div>

        {runForecast.isError && (
          <ErrorNote
            message={(runForecast.error as Error).message}
            onRetry={() => runForecast.mutate()}
          />
        )}

        {runForecast.isPending && <Loading label={t("kronos.running")} />}

        {!runForecast.isPending && !forecast && !runForecast.isError && (
          <Empty
            message={t("kronos.empty")}
            hint={t("kronos.emptyHint", { timeframe })}
          />
        )}

        {!runForecast.isPending && forecast && (
          <div className="space-y-4">
            <Freshness data={forecast} label="freshness.priceData" />

            {forecast.provider === "fixture" && (
              <Caveat>{t("kronos.fixtureWarning")}</Caveat>
            )}

            {forecast.timeframe !== timeframe && (
              <Caveat>
                {t("kronos.timeframeMismatch", {
                  resultTimeframe: forecast.timeframe,
                  activeTimeframe: timeframe,
                })}
              </Caveat>
            )}

            {/* Metadata displays only fields returned by KronosForecastResponse. */}
            <div className="rounded-md border border-line bg-surface p-3">
              <p className="mb-2 text-xs font-medium text-muted">
                {t("kronos.inputsTitle")}
              </p>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat
                  label={t("kronos.model")}
                  value={
                    <span className="break-all">
                      {forecast.model_id || t("asset.missingValue")}
                    </span>
                  }
                  mono={Boolean(forecast.model_id)}
                />
                <Stat
                  label={t("kronos.tokenizer")}
                  value={
                    <span className="break-all">
                      {forecast.tokenizer_id || t("asset.missingValue")}
                    </span>
                  }
                  mono={Boolean(forecast.tokenizer_id)}
                />
                <Stat
                  label={t("kronos.provider")}
                  value={forecast.provider || t("asset.missingValue")}
                  mono={false}
                />
                <Stat
                  label={t("kronos.issuer")}
                  value={`${forecast.ticker} / ${forecast.exchange}`}
                />
                <Stat
                  label={t("kronos.timeframe")}
                  value={forecast.timeframe || t("asset.missingValue")}
                />
                <Stat
                  label={t("kronos.lookback")}
                  value={
                    isFiniteNumber(forecast.lookback_bars)
                      ? t("kronos.barsCount", { count: forecast.lookback_bars })
                      : t("asset.missingValue")
                  }
                  mono={isFiniteNumber(forecast.lookback_bars)}
                />
                <Stat
                  label={t("kronos.horizon")}
                  value={
                    isFiniteNumber(forecast.pred_len)
                      ? t("kronos.barsCount", { count: forecast.pred_len })
                      : t("asset.missingValue")
                  }
                  mono={isFiniteNumber(forecast.pred_len)}
                />
              </dl>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 sm:gap-x-6">
              <Stat
                label={t("kronos.lastClose")}
                value={formatPrice(forecast.last_close, forecast.exchange)}
                mono={isFiniteNumber(forecast.last_close)}
              />
              <Stat
                label={t("kronos.projectedClose")}
                value={formatPrice(forecast.projected_close, forecast.exchange)}
                mono={isFiniteNumber(forecast.projected_close)}
              />
              <Stat
                label={t("kronos.projectedReturn")}
                value={
                  isFiniteNumber(forecast.projected_return_pct)
                    ? `${forecast.projected_return_pct >= 0 ? "+" : ""}${n(
                        forecast.projected_return_pct,
                        2,
                      )}%`
                    : t("asset.missingValue")
                }
                tone={
                  !isFiniteNumber(forecast.projected_return_pct)
                    ? "neutral"
                    : forecast.projected_return_pct > 0
                      ? "rise"
                      : forecast.projected_return_pct < 0
                        ? "fall"
                        : "neutral"
                }
                mono={isFiniteNumber(forecast.projected_return_pct)}
              />
              <div className="min-w-0">
                <dt className="text-xs text-faint">{t("kronos.directionBias")}</dt>
                <dd className="mt-0.5">
                  <span
                    className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${biasTone(
                      forecast.direction_bias ?? "",
                    )}`}
                  >
                    {biasText(forecast.direction_bias)}
                  </span>
                </dd>
              </div>
            </dl>

            <Caveat>
              {t("kronos.projectionNote", {
                count: isFiniteNumber(forecast.pred_len) ? forecast.pred_len : forecast.bars.length,
              })}
            </Caveat>

            {forecast.bars.length === 0 ? (
              <p className="rounded-md border border-line bg-surface px-3 py-4 text-center text-xs text-muted">
                {t("kronos.tableEmpty")}
              </p>
            ) : (
              <div
                role="region"
                aria-label={t("kronos.tableCaption")}
                tabIndex={0}
                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-rise"
              >
                <table className="w-full min-w-[30rem] text-left text-xs">
                  <caption className="sr-only">{t("kronos.tableCaption")}</caption>
                  <thead>
                    <tr className="border-b border-line text-faint">
                      <th scope="col" className="py-2 pr-3 font-medium">
                        {t("kronos.col.date")}
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">
                        {t("kronos.col.open")}
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">
                        {t("kronos.col.high")}
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">
                        {t("kronos.col.low")}
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">
                        {t("kronos.col.close")}
                      </th>
                      <th scope="col" className="py-2 text-right font-medium">
                        {t("kronos.col.volume")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {forecast.bars.map((bar, idx) => (
                      <tr key={`${bar.timestamp}-${idx}`} className="border-b border-line/60 text-ink">
                        <td className="py-2 pr-3 whitespace-nowrap text-faint">
                          {date(bar.timestamp)}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tnum">
                          {formatPrice(bar.open, forecast.exchange)}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tnum">
                          {formatPrice(bar.high, forecast.exchange)}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tnum">
                          {formatPrice(bar.low, forecast.exchange)}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tnum font-medium">
                          {formatPrice(bar.close, forecast.exchange)}
                        </td>
                        <td className="py-2 text-right font-mono tnum text-faint">
                          {isFiniteNumber(bar.volume) ? n(bar.volume, 0) : t("asset.missingValue")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
