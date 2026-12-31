import "@testing-library/jest-dom/vitest";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { AssetDetail } from "@/pages/AssetDetail";

const mockGet = vi.fn();
const mockPost = vi.fn();
const { mockBuildPdf, mockDownloadPdf } = vi.hoisted(() => ({ mockBuildPdf: vi.fn(), mockDownloadPdf: vi.fn() }));
vi.mock("@/export/analysisPdf", () => ({ buildAnalysisPdf: mockBuildPdf, downloadPdf: mockDownloadPdf }));

vi.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: (...args: unknown[]) => mockPost(...args),
  },
  errorMessage: (error: unknown, fallback: string) =>
    error && typeof error === "object" && "detail" in error
      ? String((error as { detail: unknown }).detail)
      : fallback,
}));

vi.mock("@/components/PriceChart", () => ({
  PriceChart: () => <div data-testid="mock-price-chart" />,
}));

vi.mock("@/components/EvidenceChart", () => ({
  EvidenceChart: () => <div data-testid="mock-evidence-chart" />,
}));

vi.mock("@/components/Strategy", () => ({
  Strategy: ({ ticker }: { ticker: string }) => (
    <div data-testid="mock-strategy">{ticker}</div>
  ),
}));

vi.mock("@/components/KronosForecastPanel", () => ({
  KronosForecastPanel: ({ ticker, timeframe }: { ticker: string; timeframe: string }) => (
    <div data-testid="mock-kronos">{`${ticker}:${timeframe}`}</div>
  ),
}));

vi.mock("@/components/TradingAgentsPanel", () => ({
  TradingAgentsPanel: () => <div data-testid="mock-trading-agents" />,
}));

vi.mock("@/components/Recommendation", () => ({
  Recommendation: ({
    rec,
    skipped,
    failed,
    invalidation,
    provenance,
  }: {
    rec: { label?: string };
    skipped?: { agent: string; reason?: string | null }[];
    failed?: { agent: string; reason?: string | null }[];
    invalidation?: { status: string; groups?: { label: string; conditions: string[] }[] };
    provenance?: { timeframe?: string | null; mode?: string | null; analysisResultId?: string | null; asOf?: string | null };
  }) => (
    <div data-testid="mock-recommendation">
      <span data-testid="rec-label">{rec.label}</span>
      <span data-testid="rec-skipped">{skipped?.map((s) => `${s.agent}:${s.reason ?? ""}`).join(",")}</span>
      <span data-testid="rec-failed">{failed?.map((f) => `${f.agent}:${f.reason ?? ""}`).join(",")}</span>
      <span data-testid="rec-invalidation-status">{invalidation?.status ?? "none"}</span>
      <span data-testid="rec-invalidation-text">
        {invalidation?.groups?.flatMap((g) => g.conditions).join("|") ?? ""}
      </span>
      <span data-testid="rec-provenance">
        {`${provenance?.timeframe ?? ""}|${provenance?.mode ?? ""}|${provenance?.analysisResultId ?? ""}|${provenance?.asOf ?? ""}`}
      </span>
    </div>
  ),
}));

function LocationEcho() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderAsset(initialEntry: string, nextEntry?: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          {nextEntry && <Link to={nextEntry}>Next issuer</Link>}
          <Routes>
            <Route
              path="/assets/:ticker"
              element={
                <>
                  <LocationEcho />
                  <AssetDetail />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const sampleCandles = [
  {
    timestamp: "2026-12-29T00:00:00Z",
    open: "9000",
    high: "9100",
    low: "8950",
    close: "9050",
    volume: "1000000",
  },
  {
    timestamp: "2026-12-30T00:00:00Z",
    data_source: "candle-feed",
    latest_data_at: "2026-12-30T00:00:00Z",
    open: "9050",
    high: "9200",
    low: "9000",
    close: "9150",
    volume: "1200000",
  },
];

const sampleDecisions = [
  {
    id: "dec-1",
    ticker: "BBCA",
    exchange: "IDX",
    trade_date: "2026-12-20T09:00:00Z",
    final_rating: "buy",
    confidence: 72.5,
    entry_price: "9000",
    investment_plan: "Accumulate on pullbacks near support.",
    trader_proposal: "Swing entry above 9000.",
    portfolio_decision: "Maintain buy stance with strict stop.",
    settled_at: "2026-12-28T09:00:00Z",
    settled_price: "9270",
    realized_return_pct: 3.0,
    outcome_label: "aligned",
    reflection_lesson: "Support held after earnings.",
  },
  {
    id: "dec-2",
    ticker: "BBCA",
    exchange: "IDX",
    trade_date: "2026-12-29T09:00:00Z",
    final_rating: "watchlist",
    confidence: 48.0,
    entry_price: null,
    investment_plan: "Wait for volume confirmation.",
    trader_proposal: "No entry until breakout.",
    portfolio_decision: "Stay on watchlist pending confirmation.",
    settled_at: null,
    settled_price: null,
    realized_return_pct: null,
    outcome_label: null,
    reflection_lesson: null,
  },
];

beforeEach(() => {
  localStorage.setItem("aidss.locale", "en");
  mockGet.mockReset();
  mockPost.mockReset();
  mockBuildPdf.mockReset().mockResolvedValue(new Blob(["synthetic PDF"]));
  mockDownloadPdf.mockReset();
  mockGet.mockImplementation(async (path: string) => {
    if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
    if (path === "/assets/{ticker}/indicators") {
      return {
        data: {
          snapshot: { bars: 2, as_of: "2026-12-29T00:00:00Z", last_close: 9050, indicators: { sma: { value: 9000 } } },
          data_source: "indicator-feed",
          latest_data_at: "2026-12-29T00:00:00Z",
          features: {},
        },
        response: { status: 200 },
      };
    }
    if (path === "/assets/{ticker}/fundamentals") return { data: [], response: { status: 200 } };
    if (path === "/assets/{ticker}/analysis") return { data: null, response: { status: 404 } };
    if (path === "/assets/{ticker}/news") return { data: [], response: { status: 200 } };
    if (path === "/assets/{ticker}/decisions") return { data: sampleDecisions, response: { status: 200 } };
    return { data: null, response: { status: 200 } };
  });
  mockPost.mockResolvedValue({ data: [], response: { status: 200 } });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("AssetDetail workspace tabs", () => {
  it("updates issuer context and forecast inputs together after changing ticker", async () => {
    renderAsset("/assets/BBCA?tab=forecast", "/assets/TLKM?from=picks&tab=forecast");
    expect(await screen.findByTestId("mock-kronos")).toHaveTextContent("BBCA:1d");
    fireEvent.click(screen.getByRole("button", { name: /^1w$/ }));
    fireEvent.click(screen.getByRole("link", { name: "Next issuer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "TLKM" })).toBeVisible();
    expect(await screen.findByTestId("mock-kronos")).toHaveTextContent("TLKM:1w");
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith("/assets/{ticker}/candles", {
      params: { path: { ticker: "TLKM" }, query: { timeframe: "1w", limit: 400 } },
    }));
  });

  it.each([
    ["overview", "Overview"],
    ["technical", "Technical"],
    ["fundamental", "Fundamental"],
    ["analysis", "AI analysis"],
    ["forecast", "Forecast"],
    ["news", "News"],
    ["decisions", "Decisions"],
  ])("keeps the direct %s link selected after a reload", async (tab, label) => {
    const first = renderAsset(`/assets/BBCA?from=picks&tab=${tab}`);
    expect(screen.getByRole("tab", { name: label })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("id", `asset-tabpanel-${tab}`);
    first.unmount();

    renderAsset(`/assets/BBCA?from=picks&tab=${tab}`);
    expect(screen.getByRole("tab", { name: label })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("location")).toHaveTextContent(`from=picks&tab=${tab}`);
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
  });

  it("keeps the selected timeframe when moving from technical research to forecast", async () => {
    renderAsset("/assets/BBCA?from=picks&tab=technical");
    expect(await screen.findByText("Source: indicator-feed")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /^1w$/ }));
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith("/assets/{ticker}/indicators", {
      params: { path: { ticker: "BBCA" }, query: { timeframe: "1w" } },
    }));
    fireEvent.click(screen.getByRole("tab", { name: "Forecast" }));
    expect(await screen.findByTestId("mock-kronos")).toHaveTextContent("BBCA:1w");
    expect(screen.getByTestId("location")).toHaveTextContent("from=picks&tab=forecast");
  });

  it.each([
    [{ ticker: "BBCA" }, "Issuer added. Session count unavailable."],
    [{ ticker: "BBCA", seeded_bars: 0 }, "Added, 0 sessions loaded from the exchange records"],
  ])("reports only a known number of imported sessions for %o", async (data, message) => {
    mockGet.mockResolvedValueOnce({ error: { detail: "BBCA is listed on IDX but not yet added to your platform." } });
    mockPost.mockResolvedValueOnce({ data });
    renderAsset("/assets/BBCA?tab=news");
    fireEvent.click(await screen.findByRole("button", { name: "Add this issuer" }));
    expect(await screen.findByText(message)).toBeVisible();
  });

  it("shows the IDX session without treating its midnight bar key as a trade time", async () => {
    mockGet.mockResolvedValueOnce({ data: [{ ...sampleCandles[1], data_source: "idx_trading_summary" }] });
    renderAsset("/assets/BBCA");
    const header = screen.getByRole("banner", { name: "BBCA" });
    expect(await screen.findByText("Source: IDX trading summary")).toBeVisible();
    expect(header).toHaveTextContent("Session: Dec 30, 2026");
    expect(header.querySelector("time")).toHaveAttribute("datetime", "2026-12-30");
  });

  it("keeps the latest candle and indicator snapshot tied to their own prices", async () => {
    renderAsset("/assets/BBCA?tab=technical");
    const header = screen.getByRole("banner", { name: "BBCA" });
    expect(await screen.findByText("Source: indicator-feed")).toBeVisible();
    expect(header).toHaveTextContent("Source: candle-feed");
    expect(header.querySelector("time")).toHaveAttribute("datetime", sampleCandles[1].timestamp);
    expect(header).toHaveTextContent("Delay unknown");
    expect(screen.getByRole("tabpanel").querySelector("time")).toHaveAttribute("datetime", "2026-12-29T00:00:00Z");
    expect(screen.queryByText(/\{date\}/)).toBeNull();
  });

  it("shows a missing close without making the entire previous price a loss", async () => {
    mockGet.mockResolvedValueOnce({ data: [sampleCandles[0], { ...sampleCandles[1], close: null }] });
    renderAsset("/assets/BBCA");
    expect(await screen.findByText("No closing price recorded")).toBeVisible();
    expect(screen.getByRole("banner", { name: "BBCA" })).not.toHaveTextContent(/Rp 0|-100\.00%/);
  });

  it("renders the seven arranged tabs in order and defaults to Overview with strategy reachable", async () => {
    renderAsset("/assets/BBCA");

    const tablist = await screen.findByRole("tablist");
    expect(tablist).toHaveClass("overflow-x-auto");

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Technical",
      "Fundamental",
      "AI analysis",
      "Forecast",
      "News",
      "Decisions",
    ]);
    for (const tab of tabs) {
      expect(tab).toHaveClass("shrink-0", "whitespace-nowrap");
    }

    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toBeInTheDocument();
    expect(await screen.findByTestId("mock-price-chart")).toBeInTheDocument();
    expect(screen.getByTestId("mock-strategy")).toHaveTextContent("BBCA");
    expect(screen.getByTestId("mock-evidence-chart")).toBeInTheDocument();
  });

  it("deep-links directly to ?tab=forecast and moves Kronos out of AI analysis", async () => {
    renderAsset("/assets/BBCA?tab=forecast");

    expect(await screen.findByTestId("mock-kronos")).toHaveTextContent("BBCA:1d");
    expect(screen.getByRole("tab", { name: "Forecast" })).toHaveAttribute("aria-selected", "true");
  });

  it("does not duplicate Kronos inside the AI analysis tab", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
      if (path === "/assets/{ticker}/analysis") {
        return {
          data: {
            ticker: "BBCA",
            timeframe: "1d",
            analysis_result_id: "res-1",
            data_source: "analysis-feed",
            latest_data_at: "2026-12-20T00:00:00Z",
            agents: { technical: { language: "en", summary: "Price above average." } },
            skipped: [],
            failed: [],
            usage: { total_tokens: 100, estimated_cost: "0.01" },
            disclaimer: "Info only.",
            mode: "standard",
            recommendation: {
              label: "hold",
              confidence: 55,
              reasoning: "Mixed signals.",
            },
          },
          response: { status: 200 },
        };
      }
      return { data: null, response: { status: 200 } };
    });

    renderAsset("/assets/BBCA?tab=analysis");

    expect(await screen.findByText("Price above average.")).toBeInTheDocument();
    expect(screen.getByText("Source: analysis-feed")).toBeVisible();
    expect(screen.queryByTestId("mock-kronos")).not.toBeInTheDocument();
  });

  it("falls back to Overview on an unknown ?tab= value without crashing", async () => {
    renderAsset("/assets/BBCA?tab=nonexistent");

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByTestId("mock-price-chart")).toBeInTheDocument();
  });

  it("updates the URL query string and preserves unrelated params when switching tabs", async () => {
    renderAsset("/assets/BBCA?from=picks");

    fireEvent.click(screen.getByRole("tab", { name: "News" }));

    expect(screen.getByTestId("location")).toHaveTextContent("/assets/BBCA?from=picks&tab=news");
    expect(screen.getByRole("tab", { name: "News" })).toHaveAttribute("aria-selected", "true");
  });

  it("supports keyboard navigation with ArrowRight, ArrowLeft, End, and Home", async () => {
    renderAsset("/assets/BBCA");

    const overview = screen.getByRole("tab", { name: "Overview" });
    overview.focus();

    fireEvent.keyDown(overview, { key: "ArrowRight" });
    const technical = screen.getByRole("tab", { name: "Technical" });
    expect(technical).toHaveFocus();
    expect(technical).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("location")).toHaveTextContent("tab=technical");

    fireEvent.keyDown(technical, { key: "ArrowLeft" });
    expect(overview).toHaveFocus();
    expect(overview).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(overview, { key: "ArrowLeft" });
    const decisions = screen.getByRole("tab", { name: "Decisions" });
    expect(decisions).toHaveFocus();
    expect(decisions).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(decisions, { key: "Home" });
    expect(overview).toHaveFocus();
    expect(overview).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(overview, { key: "End" });
    expect(decisions).toHaveFocus();
    expect(decisions).toHaveAttribute("aria-selected", "true");
  });

  it("shows an error note with retry when AI analysis fails to load", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
      if (path === "/assets/{ticker}/analysis") {
        return { error: { detail: "Analysis service down" }, response: { status: 500 } };
      }
      return { data: null, response: { status: 200 } };
    });

    renderAsset("/assets/BBCA?tab=analysis");

    expect(await screen.findByText("Analysis service down")).toBeInTheDocument();
    expect(screen.queryByText("No analysis for this ticker yet.")).not.toBeInTheDocument();
  });

  it("labels missing fundamental values explicitly rather than showing zero or a bare dash", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
      if (path === "/assets/{ticker}/fundamentals") {
        return {
          data: [
            {
              metric: "net_margin",
              period: "2026-09-30",
              period_type: "quarterly",
              value: null,
              source: "yahoo",
            },
          ],
          response: { status: 200 },
        };
      }
      return { data: null, response: { status: 200 } };
    });

    renderAsset("/assets/BBCA?tab=fundamental");

    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    const region = screen.getByRole("region", { name: "Fundamental data" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getByRole("columnheader", { name: "Source" })).toBeVisible();
  });
});

describe("AssetDetail Decisions tab", () => {
  it("shows the recorded entry bar separately from the settlement and leaves legacy rows unknown", async () => {
    const entryTime = "2026-12-18T08:00:00Z";
    mockGet.mockImplementation(async (path: string) => ({
      data: path.endsWith("/decisions")
        ? [
            { ...sampleDecisions[0], data_source: "entry-feed", latest_data_at: entryTime, is_delayed: false },
            sampleDecisions[1],
          ]
        : sampleCandles,
      response: { status: 200 },
    }));
    renderAsset("/assets/BBCA?tab=decisions");
    const settled = (await screen.findByText("Maintain buy stance with strict stop.")).closest("li")!;
    expect(settled).toHaveTextContent("Entry price data");
    expect(settled).toHaveTextContent("Source: entry-feed");
    expect(settled.querySelector("time")).toHaveAttribute("datetime", entryTime);
    expect(settled).toHaveTextContent("No delay reported");
    const legacy = screen.getByText("Stay on watchlist pending confirmation.").closest("li");
    expect(legacy).toHaveTextContent("Source: Unknown");
    expect(legacy).toHaveTextContent("Price time: Unknown");
    expect(legacy).toHaveTextContent("Delay unknown");
  });

  it("keeps blank entry and settlement prices out of the figures", async () => {
    mockGet.mockImplementation(async (path: string) => ({
      data: path.endsWith("/decisions")
        ? [{ ...sampleDecisions[0], entry_price: "  ", settled_price: "  " }]
        : sampleCandles,
      response: { status: 200 },
    }));
    renderAsset("/assets/BBCA?tab=decisions");
    const row = (await screen.findByText("Maintain buy stance with strict stop.")).closest("li");
    expect(row).not.toHaveTextContent("Rp 0");
    expect(row).toHaveTextContent("Not recorded");
  });

  it("renders settled and pending decisions honestly without treating confidence as a percentage probability", async () => {
    renderAsset("/assets/BBCA?tab=decisions");

    expect(await screen.findByText("Maintain buy stance with strict stop.")).toBeInTheDocument();
    expect(screen.getByText("Maintain buy stance with strict stop.").closest("li")).toHaveTextContent("Price time: Unknown");
    expect(screen.getByText("Stay on watchlist pending confirmation.")).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getByText("Aligned")).toBeInTheDocument();
    expect(screen.getByText("Support held after earnings.")).toBeInTheDocument();

    // Confidence is a score, not a probability percentage.
    expect(screen.getByText("72.5")).toBeInTheDocument();
    expect(screen.queryByText(/72[.,]5%/)).not.toBeInTheDocument();

    // Realized return is explicitly reported in percentage points.
    expect(screen.getByText("+3.00%")).toBeInTheDocument();

    // Missing entry_price stays explicit, never Rp 0.
    expect(screen.getByText("Not recorded")).toBeInTheDocument();
    expect(
      screen.getByText("Cannot settle without a recorded entry price."),
    ).toBeInTheDocument();

    // Plan and proposal live inside a keyboard-operable disclosure.
    const detailToggle = screen.getAllByText("Investment plan and trader proposal")[0];
    fireEvent.click(detailToggle);
    expect(screen.getByText("Accumulate on pullbacks near support.")).toBeVisible();
  });

  it("shows empty state when no decisions exist", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
      if (path === "/assets/{ticker}/decisions") return { data: [], response: { status: 200 } };
      return { data: null, response: { status: 200 } };
    });

    renderAsset("/assets/BBCA?tab=decisions");

    expect(await screen.findByText("No decision log entries yet.")).toBeInTheDocument();
  });

  it("shows error state with retry when decisions fetch fails", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
      if (path === "/assets/{ticker}/decisions") {
        return { error: { detail: "Decisions endpoint failed" }, response: { status: 500 } };
      }
      return { data: null, response: { status: 200 } };
    });

    renderAsset("/assets/BBCA?tab=decisions");

    expect(await screen.findByText("Decisions endpoint failed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("settles matured decisions and reports the count", async () => {
    mockPost.mockResolvedValueOnce({ data: [sampleDecisions[0]], response: { status: 200 } });

    renderAsset("/assets/BBCA?tab=decisions");

    const settleBtn = await screen.findByRole("button", { name: "Settle matured" });
    fireEvent.click(settleBtn);

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/assets/{ticker}/decisions/settle", {
        params: { path: { ticker: "BBCA" } },
      });
    });
    expect(await screen.findByText("1 matured decision settled.")).toBeInTheDocument();
  });

  it("summarizes loaded outcomes, filters settled vs pending entries, and handles missing reflection and empty entry price", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
      if (path === "/assets/{ticker}/decisions") {
        return {
          data: [
            ...sampleDecisions,
            {
              id: "dec-3",
              ticker: "BBCA",
              exchange: "IDX",
              trade_date: "2026-12-10T09:00:00Z",
              final_rating: "sell",
              confidence: 60.0,
              entry_price: "",
              investment_plan: "Trim position.",
              trader_proposal: "Reduce exposure.",
              portfolio_decision: "Settled without recorded reflection.",
              settled_at: "2026-12-18T09:00:00Z",
              settled_price: "8900",
              realized_return_pct: -2.0,
              outcome_label: "aligned",
              reflection_lesson: null,
            },
          ],
          response: { status: 200 },
        };
      }
      return { data: null, response: { status: 200 } };
    });

    renderAsset("/assets/BBCA?tab=decisions");

    const summary = await screen.findByRole("region", { name: "Loaded entries summary" });
    expect(summary).toHaveTextContent("3");
    expect(summary).toHaveTextContent("2");
    expect(summary).toHaveTextContent("1");
    expect(
      screen.getByText("Counts cover only the 3 most recent entries loaded for this issuer."),
    ).toBeInTheDocument();

    expect(
      screen.getByText("No reflection lesson was recorded for this settled decision."),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Not recorded")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Settled (2)" }));
    expect(screen.getByText("Maintain buy stance with strict stop.")).toBeInTheDocument();
    expect(screen.getByText("Settled without recorded reflection.")).toBeInTheDocument();
    expect(screen.queryByText("Stay on watchlist pending confirmation.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pending (1)" }));
    expect(screen.getByText("Stay on watchlist pending confirmation.")).toBeInTheDocument();
    expect(screen.queryByText("Maintain buy stance with strict stop.")).not.toBeInTheDocument();
  });

  it("shows a filtered empty message when switching to Settled with only pending decisions", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
      if (path === "/assets/{ticker}/decisions") {
        return { data: [sampleDecisions[1]], response: { status: 200 } };
      }
      return { data: null, response: { status: 200 } };
    });

    renderAsset("/assets/BBCA?tab=decisions");

    fireEvent.click(await screen.findByRole("button", { name: "Settled (0)" }));
    expect(
      screen.getByText("No settled decisions for this issuer yet."),
    ).toBeInTheDocument();
  });

  it("shows unregistered empty state instead of firing decisions error when ticker is not added", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") {
        return {
          error: { detail: "BBCA is listed on IDX but not yet added to your platform." },
          response: { status: 404 },
        };
      }
      return { data: null, response: { status: 404 } };
    });

    renderAsset("/assets/BBCA?tab=decisions");

    expect(
      await screen.findAllByText("BBCA is listed on the exchange but has not been added yet"),
    ).not.toHaveLength(0);
    expect(mockGet).not.toHaveBeenCalledWith("/assets/{ticker}/decisions", expect.anything());
  });
});

describe("AssetDetail AI analysis recommendation composition", () => {
  it("exports charts for the saved analysis timeframe and excludes a mismatched strategy", async () => {
    mockGet.mockImplementation(async (path: string) => ({ data:
      path.endsWith("/analysis")
        ? { ticker: "BBCA", timeframe: "1w", analysis_result_id: "res-42", latest_data_at: "2026-12-30T00:00:00Z",
            agents: { technical: { language: "en", summary: "Synthetic analysis." } },
            recommendation: { label: "buy", confidence: 65 } }
        : path.endsWith("/strategy")
          ? { analysis_result_id: "res-older", label: "buy", confidence: 65 }
          : sampleCandles,
      response: { status: 200 },
    }));
    renderAsset("/assets/BBCA?tab=analysis");
    await waitFor(() => expect(screen.getByTestId("rec-invalidation-status")).toHaveTextContent("mismatch"));
    fireEvent.click(screen.getByRole("button", { name: /pdf/i }));
    await waitFor(() => expect(mockBuildPdf).toHaveBeenCalledOnce());
    expect(mockGet).toHaveBeenLastCalledWith("/assets/{ticker}/candles", expect.objectContaining({
      params: { path: { ticker: "BBCA" }, query: { timeframe: "1w", limit: 180 } },
    }));
    expect(mockBuildPdf).toHaveBeenCalledWith(expect.objectContaining({ timeframe: "1w", strategy: null,
      marketData: expect.objectContaining({ asOf: "2026-12-30T00:00:00Z", status: "ready" }),
    }));
    expect(mockDownloadPdf).toHaveBeenCalledOnce();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it.each(["res-older", null])("rejects a strategy with the same score but an unverified analysis ID (%s)", async (id) => {
    const stance = { label: "buy", confidence: 65 };
    mockGet.mockImplementation(async (path: string) => {
      const data = path.endsWith("/analysis")
        ? { ticker: "BBCA", timeframe: "1d", analysis_result_id: "res-42", agents: {}, skipped: [], failed: [],
            usage: { total_tokens: 100, estimated_cost: "0.01" }, recommendation: stance }
        : path.endsWith("/strategy")
          ? { ...stance, analysis_result_id: id, as_of: "2026-12-25T10:00:00Z" }
          : sampleCandles;
      return { data, response: { status: 200 } };
    });
    renderAsset("/assets/BBCA?tab=analysis");
    await waitFor(() => expect(screen.getByTestId("rec-invalidation-status")).toHaveTextContent("mismatch"));
    expect(screen.getByTestId("rec-provenance")).not.toHaveTextContent("2026-12-25");
  });

  it("passes skipped, failed, matching strategy invalidation, and provenance into Recommendation ahead of agent reports", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
      if (path === "/assets/{ticker}/analysis") {
        return {
          data: {
            ticker: "BBCA",
            timeframe: "1d",
            analysis_result_id: "res-42",
            agents: { technical: { language: "en", summary: "Price above average." } },
            skipped: [{ agent: "news_analyzer", reason: "No articles" }],
            failed: [{ agent: "macro_analyzer", reason: "Timeout" }],
            usage: { total_tokens: 100, estimated_cost: "0.01" },
            disclaimer: "Info only.",
            mode: "standard",
            recommendation: {
              label: "buy",
              confidence: 65,
              reasoning: "Constructive structure.",
            },
          },
          response: { status: 200 },
        };
      }
      if (path === "/assets/{ticker}/strategy") {
        return {
          data: {
            ticker: "BBCA",
            label: "buy",
            confidence: 65,
            analysis_result_id: "res-42",
            as_of: "2026-12-30T10:00:00Z",
            not_holding: {
              position: "not_holding",
              stance: "entry_candidate",
              rationale: "Buy stance.",
              conditions: [],
              invalidated_if: ["price closes below support at 9,000.00"],
              reference_levels: {},
            },
            holding: {
              position: "holding",
              stance: "maintain",
              rationale: "Maintain.",
              conditions: [],
              invalidated_if: ["price reaches stop at 8,700.00"],
              reference_levels: {},
            },
            disclaimer: "Info only.",
            translations: {},
          },
          response: { status: 200 },
        };
      }
      return { data: null, response: { status: 200 } };
    });

    renderAsset("/assets/BBCA?tab=analysis");

    const recNode = await screen.findByTestId("mock-recommendation");
    const agentReportText = await screen.findByText("Price above average.");
    expect(recNode.compareDocumentPosition(agentReportText) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(screen.getByTestId("rec-skipped")).toHaveTextContent("news_analyzer:No articles");
    expect(screen.getByTestId("rec-failed")).toHaveTextContent("macro_analyzer:Timeout");
    await waitFor(() => {
      expect(screen.getByTestId("rec-invalidation-status")).toHaveTextContent("ready");
    });
    expect(screen.getByTestId("rec-invalidation-text")).toHaveTextContent(
      "price closes below support at 9,000.00|price reaches stop at 8,700.00",
    );
    expect(screen.getByTestId("rec-provenance")).toHaveTextContent(
      "1d|standard|res-42|2026-12-30T10:00:00Z",
    );
  });

  it("reports mismatch and omits strategy as_of when stored strategy does not match the displayed recommendation", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/assets/{ticker}/candles") return { data: sampleCandles, response: { status: 200 } };
      if (path === "/assets/{ticker}/analysis") {
        return {
          data: {
            ticker: "BBCA",
            timeframe: "1d",
            analysis_result_id: "res-99",
            agents: { technical: { language: "en", summary: "Fresh analysis." } },
            skipped: [],
            failed: [],
            usage: { total_tokens: 100, estimated_cost: "0.01" },
            disclaimer: "Info only.",
            mode: "standard",
            recommendation: {
              label: "sell",
              confidence: 71,
              reasoning: "Downtrend confirmed.",
            },
          },
          response: { status: 200 },
        };
      }
      if (path === "/assets/{ticker}/strategy") {
        return {
          data: {
            ticker: "BBCA",
            label: "buy",
            confidence: 65,
            as_of: "2026-12-20T10:00:00Z",
            not_holding: {
              position: "not_holding",
              stance: "entry_candidate",
              rationale: "Old stance.",
              conditions: [],
              invalidated_if: ["stale rule"],
              reference_levels: {},
            },
            holding: {
              position: "holding",
              stance: "maintain",
              rationale: "Old stance.",
              conditions: [],
              invalidated_if: ["stale rule 2"],
              reference_levels: {},
            },
            disclaimer: "Info only.",
            translations: {},
          },
          response: { status: 200 },
        };
      }
      return { data: null, response: { status: 200 } };
    });

    renderAsset("/assets/BBCA?tab=analysis");

    await waitFor(() => {
      expect(screen.getByTestId("rec-invalidation-status")).toHaveTextContent("mismatch");
    });
    expect(screen.getByTestId("rec-invalidation-text")).toHaveTextContent("");
    expect(screen.getByTestId("rec-provenance")).toHaveTextContent("1d|standard|res-99|");
  });
});
