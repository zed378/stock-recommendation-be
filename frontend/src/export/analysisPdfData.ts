import { api } from "@/api/client";
import type { components } from "@/api/schema";
import type { PdfMarketData } from "./analysisPdfVisuals";

type Timeframe = components["schemas"]["Timeframe"];
const TIMEFRAMES: readonly string[] = ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w", "1M"];

/** Export reads stored observations; it never starts analysis or a forecast. */
export async function loadPdfMarketData(ticker: string, timeframe: string, asOf?: string | null): Promise<PdfMarketData> {
  const unavailable: PdfMarketData = { status: "unavailable", timeframe, bars: [], asOf };
  if (!TIMEFRAMES.includes(timeframe)) return unavailable;
  try {
    const { data, error, response } = await api.GET("/assets/{ticker}/candles", {
      params: { path: { ticker }, query: { timeframe: timeframe as Timeframe, limit: 180 } },
      signal: AbortSignal.timeout(10_000),
    });
    if (error || response.status >= 400 || !Array.isArray(data) || !data.length) return unavailable;
    return { status: "ready", timeframe, bars: data, asOf };
  } catch {
    // A network outage must not prevent exporting the analysis already on screen.
    return unavailable;
  }
}
