import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "@/i18n";
import { Recommendation } from "@/components/Recommendation";
import { EvidenceChart } from "@/components/EvidenceChart";
import { PriceChart } from "@/components/PriceChart";
import { Strategy } from "@/components/Strategy";
import { TradingAgentsPanel } from "@/components/TradingAgentsPanel";
import { readToken } from "@/components/tokens";
import type { components } from "@/api/schema";

const mockGet = vi.fn();

vi.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
  },
  errorMessage: (error: unknown, fallback: string) =>
    error && typeof error === "object" && "detail" in error
      ? String((error as { detail: unknown }).detail)
      : fallback,
}));

// Canvas charts cannot render in jsdom; stub lightweight-charts to capture options.
const createChartMock = vi.fn();
const addSeriesMock = vi.fn();
const createPriceLineMock = vi.fn();
const setDataMock = vi.fn();
const applyOptionsMock = vi.fn();
const scrollToPosition = vi.fn();
vi.mock("lightweight-charts", () => ({
  CandlestickSeries: "CandlestickSeries",
  HistogramSeries: "HistogramSeries",
  LineStyle: { Solid: 0, Dotted: 1, Dashed: 2, LargeDashed: 3, SparseDotted: 4 },
  createChart: (container: HTMLElement, options: unknown) => {
    createChartMock(container, options);
    return {
      addSeries: (seriesType: unknown, seriesOptions: unknown) => {
        addSeriesMock(seriesType, seriesOptions);
        return {
          setData: setDataMock,
          createPriceLine: createPriceLineMock,
        };
      },
      timeScale: () => ({ fitContent: vi.fn(), scrollPosition: () => -4, scrollToPosition }),
      priceScale: () => ({ applyOptions: vi.fn() }),
      applyOptions: applyOptionsMock,
      remove: vi.fn(),
    };
  },
}));

type Rec = components["schemas"]["RecommendationResponse"];

const fullRec: Rec = {
  label: "buy",
  confidence: 66.5,
  confidence_basis: {
    explanation:
      "Calibrated from 2 usable evidence source(s) of 3 possible: coverage 80%, directional agreement 100%, evidence balance 83%. Capped at 95 because no analysis is certain.",
    components: {
      coverage: 0.8,
      agreement: 1.0,
      balance: 0.83,
    },
    signals: [
      { agent: "technical_analyzer", direction: 1, sufficiency: "sufficient" },
      { agent: "fundamental_analyzer", direction: 1, sufficiency: "partial" },
      { agent: "news_analyzer", direction: 0, sufficiency: "insufficient" },
    ],
  },
  model_self_reported_confidence: 88,
  reasoning: "Trend remains constructive while valuation is near historical median.",
  supporting_factors: ["Close held above 50-bar moving average"],
  conflicting_factors: ["Volume narrowed during the latest advance"],
  risk_factors: ["Quarterly earnings release is pending"],
  bullish_scenario: "Breakout above resistance with expanded volume.",
  bearish_scenario: "Close below support invalidates the higher-low sequence.",
  support_level: "9000",
  resistance_level: "9600",
  target_price: "9600",
  target_price_method: "nearest confirmed swing resistance above the last close",
  suggested_stop: "8700",
  suggested_stop_method: "2 x ATR(14) = 300 below the last close - a suggestion for the reader to weigh, not an order",
  horizon: "medium",
  prompt_version: "v2.4",
  model: "model-alpha",
  provider: "provider-one",
  attempts: 1,
  language: "en",
};

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider>{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.setItem("aidss.locale", "en");
  mockGet.mockReset();
  createChartMock.mockReset();
  addSeriesMock.mockReset();
  createPriceLineMock.mockReset();
  setDataMock.mockReset();
  applyOptionsMock.mockReset();
  scrollToPosition.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("Recommendation reading order and honesty", () => {
  it("labels the active debate's price inputs and leaves past decisions to their own tab", () => {
    wrap(<MemoryRouter><TradingAgentsPanel
      ticker="BBCA"
      trace={{ portfolio_manager: { final_rating: "buy" } }}
      provenance={{ data_source: "debate-input", latest_data_at: "2026-12-23T07:00:00Z" }}
    /></MemoryRouter>);
    expect(screen.getByText("Source: debate-input")).toBeVisible();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("keeps blank price levels separate from recorded zeroes", () => {
    wrap(<Recommendation rec={{ ...fullRec, support_level: "  ", target_price: "  ", suggested_stop: "0" }} />);
    const levels = within(screen.getByRole("region", { name: "Price levels and their method" }));
    expect(levels.getAllByText("Unavailable")).toHaveLength(2);
    expect(levels.getAllByText("Rp 0.00")).toHaveLength(1);
    expect(levels.queryByText(/nearest confirmed swing resistance/i)).toBeNull();
  });

  it("distinguishes market data from the model and generation date", () => {
    const barTime = "2026-12-23T07:00:00Z";
    wrap(<Recommendation
      rec={{ ...fullRec, data_source: "bar-feed", latest_data_at: barTime, is_delayed: true }}
      provenance={{ asOf: "2026-12-30T09:00:00Z" }}
    />);
    const facts = screen.getByRole("region", { name: "Provenance" });
    expect(facts).toHaveTextContent("Source: bar-feed");
    expect(facts).toHaveTextContent("provider-one");
    expect(facts).toHaveTextContent("Delayed");
    expect(facts.querySelector("time")).toHaveAttribute("datetime", barTime);
    expect(facts).not.toHaveTextContent(/not yet attached/);
  });

  it("renders the six required sections in the exact reading order", () => {
    wrap(
      <Recommendation
        rec={fullRec}
        skipped={[{ agent: "news_analyzer", reason: "No articles stored in the window" }]}
        failed={[{ agent: "macro_analyzer", reason: "Provider timeout" }]}
        invalidation={{
          status: "ready",
          groups: [
            { label: "If you do not hold it", conditions: ["price closes below support at 9,000.00"] },
            { label: "If you hold it", conditions: ["price reaches the suggested stop at 8,700.00"] },
          ],
        }}
        provenance={{
          timeframe: "1d",
          mode: "standard",
          analysisResultId: "abc-123",
          asOf: "2026-12-30T10:00:00Z",
        }}
      />,
    );

    const stanceSection = screen.getByRole("region", { name: "Stance and confidence" });
    const factorsSection = screen.getByRole("region", { name: "Supporting and conflicting factors" });
    const missingSection = screen.getByRole("region", { name: "Missing evidence" });
    const levelsSection = screen.getByRole("region", { name: "Price levels and their method" });
    const invalidationSection = screen.getByRole("region", { name: "Invalidation conditions" });
    const provenanceSection = screen.getByRole("region", { name: "Provenance" });
    expect(stanceSection.querySelector("dt")?.closest("dl")).toBeInTheDocument();
    expect(levelsSection.querySelector("dl > div > p")).toBeNull();

    const ordered = [
      stanceSection,
      factorsSection,
      missingSection,
      levelsSection,
      invalidationSection,
      provenanceSection,
    ];
    for (let i = 0; i < ordered.length - 1; i++) {
      expect(
        ordered[i].compareDocumentPosition(ordered[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("shows all six discrete stance labels and states confidence is not a probability", () => {
    wrap(<Recommendation rec={fullRec} />);

    const stanceList = screen.getByRole("list", { name: "Six stance labels" });
    const items = within(stanceList).getAllByRole("listitem");
    expect(items).toHaveLength(6);
    expect(items.map((el) => el.textContent?.replace(/\s*\(active\)/i, "").trim())).toEqual([
      "Strong buy",
      "Buy",
      "Watch",
      "Hold",
      "Reduce",
      "Sell",
    ]);
    const active = items.find((el) => el.getAttribute("aria-current") === "true");
    expect(active).toBeTruthy();
    expect(active).toHaveTextContent("Buy");

    // Confidence is rendered as a score without a percent sign.
    expect(screen.getByText("66.5")).toBeInTheDocument();
    expect(screen.queryByText(/66[.,]5%/)).not.toBeInTheDocument();

    // Must appear even when backend confidence_basis.explanation is present.
    expect(
      screen.getByText(
        "Confidence measures the strength of the evidence, not the chance that the price will rise.",
      ),
    ).toBeInTheDocument();

    // Confidence components sit right inside Section 1.
    const stanceSection = screen.getByRole("region", { name: "Stance and confidence" });
    const coverage = within(stanceSection).getByText("Evidence coverage");
    expect(coverage.matches("dl > div > dt")).toBe(true);
    expect(within(stanceSection).getByText("80%")).toBeInTheDocument();
    expect(within(stanceSection).getByText("Directional agreement")).toBeInTheDocument();
    expect(within(stanceSection).getByText("100%")).toBeInTheDocument();
    expect(within(stanceSection).getByText("Evidence balance")).toBeInTheDocument();
    expect(within(stanceSection).getByText("83%")).toBeInTheDocument();
  });

  it("keeps supporting and conflicting factors side by side and never collapses counter-evidence", () => {
    wrap(<Recommendation rec={fullRec} />);

    const factorsSection = screen.getByRole("region", { name: "Supporting and conflicting factors" });
    const supporting = within(factorsSection).getByText("Close held above 50-bar moving average");
    const conflicting = within(factorsSection).getByText("Volume narrowed during the latest advance");

    expect(supporting).toBeVisible();
    expect(conflicting).toBeVisible();
    expect(supporting.closest("details")).toBeNull();
    expect(conflicting.closest("details")).toBeNull();
    expect(within(factorsSection).queryByRole("button")).not.toBeInTheDocument();
  });

  it("surfaces skipped, failed, and insufficient-data agents with reasons", () => {
    wrap(
      <Recommendation
        rec={fullRec}
        skipped={[{ agent: "news_analyzer", reason: "No articles stored in the window" }]}
        failed={[{ agent: "macro_analyzer", reason: "Provider timeout" }]}
      />,
    );

    const missing = screen.getByRole("region", { name: "Missing evidence" });
    expect(within(missing).getByText(/No articles stored in the window/)).toBeInTheDocument();
    expect(within(missing).getByText(/Provider timeout/)).toBeInTheDocument();
    expect(within(missing).getByText("Signals with insufficient data")).toBeInTheDocument();
    expect(within(missing).getAllByText(/news analyzer/i).length).toBeGreaterThanOrEqual(2);
    expect(within(missing).getByText(/macro analyzer/i)).toBeInTheDocument();
    expect(within(missing).getByText(/lowers evidence coverage/i)).toBeInTheDocument();
  });

  it("states missing agent status honestly when skipped and failed were not supplied", () => {
    wrap(<Recommendation rec={fullRec} />);

    const missing = screen.getByRole("region", { name: "Missing evidence" });
    expect(
      within(missing).getByText("Skipped or failed agent status was not supplied with this view."),
    ).toBeInTheDocument();
  });

  it("shows unavailable instead of zero when confidence components or non-neutral targets are missing", () => {
    const sparseRec: Rec = {
      ...fullRec,
      label: "buy",
      confidence_basis: {},
      target_price: null,
      target_price_method: null,
      suggested_stop: null,
      suggested_stop_method: null,
      support_level: null,
      resistance_level: null,
      conflicting_factors: [],
      model: null,
      provider: null,
      prompt_version: null,
      attempts: null,
    };

    wrap(<Recommendation rec={sparseRec} skipped={[]} failed={[]} />);

    const stanceSection = screen.getByRole("region", { name: "Stance and confidence" });
    expect(
      within(stanceSection).getByText("Confidence component breakdown is not included on this recommendation."),
    ).toBeInTheDocument();

    const factorsSection = screen.getByRole("region", { name: "Supporting and conflicting factors" });
    expect(
      within(factorsSection).getByText(
        "No conflicting factors recorded. Check the evidence balance score.",
      ),
    ).toBeInTheDocument();

    const missingSection = screen.getByRole("region", { name: "Missing evidence" });
    expect(
      within(missingSection).getByText("No agents were skipped or failed in this run."),
    ).toBeInTheDocument();

    const levelsSection = screen.getByRole("region", { name: "Price levels and their method" });
    expect(within(levelsSection).getAllByText("Unavailable")).toHaveLength(4);
    expect(within(levelsSection).queryByText("Rp 0")).not.toBeInTheDocument();

    const provenanceSection = screen.getByRole("region", { name: "Provenance" });
    expect(within(provenanceSection).getByText("Not recorded on this response")).toBeInTheDocument();
    expect(provenanceSection).toHaveTextContent("Source: Unknown");
    expect(provenanceSection).toHaveTextContent("Price time: Unknown");
    expect(provenanceSection).toHaveTextContent("Delay unknown");
  });

  it("renders Indonesian labels and caveats when locale is id", () => {
    localStorage.setItem("aidss.locale", "id");
    wrap(<Recommendation rec={fullRec} />);

    expect(screen.getByRole("region", { name: "Sikap dan confidence" })).toBeInTheDocument();
    expect(
      screen.getByText("Confidence mengukur kekuatan bukti, bukan peluang harga akan naik."),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Bukti yang tidak tersedia" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Level harga dan metodenya" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Kondisi pembatalan" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Asal keluaran" })).toBeInTheDocument();
    expect(screen.getByText("Sumber: Tidak diketahui")).toBeVisible();
    expect(screen.getByText("Waktu harga: Tidak diketahui")).toBeVisible();
  });

  it("renders neutral stance with no target explanation and does not invent invalidation rules", () => {
    const holdRec: Rec = {
      ...fullRec,
      label: "hold",
      target_price: null,
      target_price_method: null,
      suggested_stop: null,
      suggested_stop_method: null,
    };

    wrap(<Recommendation rec={holdRec} invalidation={{ status: "empty" }} />);

    const levels = screen.getByRole("region", { name: "Price levels and their method" });
    expect(within(levels).getByText(/A neutral stance has no directional basis for a target/i)).toBeInTheDocument();

    const invalidation = screen.getByRole("region", { name: "Invalidation conditions" });
    expect(
      within(invalidation).getByText("No invalidation conditions are available for this view."),
    ).toBeInTheDocument();
  });
});

describe("EvidenceChart states and accessible levels", () => {
  it("disables touch inertia on both charts and stops an active scroll when motion is reduced", async () => {
    const media = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal("matchMedia", () => media);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    try {
      const timestamp = "2026-12-29T00:00:00Z";
      mockGet.mockResolvedValueOnce({
        data: { bars: [{ t: timestamp, o: "89", h: "92", l: "88", c: "90" }] },
        response: { status: 200 },
      });
      const view = wrap(<>
        <PriceChart candles={[{ timestamp, open: "89", high: "92", low: "88", close: "90", volume: "20" }]} />
        <EvidenceChart ticker="BBCA" />
      </>);
      await waitFor(() => expect(createChartMock).toHaveBeenCalledTimes(2));
      const touchSettings = () => applyOptionsMock.mock.calls.flatMap(([o]) =>
        o.kineticScroll ? [o.kineticScroll.touch] : []);
      expect(touchSettings()).toEqual([false, false]);
      media.matches = false;
      media.dispatchEvent(new Event("change"));
      expect(touchSettings().slice(-2)).toEqual([true, true]);
      media.matches = true;
      media.dispatchEvent(new Event("change"));
      expect(touchSettings().slice(-2)).toEqual([false, false]);
      expect(scrollToPosition.mock.calls).toEqual([[-4, false], [-4, false]]);
      view.unmount();
      applyOptionsMock.mockClear();
      media.dispatchEvent(new Event("change"));
      expect(applyOptionsMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not plot a missing close or volume as zero", () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    try {
      const bar = { timestamp: "2026-12-29T00:00:00Z", open: "89", high: "92", low: "88", close: "90", volume: "" };
      wrap(<PriceChart candles={[bar, { ...bar, timestamp: "2026-12-30T00:00:00Z", close: " " }]} />);
      expect(setDataMock.mock.calls[0][0]).toHaveLength(1);
      expect(setDataMock.mock.calls[1][0]).toEqual([]);
      expect(screen.getByText(/Incomplete price or volume data/)).toBeVisible();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("identifies the last plotted bar when the latest price is missing", async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        bars: [
          { t: "2026-12-29T00:00:00Z", data_source: "earlier", o: "89", h: "92", l: "88", c: "90" },
          { t: "2026-12-30T00:00:00Z", data_source: "partial", o: "92", h: "95", l: "90", c: null },
        ],
        levels: [{ key: "support_level", price: null }],
      },
      response: { status: 200 },
    });
    wrap(<EvidenceChart ticker="BBCA" />);
    expect(await screen.findByText("Source: earlier")).toBeVisible();
    expect(screen.queryByText("Source: partial")).toBeNull();
    expect(setDataMock.mock.calls[0][0]).toHaveLength(1);
    expect(createPriceLineMock).not.toHaveBeenCalled();
    expect(screen.getByText(/Incomplete price or volume data/)).toBeVisible();
  });

  it("shows empty state when endpoint returns 404", async () => {
    mockGet.mockResolvedValueOnce({ data: null, error: { detail: "none" }, response: { status: 404 } });

    wrap(<EvidenceChart ticker="BBCA" />);

    expect(await screen.findByText("No stored recommendation yet")).toBeInTheDocument();
  });

  it("shows error state with retry button on 500 instead of pretending there is no recommendation", async () => {
    mockGet.mockResolvedValueOnce({
      data: null,
      error: { detail: "Evidence endpoint unavailable" },
      response: { status: 500 },
    });

    wrap(<EvidenceChart ticker="BBCA" />);

    expect(await screen.findByText("Evidence endpoint unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("No stored recommendation yet")).not.toBeInTheDocument();
  });

  it("reads chart colours and font family from CSS custom properties", async () => {
    const riseToken = ["#", "11", "aa", "99"].join("");
    const fallToken = ["#", "cc", "44", "55"].join("");
    const mutedToken = ["#", "88", "99", "aa"].join("");
    const lineToken = ["#", "22", "33", "44"].join("");
    const fontToken = '"Test Mono", monospace';
    const root = document.documentElement.style;
    root.setProperty("--color-rise", riseToken);
    root.setProperty("--color-fall", fallToken);
    root.setProperty("--color-muted", mutedToken);
    root.setProperty("--color-line", lineToken);
    root.setProperty("--font-mono", fontToken);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    try {
      const candle = { timestamp: "2026-12-29T00:00:00Z", open: "89", high: "92", low: "88", close: "90", volume: "100" };
      wrap(<PriceChart candles={[candle]} />);
      expect(screen.getByRole("group", { name: /price chart/i })).toBeInTheDocument();
      expect(createChartMock).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({
          layout: expect.objectContaining({ textColor: mutedToken, fontFamily: fontToken }),
          grid: { vertLines: { color: lineToken }, horzLines: { color: lineToken } },
          rightPriceScale: expect.objectContaining({ borderColor: lineToken, entireTextOnly: true }),
          timeScale: expect.objectContaining({ borderColor: lineToken, fixLeftEdge: true, fixRightEdge: true }),
        }),
      );
      expect(addSeriesMock).toHaveBeenCalledWith(
        "CandlestickSeries",
        expect.objectContaining({
          upColor: riseToken,
          downColor: fallToken,
          borderUpColor: riseToken,
          borderDownColor: fallToken,
          wickUpColor: riseToken,
          wickDownColor: fallToken,
        }),
      );
      expect(setDataMock.mock.calls[1][0]).toEqual([
        expect.objectContaining({ color: `${riseToken}33` }),
      ]);

      createChartMock.mockReset();
      createPriceLineMock.mockReset();
      mockGet.mockResolvedValueOnce({
        data: {
          bars: [{ t: "2026-12-29T00:00:00Z", o: "9000", h: "9100", l: "8950", c: "9050", v: "1000" }],
          levels: [{ key: "support_level", price: "9000", basis: "swing low" }],
          marks: [],
          caveat: "",
        },
        response: { status: 200 },
      });
      wrap(<EvidenceChart ticker="BBCA" />);
      await screen.findByText("swing low");
      expect(createChartMock).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({
          layout: expect.objectContaining({ textColor: mutedToken, fontFamily: fontToken }),
          rightPriceScale: expect.objectContaining({ entireTextOnly: true }),
          timeScale: expect.objectContaining({ fixLeftEdge: true, fixRightEdge: true }),
        }),
      );
      expect(addSeriesMock.mock.calls.map(([, options]) => options.priceLineColor)).toEqual([
        mutedToken, mutedToken, mutedToken,
      ]);
      expect(createPriceLineMock).toHaveBeenCalledWith(
        expect.objectContaining({ color: riseToken, axisLabelTextColor: readToken("--color-surface") }),
      );
    } finally {
      for (const name of ["--color-rise", "--color-fall", "--color-muted", "--color-line", "--font-mono"]) {
        root.removeProperty(name);
      }
      vi.unstubAllGlobals();
    }
  });

  it("renders generated_at, translated level labels with basis, and both factor columns open", async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        ticker: "BBCA",
        timeframe: "1d",
        generated_at: "2026-12-30T10:00:00Z",
        recommendation_provenance: { data_source: "stored-feed", latest_data_at: "2026-12-28T07:00:00Z" },
        bars: [
          { t: "2026-12-29T00:00:00Z", o: "9000", h: "9100", l: "8950", c: "9050", v: "1000" },
          { t: "2026-12-30T00:00:00Z", data_source: "chart-feed", o: "9050", h: "9200", l: "9000", c: "9150", v: "1200" },
        ],
        levels: [
          { key: "support_level", price: "9000", basis: "nearest confirmed swing low below the close" },
          { key: "suggested_stop", price: "8700", basis: "suggested, not instructed" },
        ],
        marks: [{ text: "Price above 50-bar average", side: "supporting" }],
        caveat: "Levels are derived from past prices.",
      },
      response: { status: 200 },
    });

    wrap(<EvidenceChart ticker="BBCA" />);

    expect(await screen.findByText("Analysis generated at:")).toBeInTheDocument();
    expect(screen.getByText("Source: stored-feed")).toBeVisible();
    expect(screen.getByText("Source: chart-feed")).toBeVisible();
    expect(screen.getByRole("img", { name: /Price chart with the support/i })).toBeInTheDocument();
    expect(createChartMock.mock.calls.at(-1)?.[0]).not.toHaveAttribute("role", "img");
    expect(screen.getByText("nearest confirmed swing low below the close")).toBeInTheDocument();
    expect(screen.getByText("Price above 50-bar average")).toBeInTheDocument();
    // Even when conflicting marks are empty, the column stays visible.
    expect(screen.getByText("Contradicting")).toBeInTheDocument();
    expect(screen.getByText("No conflicting factors recorded. Check the evidence balance score.")).toBeInTheDocument();
    expect(createPriceLineMock).toHaveBeenCalledTimes(2);
  });
});

describe("Strategy panel", () => {
  it("renders as_of, translated reference levels, non-probability caveat, and accessible language buttons", async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        ticker: "BBCA",
        label: "buy",
        confidence: 66.5,
        as_of: "2026-12-30T10:00:00Z",
        data_source: "strategy-input",
        not_holding: {
          position: "not_holding",
          stance: "entry_candidate",
          rationale: "Buy stance meets the evidence floor.",
          conditions: ["Watch support"],
          invalidated_if: ["price closes below support at 9,000.00"],
          reference_levels: { support: "9,000.00", suggested_stop: "8,700.00" },
        },
        holding: {
          position: "holding",
          stance: "maintain",
          rationale: "Hold existing position with defined stop.",
          conditions: [],
          invalidated_if: ["price reaches the suggested stop at 8,700.00"],
          reference_levels: { suggested_stop: "8,700.00" },
        },
        disclaimer: "Informational only.",
        translations: {
          id: {
            not_holding: {
              position: "not_holding",
              stance: "entry_candidate",
              rationale: "Sikap beli memenuhi ambang bukti.",
              conditions: ["Pantau support"],
              invalidated_if: ["harga ditutup di bawah support pada 9,000.00"],
              reference_levels: { support: "9,000.00", suggested_stop: "8,700.00" },
            },
            holding: {
              position: "holding",
              stance: "maintain",
              rationale: "Pertahankan posisi dengan stop terdefinisi.",
              conditions: [],
              invalidated_if: ["harga mencapai stop yang disarankan pada 8,700.00"],
              reference_levels: { suggested_stop: "8,700.00" },
            },
            disclaimer: "Hanya informasi.",
          },
        },
      },
      response: { status: 200 },
    });

    wrap(<Strategy ticker="BBCA" />);

    expect(await screen.findByText("Buy stance meets the evidence floor.")).toBeInTheDocument();
    expect(screen.getByText("Source: strategy-input")).toBeVisible();
    expect(screen.getByText("Price time: Unknown")).toBeVisible();
    expect(screen.getByText("As of")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Confidence measures the strength of the evidence, not the chance that the price will rise.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Suggested stop").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("suggested stop")).not.toBeInTheDocument();

    const idBtn = screen.getByRole("button", { name: "id" });
    expect(idBtn).toHaveClass("max-sm:min-h-11", "max-sm:min-w-11", "aria-pressed:underline");
    fireEvent.click(idBtn);

    await waitFor(() => {
      expect(screen.getByText("Sikap beli memenuhi ambang bukti.")).toBeInTheDocument();
    });
  });

  it("shows error state with retry when strategy endpoint fails", async () => {
    mockGet.mockResolvedValueOnce({
      data: null,
      error: { detail: "Strategy service down" },
      response: { status: 500 },
    });

    wrap(<Strategy ticker="BBCA" />);

    expect(await screen.findByText("Strategy service down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
