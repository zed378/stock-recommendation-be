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
import { syncChartMotion } from "@/components/chartMotion";
import { isMarketValue } from "@/components/market/values";
import { readToken, withAlpha } from "@/components/tokens";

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

    const riseColor = readToken("--color-rise");
    const fallColor = readToken("--color-fall");
    const mutedColor = readToken("--color-muted");
    const lineColor = readToken("--color-line");
    const monoFont = readToken("--font-mono");
    const riseVolumeColor = withAlpha(riseColor, 0x33 / 255);
    const fallVolumeColor = withAlpha(fallColor, 0x33 / 255);

    const instance = createChart(container.current, {
      height,
      layout: {
        background: { color: "transparent" },
        textColor: mutedColor,
        fontFamily: monoFont,
        fontSize: 11,
      },
      grid: {
        vertLines: { color: lineColor },
        horzLines: { color: lineColor },
      },
      rightPriceScale: { borderColor: lineColor, entireTextOnly: true, scaleMargins: { top: 0.08, bottom: 0.26 } },
      timeScale: { borderColor: lineColor, timeVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: { mode: 1 },
      localization: { locale: locale === "id" ? "id-ID" : "en-US" },
    });
    chart.current = instance;
    const stopMotionSync = syncChartMotion(instance);

    const priceSeries = instance.addSeries(CandlestickSeries, {
      priceLineColor: mutedColor,
      upColor: riseColor,
      downColor: fallColor,
      borderUpColor: riseColor,
      borderDownColor: fallColor,
      wickUpColor: riseColor,
      wickDownColor: fallColor,
    });

    const volumeSeries = instance.addSeries(HistogramSeries, {
      priceLineColor: mutedColor,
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
        color: bar.close >= bar.open ? riseVolumeColor : fallVolumeColor,
      }]),
    );
    instance.timeScale().fitContent();

    const observer = new ResizeObserver(([entry]) => {
      instance.applyOptions({ width: entry.contentRect.width });
    });
    observer.observe(container.current);

    return () => {
      observer.disconnect();
      stopMotionSync?.();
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
      {latest && <div ref={container} role="group" aria-label={t("asset.priceChart")} className="research-chart w-full" />}
    </>
  );
}
