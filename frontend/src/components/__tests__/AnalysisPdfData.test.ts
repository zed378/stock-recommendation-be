// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadPdfMarketData } from "@/export/analysisPdfData";
import { marketNumber, preparePdfBars, recordedSignals, type PdfCandle } from "@/export/analysisPdfVisuals";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/api/client", () => ({ api: { GET: get } }));

const bar: PdfCandle = { timestamp: "2026-12-29T09:00:00Z", open: "90", high: "96", low: "89", close: "95", volume: "1000", data_source: "synthetic" };
beforeEach(() => { get.mockReset(); });

describe("PDF stored market data", () => {
  it("requests only stored candles using the saved analysis timeframe", async () => {
    get.mockResolvedValue({ data: [bar], response: { status: 200 } });
    const data = await loadPdfMarketData("DEMO", "1w", "2026-12-30T00:00:00Z");
    expect(data).toEqual({ status: "ready", timeframe: "1w", bars: [bar], asOf: "2026-12-30T00:00:00Z" });
    expect(get).toHaveBeenCalledWith("/assets/{ticker}/candles", expect.objectContaining({
      params: { path: { ticker: "DEMO" }, query: { timeframe: "1w", limit: 180 } },
    }));
  });

  it.each([
    { data: undefined, error: { detail: "Unavailable" }, response: { status: 503 } },
    { data: [], response: { status: 200 } },
    { data: { bars: [bar] }, response: { status: 200 } },
  ])("keeps export available when the chart request has no usable series", async response => {
    get.mockResolvedValue(response);
    expect((await loadPdfMarketData("DEMO", "1d")).status).toBe("unavailable");
  });

  it("handles thrown requests and invalid timeframes without inventing data", async () => {
    get.mockRejectedValue(new Error("offline"));
    expect((await loadPdfMarketData("DEMO", "1d")).status).toBe("unavailable");
    get.mockClear();
    expect((await loadPdfMarketData("DEMO", "invalid")).status).toBe("unavailable");
    expect(get).not.toHaveBeenCalled();
  });
});

describe("PDF market observations and recorded signals", () => {
  it("keeps invalid price slots empty, excludes ambiguous duplicates and retains genuine zero volume", () => {
    const data = preparePdfBars({ status: "ready", timeframe: "1d", bars: [
      bar, { ...bar, timestamp: "2026-12-30T09:00:00Z", high: "80" },
      { ...bar, timestamp: "2026-12-31T09:00:00Z", volume: "0" },
      { ...bar, timestamp: "2027-01-01T09:00:00Z" }, { ...bar, timestamp: "2027-01-01T09:00:00Z" },
      { ...bar, timestamp: "broken" },
    ] }, "1d");
    expect(data.bars.map(item => item.slot)).toEqual([0, 2]);
    expect(data.bars[1].volume).toBe(0);
    expect(data.excluded).toBe(4);
    expect(data.slots).toBe(4);
  });

  it("keeps missing volume unavailable and never mixes future observations or timeframes", () => {
    const input = { status: "ready" as const, timeframe: "1d", asOf: "2026-12-30T00:00:00Z", bars: [
      { ...bar, volume: null }, { ...bar, timestamp: "2026-12-31T09:00:00Z" },
    ] };
    expect(preparePdfBars(input, "1w").bars).toEqual([]);
    const prepared = preparePdfBars(input, "1d");
    expect(prepared.bars).toHaveLength(1);
    expect(prepared.bars[0].volume).toBeNull();
    expect(prepared.missingVolume).toBe(1);
    expect(preparePdfBars({ ...input, asOf: "bad" }, "1d").bars).toEqual([]);
  });

  it.each([null, undefined, "", " ", false, "0x10", "Infinity", "NaN"])("rejects absent or malformed numeric values (%s)", value => {
    expect(marketNumber(value)).toBeNull();
  });

  it("uses only exact recorded categorical directions instead of manufacturing confidence", () => {
    expect(recordedSignals({ confidence_basis: { signals: [
      { agent: "technical", direction: 1, sufficiency: "sufficient" },
      { agent: "missing", direction: null }, { agent: "invalid", direction: 0.7 },
      { agent: "string", direction: "1" }, null,
    ] } }).map(signal => signal.direction)).toEqual([1, null, null, null]);
  });
});
