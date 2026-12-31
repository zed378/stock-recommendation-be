import { useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CandlestickSeries,
  createChart,
  LineStyle,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { api, errorMessage } from "@/api/client";
import { useI18n, type MessageKey } from "@/i18n/context";
import { Freshness, type PriceMetadata } from "@/components/Freshness";
import { syncChartMotion } from "@/components/chartMotion";
import { isMarketValue } from "@/components/market/values";
import { Caveat, Empty, ErrorNote, Loading } from "@/components/primitives";
import { ChartFrame } from "@/components/workspace/ChartFrame";
import { readToken, type TokenName } from "@/components/tokens";

interface Bar {
  t: string;
  data_source?: string | null;
  o: string;
  h: string;
  l: string;
  c: string;
  v: string;
}

interface Level {
  key: string;
  price: string;
  basis: string;
}

interface Mark {
  text: string;
  side: "supporting" | "conflicting";
}

interface EvidencePayload {
  ticker?: string;
  timeframe?: string;
  generated_at?: string | null;
  recommendation_provenance?: PriceMetadata;
  bars: Bar[];
  levels: Level[];
  marks: Mark[];
  caveat: string;
}

const LEVEL_TOKEN: Record<string, { cssVar: TokenName; lineStyle: LineStyle; swatch: string }> = {
  support_level: {
    cssVar: "--color-rise",
    lineStyle: LineStyle.Dashed,
    swatch: "border-t-2 border-dashed border-rise",
  },
  resistance_level: {
    cssVar: "--color-fall",
    lineStyle: LineStyle.Dashed,
    swatch: "border-t-2 border-dashed border-fall",
  },
  target_price: {
    cssVar: "--color-hold",
    lineStyle: LineStyle.Dotted,
    swatch: "border-t-2 border-dotted border-hold",
  },
  suggested_stop: {
    cssVar: "--color-watch",
    lineStyle: LineStyle.LargeDashed,
    swatch: "border-t-2 border-dashed border-watch",
  },
};

/**
 * Price series with the levels named by the latest stored recommendation.
 * Every mark is horizontal so a level cannot read as a sloped price projection.
 */
export function EvidenceChart({ ticker }: { ticker: string }) {
  const { t, money, dateTime, locale } = useI18n();
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);

  const query = useQuery({
    queryKey: ["evidence", ticker],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/assets/{ticker}/evidence", {
        params: { path: { ticker }, query: { bars: 180 } },
      });
      // No stored recommendation is an ordinary empty state, not a request failure.
      if (response.status === 404) return null;
      if (error) throw new Error(errorMessage(error, t("evidence.error")));
      return (data ?? null) as unknown as EvidencePayload | null;
    },
    retry: false,
  });

  const rawBars = query.data?.bars;
  const bars = useMemo(() => rawBars?.filter((bar) =>
    Number.isFinite(Date.parse(bar.t)) && [bar.o, bar.h, bar.l, bar.c].every(isMarketValue),
  ), [rawBars]);
  const levels = query.data?.levels;

  useEffect(() => {
    if (!container.current || !bars?.length) return;

    const riseColor = readToken("--color-rise");
    const fallColor = readToken("--color-fall");
    const mutedColor = readToken("--color-muted");
    const lineColor = readToken("--color-line");
    const monoFont = readToken("--font-mono");

    const instance = createChart(container.current, {
      height: 320,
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
      rightPriceScale: { borderColor: lineColor, entireTextOnly: true },
      timeScale: { borderColor: lineColor, fixLeftEdge: true, fixRightEdge: true },
      localization: { locale: locale === "id" ? "id-ID" : "en-US" },
    });
    chart.current = instance;
    const stopMotionSync = syncChartMotion(instance);

    const series = instance.addSeries(CandlestickSeries, {
      priceLineColor: mutedColor,
      upColor: riseColor,
      downColor: fallColor,
      borderVisible: false,
      wickUpColor: riseColor,
      wickDownColor: fallColor,
    });

    series.setData(
      bars.map((bar) => ({
        time: (Date.parse(bar.t) / 1000) as UTCTimestamp,
        open: Number(bar.o),
        high: Number(bar.h),
        low: Number(bar.l),
        close: Number(bar.c),
      })),
    );

    for (const level of levels ?? []) {
      if (!isMarketValue(level.price)) continue;
      const meta = LEVEL_TOKEN[level.key];
      const levelKey = `evidence.level.${level.key}` as MessageKey;
      const translatedTitle = t(levelKey);
      series.createPriceLine({
        price: Number(level.price),
        color: meta ? readToken(meta.cssVar) : mutedColor,
        lineWidth: 1,
        lineStyle: meta?.lineStyle ?? LineStyle.Dashed,
        axisLabelVisible: true,
        axisLabelTextColor: readToken("--color-surface"),
        title: translatedTitle === levelKey ? level.key.replace(/_/g, " ") : translatedTitle,
      });
    }

    instance.timeScale().fitContent();

    const applyWidth = () => {
      if (container.current) {
        instance.applyOptions({ width: container.current.clientWidth });
      }
    };
    applyWidth();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(([entry]) => {
        instance.applyOptions({ width: entry.contentRect.width });
      });
      observer.observe(container.current);
    } else {
      window.addEventListener("resize", applyWidth);
    }

    return () => {
      if (observer) {
        observer.disconnect();
      } else {
        window.removeEventListener("resize", applyWidth);
      }
      stopMotionSync?.();
      instance.remove();
      chart.current = null;
    };
  }, [bars, levels, locale, t]);

  if (query.isLoading) {
    return (
      <ChartFrame title={t("evidence.title")}>
        <Loading />
      </ChartFrame>
    );
  }
  if (query.isError) {
    return (
      <ChartFrame title={t("evidence.title")}>
        <ErrorNote message={(query.error as Error).message} onRetry={() => query.refetch()} />
      </ChartFrame>
    );
  }
  if (!query.data) {
    return (
      <ChartFrame title={t("evidence.title")}>
        <Empty message={t("evidence.none")} hint={t("evidence.noneHint")} />
      </ChartFrame>
    );
  }
  if (!bars?.length) {
    return (
      <ChartFrame title={t("evidence.title")}>
        {rawBars?.length ? (
          <Empty message={t("freshness.chartGaps")} />
        ) : (
          <Empty message={t("evidence.noBars")} hint={t("evidence.noBarsHint")} />
        )}
      </ChartFrame>
    );
  }

  const marks = query.data.marks ?? [];
  const latest = bars[bars.length - 1];
  const supportingMarks = marks.filter((mark) => mark.side === "supporting");
  const conflictingMarks = marks.filter((mark) => mark.side === "conflicting");

  return (
    <ChartFrame
      title={t("evidence.title")}
      description={t("evidence.intro")}
      meta={
        <p className="text-xs text-muted">
          <span>{t("evidence.generatedAt")}:</span>{" "}
          <span className="font-mono tnum text-muted">
            {query.data.generated_at ? dateTime(query.data.generated_at) : t("rec.timeUnknown")}
          </span>
        </p>
      }
      legend={<Freshness label="freshness.chart" data={{ data_source: latest.data_source, latest_data_at: latest.t }} />}
    >

      {bars.length !== rawBars?.length && <p className="text-xs text-muted">{t("freshness.chartGaps")}</p>}
      <span role="img" aria-label={t("evidence.altText")} className="sr-only" />
      <div ref={container} className="research-chart w-full" />

      <Freshness label="rec.title" data={query.data.recommendation_provenance} />
      <ul className="mt-3 space-y-1.5">
        {(levels ?? []).map((level) => {
          const meta = LEVEL_TOKEN[level.key];
          const levelKey = `evidence.level.${level.key}` as MessageKey;
          const label = t(levelKey);
          return (
            <li key={level.key} className="flex flex-wrap items-baseline gap-2 text-xs">
              <span
                className={`inline-block w-4 shrink-0 align-middle ${meta?.swatch ?? "border-t-2 border-dashed border-muted"}`}
                aria-hidden="true"
              />
              <span className="text-ink">
                {label === levelKey ? level.key.replace(/_/g, " ") : label}
              </span>
              <span className="font-mono tnum text-muted">
                {isMarketValue(level.price) ? money(level.price) : t("freshness.noLevel")}
              </span>
              <span className="text-faint">{level.basis}</span>
            </li>
          );
        })}
      </ul>

      {marks.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="min-w-0 rounded-md border border-line bg-surface p-3">
            <p className="mb-1.5 text-xs font-medium text-rise">{t("evidence.supporting")}</p>
            {supportingMarks.length > 0 ? (
              <ul className="space-y-1.5">
                {supportingMarks.map((mark, index) => (
                  <li key={`${mark.text}-${index}`} className="flex gap-2 text-sm leading-relaxed text-ink/90">
                    <span aria-hidden="true" className="shrink-0 font-mono text-rise">
                      +
                    </span>
                    <span className="min-w-0">{mark.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t("rec.noSupporting")}</p>
            )}
          </div>

          <div className="min-w-0 rounded-md border border-line bg-surface p-3">
            <p className="mb-1.5 text-xs font-medium text-fall">{t("evidence.conflicting")}</p>
            {conflictingMarks.length > 0 ? (
              <ul className="space-y-1.5">
                {conflictingMarks.map((mark, index) => (
                  <li key={`${mark.text}-${index}`} className="flex gap-2 text-sm leading-relaxed text-ink/90">
                    <span aria-hidden="true" className="shrink-0 font-mono text-fall">
                      -
                    </span>
                    <span className="min-w-0">{mark.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t("rec.noConflicting")}</p>
            )}
          </div>
        </div>
      )}

      {query.data.caveat && <Caveat>{query.data.caveat}</Caveat>}
    </ChartFrame>
  );
}
