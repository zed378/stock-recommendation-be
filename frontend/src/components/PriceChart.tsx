import { useEffect, useMemo, useRef } from "react";
import {
  CandlestickSeries,
  createChart,
  HistogramSeries,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { components } from "@/api/schema";
import { useI18n } from "@/i18n/context";
import { Freshness } from "@/components/Freshness";
import { isMarketValue } from "@/components/market/values";

type Candle = components["schemas"]["CandleResponse"];

/**
 * Candlesticks with a volume histogram beneath.
 *
 * `lightweight-charts` rather than a general charting library: it is built for
 * this exact shape, handles the crosshair, time scale, and log axis without
 * configuration, and is a fraction of the size of the alternatives.
 *
 * The API sends decimals as strings so no precision is lost in JSON. They are
 * parsed here, at the boundary, rather than left as strings for the chart to
 * coerce silently - a string that fails to parse becomes NaN and draws a gap,
 * which is nearly invisible and completely wrong.
 */
export function PriceChart({ candles, height = 420 }: { candles: Candle[]; height?: number }) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const { locale, t } = useI18n();
  const bars = useMemo(() => candles.filter((bar) =>
    Number.isFinite(Date.parse(bar.timestamp)) && [bar.open, bar.high, bar.low, bar.close].every(isMarketValue),
  ), [candles]);
  const incomplete = bars.length !== candles.length || bars.some((bar) => !isMarketValue(bar.volume));
  const latest = bars.at(-1);

  useEffect(() => {
    if (!container.current) return;

    const instance = createChart(container.current, {
      height,
      layout: {
        background: { color: "transparent" },
        textColor: "#8b98a9",
        fontFamily: "IBM Plex Mono, ui-monospace, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#1e2733" },
        horzLines: { color: "#1e2733" },
      },
      rightPriceScale: { borderColor: "#1e2733", scaleMargins: { top: 0.08, bottom: 0.26 } },
      timeScale: { borderColor: "#1e2733", timeVisible: false },
      crosshair: { mode: 1 },
      localization: { locale: locale === "id" ? "id-ID" : "en-US" },
    });
    chart.current = instance;

    const priceSeries = instance.addSeries(CandlestickSeries, {
      upColor: "#26a69a",
      downColor: "#ef5350",
      borderUpColor: "#26a69a",
      borderDownColor: "#ef5350",
      wickUpColor: "#26a69a",
      wickDownColor: "#ef5350",
    });

    const volumeSeries = instance.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
    });
    instance
      .priceScale("volume")
      .applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });

    const parsed = bars
      .map((candle) => {
        const time = Math.floor(Date.parse(candle.timestamp) / 1000) as UTCTimestamp;
        const open = Number(candle.open);
        const high = Number(candle.high);
        const low = Number(candle.low);
        const close = Number(candle.close);
        const volume = isMarketValue(candle.volume) ? Number(candle.volume) : null;
        return { time, open, high, low, close, volume };
      })
      // The API returns ascending order, but the chart *requires* it and fails
      // loudly rather than sorting for us, so this is not a redundant sort.
      .sort((a, b) => a.time - b.time);

    priceSeries.setData(parsed);
    volumeSeries.setData(
      parsed.flatMap((bar) => bar.volume === null ? [] : [{
        time: bar.time,
        value: bar.volume,
        color: bar.close >= bar.open ? "#26a69a33" : "#ef535033",
      }]),
    );
    instance.timeScale().fitContent();

    const observer = new ResizeObserver(([entry]) => {
      instance.applyOptions({ width: entry.contentRect.width });
    });
    observer.observe(container.current);

    return () => {
      observer.disconnect();
      instance.remove();
      chart.current = null;
    };
  }, [bars, height, locale]);

  return (
    <>
      {incomplete && <p className="text-xs text-muted">{t("freshness.chartGaps")}</p>}
      {latest && latest !== candles.at(-1) && (
        <Freshness label="freshness.chart" data={{ ...latest, latest_data_at: latest.timestamp }} />
      )}
      {latest && <div ref={container} className="w-full" />}
    </>
  );
}
