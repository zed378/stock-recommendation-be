import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { locales } from "@/i18n/messages";
import { Dashboard } from "@/pages/Dashboard";

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }));
vi.mock("@/api/client", async (original) => ({
  ...(await original<typeof import("@/api/client")>()),
  api,
}));

const DEFAULT_WIDGETS = [
  "watchlist",
  "portfolio",
  "market_overview",
  "alerts",
  "stock_picks",
];

function makeLayoutResponse(widgets = DEFAULT_WIDGETS, isDefault = true) {
  return {
    data: {
      widgets,
      available_widgets: DEFAULT_WIDGETS,
      is_default: isDefault,
      updated_at: isDefault ? null : "2026-12-31T02:00:00Z",
    },
  };
}

const QUOTES_DATA = {
  data: [
    {
      ticker: "BBCA",
      exchange: "IDX",
      price: "9200",
      previous_close: "9000",
      quoted_at: "2026-12-30T09:00:00Z",
      observed_at: "2026-12-30T09:05:00Z",
      source: "yahoo_finance",
      is_delayed: true,
    },
    {
      ticker: "TLKM",
      exchange: "IDX",
      price: null,
      previous_close: null,
      quoted_at: null,
      observed_at: null,
      source: null,
      is_delayed: true,
    },
  ],
};

const PORTFOLIO_DATA = {
  data: {
    id: "p1",
    name: "Default",
    base_currency: "IDR",
    holdings: [
      {
        id: "h1",
        ticker: "BBCA",
        exchange: "IDX",
        quantity: "100",
        average_price: "8500",
        input_method: "manual",
        updated_at: "2026-12-30T01:00:00Z",
      },
    ],
  },
};

const PORTFOLIO_ANALYSIS_DATA = {
  data: {
    portfolio: "Default",
    metrics: {
      total_value: "920000",
      total_cost: "850000",
      position_count: 1,
      priced_positions: 1,
      concentration_hhi: 1.0,
      concentration_reading: "highly concentrated",
      sector_concentration_hhi: 1.0,
      diversification_score: 0.0,
    },
    risk: {
      observations: 42,
      basis: "Computed from 42 daily log returns.",
      annualised_volatility: 0.18,
      max_drawdown: -0.12,
      current_drawdown: -0.04,
      var_95: null,
      expected_shortfall_95: null,
      unavailable: {
        var_95: "Needs at least 120 daily observations; only 42 available.",
      },
    },
    correlation: {},
    holdings: [
      {
        ticker: "BBCA",
        quantity: "100",
        average_price: "8500",
        last_price: "9200",
        market_value: "920000",
        valued_at_cost: false,
        data_source: "idx_trading_summary",
        latest_data_at: "2026-12-30T00:00:00Z",
        is_delayed: null,
      },
    ],
    agents: {},
    skipped: [],
    failed: [],
    disclaimer: "Not investment advice.",
  },
};

const OVERVIEW_DATA = {
  data: {
    session_date: "2026-12-30",
    source: "daily_trading_summaries",
    sector_source: "assets.sector_with_issuers_fallback",
    caveat: "End-of-session summary.",
    completeness: {
      row_count: 500,
      prior_sessions_available: 20,
      prior_window: 20,
      threshold_pct: "90",
      prior_median_row_count: "800",
      threshold_row_count: "720",
      is_incomplete: true,
      status: "incomplete_session",
    },
    coverage: { total_rows: 500, covered: 480, excluded: 20, excluded_reasons: { zero_volume: 20 } },
    breadth: {
      advancers: 210,
      decliners: 190,
      unchanged: 80,
      advancers_pct: 43.75,
      decliners_pct: 39.58,
      unchanged_pct: 16.67,
      coverage: { total_rows: 500, covered: 480, excluded: 20, excluded_reasons: { zero_volume: 20 } },
    },
    totals: {
      total_value: "5000000000000",
      value_coverage: { total_rows: 500, covered: 480, excluded: 20, excluded_reasons: {} },
      total_volume: "1000000000",
      volume_coverage: { total_rows: 500, covered: 480, excluded: 20, excluded_reasons: {} },
    },
    top_movers: {
      limit: 5,
      gainers: [
        {
          ticker: "ACES",
          name: "Aspirasi Hidup",
          sector: "Consumer",
          close: "625",
          previous_close: "600",
          change: "25",
          change_pct: "4.17",
          value: "1000000",
          volume: 10000,
        },
      ],
      losers: [
        {
          ticker: "ASII",
          name: "Astra International",
          sector: "Industrials",
          close: "4900",
          previous_close: "5000",
          change: "-100",
          change_pct: "-2.00",
          value: "2000000",
          volume: 5000,
        },
      ],
      price_change_coverage: { total_rows: 500, covered: 480, excluded: 20, excluded_reasons: {} },
      by_value: [],
      value_coverage: { total_rows: 500, covered: 480, excluded: 20, excluded_reasons: {} },
      by_volume: [],
      volume_coverage: { total_rows: 500, covered: 480, excluded: 20, excluded_reasons: {} },
    },
    sector_performance: {
      sectors: [
        {
          sector: "Financials",
          issuers_covered: 80,
          advancers: 45,
          decliners: 25,
          unchanged: 10,
          equal_weight_change_pct: "1.25",
          median_change_pct: "0.80",
          total_value: "2000000000",
          value_covered: 80,
          value_excluded: 0,
          total_volume: "5000000",
          volume_covered: 80,
        },
      ],
      coverage: { total_rows: 500, covered: 480, excluded: 20, excluded_reasons: {} },
    },
  },
};

const ALERTS_DATA = {
  data: [
    {
      id: "a1",
      ticker: "BBCA",
      kind: "level_crossed",
      direction: "up",
      message: "Price moved above resistance.",
      observed_price: "9200",
      reference_price: "9100",
      data_source: "yahoo",
      context: null,
      triggered_at: "2026-12-30T08:00:00Z",
      acknowledged_at: null,
    },
  ],
};

const PICKS_DATA = {
  data: {
    horizon: "7d",
    generated_at: "2026-12-30T11:00:00Z",
    considered: 650,
    insufficient_history: ["NEW1"],
    caveat: "A screen of conditions, not a forecast.",
    picks: [
      {
        ticker: "BMRI",
        name: "Bank Mandiri",
        sector: "Financials",
        close: "6100",
        score: 3.5,
        out_of: 4.0,
        met: [{ key: "trend", describes: "Above 50-day average", weight: 1 }],
        unmet: [],
        unevaluable: [],
        limit_proximity: null,
        data_source: "idx_trading_summary",
        latest_data_at: "2026-12-30",
        is_delayed: null,
      },
      {
        ticker: "UNVR",
        name: "Unilever Indonesia",
        sector: "Consumer",
        close: null,
        score: 2.0,
        out_of: 4.0,
        met: [],
        unmet: [],
        unevaluable: [],
        limit_proximity: null,
        data_source: null,
        latest_data_at: null,
        is_delayed: null,
      },
    ],
  },
};

function setupDefaultMocks() {
  api.GET.mockImplementation(async (path: string) => {
    switch (path) {
      case "/me/dashboard":
        return makeLayoutResponse();
      case "/monitoring/quotes":
        return QUOTES_DATA;
      case "/portfolio":
        return PORTFOLIO_DATA;
      case "/portfolio/analysis":
        return PORTFOLIO_ANALYSIS_DATA;
      case "/market-overview":
        return OVERVIEW_DATA;
      case "/alerts":
        return ALERTS_DATA;
      case "/stock-picks":
        return PICKS_DATA;
      default:
        throw new Error(`Unexpected GET ${path}`);
    }
  });
}

function renderDashboard(locale: "en" | "id" = "en") {
  localStorage.setItem("aidss.locale", locale);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/watchlist" element={<div>Full watchlist</div>} />
            <Route path="/portfolio" element={<div>Full portfolio</div>} />
            <Route path="/market-overview" element={<div>Full market overview</div>} />
            <Route path="/monitoring" element={<div>Full monitoring</div>} />
            <Route path="/picks" element={<div>Full picks</div>} />
            <Route path="/assets/:ticker" element={<div>Asset page</div>} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("Dashboard page", () => {
  it("renders all five widgets in the default spec order with links to full pages", async () => {
    setupDefaultMocks();
    renderDashboard();

    await screen.findByText("BMRI");
    const headings = screen.getAllByRole("heading", { level: 2 }).map((el) => el.textContent);
    expect(headings).toEqual([
      "Watchlist",
      "Portfolio and risk",
      "Market overview",
      "Alerts",
      "Latest stock picks",
    ]);

    expect(screen.getByRole("link", { name: /open watchlist/i })).toHaveAttribute("href", "/watchlist");
    expect(screen.getByRole("link", { name: /open portfolio/i })).toHaveAttribute("href", "/portfolio");
    expect(screen.getByRole("link", { name: /open market overview/i })).toHaveAttribute("href", "/market-overview");
    expect(screen.getByRole("link", { name: /open monitoring/i })).toHaveAttribute("href", "/monitoring");
    expect(screen.getByRole("link", { name: /open stock picks/i })).toHaveAttribute("href", "/picks");
    expect(screen.getByTestId("widget-portfolio").querySelector("dl > div > p")).toBeNull();
  });

  it("keeps an arbitrary saved widget order through reset and cancel without saving", async () => {
    const user = userEvent.setup();
    setupDefaultMocks();
    const originalGet = api.GET.getMockImplementation()!;
    api.GET.mockImplementation((path: string, ...args: unknown[]) => path === "/me/dashboard"
      ? Promise.resolve(makeLayoutResponse(["stock_picks", "market_overview", "alerts", "watchlist", "portfolio"], false))
      : originalGet(path, ...args));
    renderDashboard();
    await screen.findByText("BMRI");
    const savedOrder = ["Latest stock picks", "Market overview", "Alerts", "Watchlist", "Portfolio and risk"];
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(savedOrder);
    await user.click(screen.getByRole("button", { name: "Customize layout" }));
    const editor = within(screen.getByRole("region", { name: "Customize dashboard layout" }));
    await user.click(editor.getByRole("button", { name: "Reset to default" }));
    expect(editor.getByRole("button", { name: "Move Watchlist up" })).toBeDisabled();
    await user.click(editor.getByRole("button", { name: "Cancel" }));
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(savedOrder);
    expect(api.PUT).not.toHaveBeenCalled();
  });

  it("shows missing figures with reasons instead of zero and renders Freshness", async () => {
    setupDefaultMocks();
    renderDashboard();

    // Watchlist: TLKM has no quote yet (never Rp 0).
    const tlkmRow = (await screen.findByRole("link", { name: "TLKM" })).closest("li")!;
    expect(within(tlkmRow).getByText("No quote recorded")).toBeVisible();
    expect(within(tlkmRow).getByText("No comparison price available")).toBeVisible();
    expect(within(tlkmRow).queryByText(/Rp\s*0/)).toBeNull();
    // BBCA shows delayed status from Freshness.
    const bbcaWatch = screen.getByTestId("widget-watchlist");
    expect(within(bbcaWatch).getByText(/Delayed/i)).toBeVisible();

    // Portfolio: VaR 95% shows backend reason, never 0%.
    const portfolioCard = within(screen.getByTestId("widget-portfolio"));
    expect(await portfolioCard.findByText(/Needs at least 120 daily observations/)).toBeVisible();
    expect(portfolioCard.queryByText("0%")).toBeNull();
    expect(portfolioCard.getByText(/IDX trading summary/)).toBeVisible();

    // Market overview: incomplete session warning + Freshness + breadth counts.
    const marketCard = within(screen.getByTestId("widget-market_overview"));
    expect(await marketCard.findByText("210")).toBeVisible();
    expect(within(marketCard.getByRole("alert")).getByText("Incomplete session")).toBeVisible();
    expect(marketCard.getByText("Financials")).toBeVisible();
    expect(marketCard.getByText("ACES")).toBeVisible();
    expect(marketCard.getByText("ASII")).toBeVisible();
    expect(marketCard.getByText(/IDX trading summary/)).toBeVisible();

    // Alerts: renders alert kind + the recorded price source.
    const alertsCard = within(screen.getByTestId("widget-alerts"));
    expect(await alertsCard.findByText("Price moved above resistance.")).toBeVisible();
    expect(alertsCard.getByText(/Source: yahoo/i)).toBeVisible();

    // Stock picks: caveat + UNVR missing close shown as text, not zero.
    const picksCard = within(screen.getByTestId("widget-stock_picks"));
    expect(await picksCard.findByText("A screen of conditions, not a forecast.")).toBeVisible();
    const unvrRow = picksCard.getByRole("link", { name: "UNVR" }).closest("li")!;
    expect(within(unvrRow).getByText("No closing price recorded")).toBeVisible();
    expect(within(unvrRow).queryByText(/Rp\s*0/)).toBeNull();
  });

  it("makes no API requests for hidden widgets", async () => {
    api.GET.mockImplementation(async (path: string) => {
      if (path === "/me/dashboard") return makeLayoutResponse(["alerts", "watchlist"], false);
      if (path === "/alerts") return ALERTS_DATA;
      if (path === "/monitoring/quotes") return QUOTES_DATA;
      throw new Error(`Hidden widget requested ${path}`);
    });

    renderDashboard();

    await screen.findByText("Price moved above resistance.");
    const headings = screen.getAllByRole("heading", { level: 2 }).map((el) => el.textContent);
    expect(headings).toEqual(["Alerts", "Watchlist"]);

    const requested = api.GET.mock.calls.map(([path]) => path);
    expect(requested).toContain("/me/dashboard");
    expect(requested).toContain("/alerts");
    expect(requested).toContain("/monitoring/quotes");
    expect(requested).not.toContain("/portfolio");
    expect(requested).not.toContain("/portfolio/analysis");
    expect(requested).not.toContain("/market-overview");
    expect(requested).not.toContain("/stock-picks");
  });

  it("does not request any widget while layout is loading or failed", async () => {
    api.GET.mockImplementation(async (path: string) => {
      if (path === "/me/dashboard") return { error: { detail: "Layout unavailable" } };
      throw new Error(`Should not fetch ${path}`);
    });

    renderDashboard();
    expect(await screen.findByText("Layout unavailable")).toBeVisible();
    expect(api.GET.mock.calls.map(([path]) => path)).toEqual(["/me/dashboard"]);
  });

  it("shows empty layout guidance when all widgets are hidden and lets user restore defaults", async () => {
    api.GET.mockImplementation(async (path: string) => {
      if (path === "/me/dashboard") return makeLayoutResponse([], false);
      return QUOTES_DATA;
    });
    api.PUT.mockResolvedValue(makeLayoutResponse(DEFAULT_WIDGETS, false));

    renderDashboard();
    expect(await screen.findByText("All dashboard widgets are hidden.")).toBeVisible();
    expect(api.GET.mock.calls.map(([path]) => path)).toEqual(["/me/dashboard"]);

    fireEvent.click(screen.getByRole("button", { name: "Restore default layout" }));
    await waitFor(() =>
      expect(api.PUT).toHaveBeenCalledWith("/me/dashboard", {
        body: { widgets: DEFAULT_WIDGETS },
      }),
    );
  });

  it("announces a failed restore even when the editor is closed", async () => {
    api.GET.mockResolvedValue(makeLayoutResponse([], false));
    api.PUT.mockResolvedValue({ error: { detail: "Restore failed" } });
    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Restore default layout" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Restore failed");
    expect(screen.getByRole("button", { name: "Restore default layout" })).toHaveFocus();
  });

  it("keeps keyboard focus on the same widget across hide and show", async () => {
    const user = userEvent.setup();
    setupDefaultMocks();
    renderDashboard();
    await user.click(await screen.findByRole("button", { name: "Customize layout" }));
    screen.getByRole("button", { name: "Hide Alerts" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Show Alerts" })).toHaveFocus();
    await user.keyboard(" ");
    expect(screen.getByRole("button", { name: "Hide Alerts" })).toHaveFocus();
  });

  it("returns to the empty layout opener when Escape discards a draft", async () => {
    const user = userEvent.setup();
    api.GET.mockResolvedValue(makeLayoutResponse([], false));
    renderDashboard();
    const [, opener] = await screen.findAllByRole("button", { name: "Customize layout" });
    await user.click(opener);
    const region = screen.getByRole("region", { name: "Customize dashboard layout" });
    await user.tab();
    expect(within(region).getByRole("button", { name: "Show Watchlist" })).toHaveFocus();
    await user.keyboard("{Enter}{Escape}");
    expect(region).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(api.PUT).not.toHaveBeenCalled();
  });

  it("isolates widget errors and empty states without breaking sibling widgets", async () => {
    api.GET.mockImplementation(async (path: string) => {
      switch (path) {
        case "/me/dashboard":
          return makeLayoutResponse(["watchlist", "portfolio", "market_overview", "alerts", "stock_picks"], false);
        case "/monitoring/quotes":
          return { error: { detail: "Quotes failed" } };
        case "/portfolio":
          return { data: { id: "p1", name: "Default", base_currency: "IDR", holdings: [] } };
        case "/market-overview":
          return {
            data: {
              ...OVERVIEW_DATA.data,
              session_date: null,
              completeness: { ...OVERVIEW_DATA.data.completeness, status: "no_data", is_incomplete: null },
            },
          };
        case "/alerts":
          return { data: [] };
        case "/stock-picks":
          return { data: { ...PICKS_DATA.data, picks: [] } };
        default:
          throw new Error(`Unexpected GET ${path}`);
      }
    });

    renderDashboard();

    expect(await within(await screen.findByTestId("widget-watchlist")).findByText("Quotes failed")).toBeVisible();
    expect(await within(screen.getByTestId("widget-portfolio")).findByText("No holdings recorded yet.")).toBeVisible();
    expect(await within(screen.getByTestId("widget-market_overview")).findByText("No stored trading summaries are available yet.")).toBeVisible();
    expect(await within(screen.getByTestId("widget-alerts")).findByText("No alerts yet.")).toBeVisible();
    expect(await within(screen.getByTestId("widget-stock_picks")).findByText("No ticker meets these conditions.")).toBeVisible();
    // Empty portfolio must not trigger /portfolio/analysis.
    expect(api.GET.mock.calls.map(([path]) => path)).not.toContain("/portfolio/analysis");
  });

  it("reorders and hides widgets with keyboard-friendly up/down controls and saves to server", async () => {
    const user = userEvent.setup();
    api.GET.mockImplementation(async (path: string) => {
      switch (path) {
        case "/me/dashboard":
          return makeLayoutResponse(["watchlist", "alerts", "stock_picks"], false);
        case "/monitoring/quotes":
          return QUOTES_DATA;
        case "/alerts":
          return ALERTS_DATA;
        case "/stock-picks":
          return PICKS_DATA;
        default:
          return { data: null };
      }
    });
    api.PUT.mockResolvedValue(makeLayoutResponse(["alerts", "stock_picks", "portfolio"], false));

    renderDashboard();
    await screen.findByText("Price moved above resistance.");

    const customizeBtn = screen.getByRole("button", { name: "Customize layout" });
    await user.click(customizeBtn);

    const editor = within(screen.getByRole("region", { name: "Customize dashboard layout" }));
    expect(editor.getByRole("button", { name: "Move Watchlist up" })).toBeDisabled();
    expect(editor.getByRole("button", { name: "Move Latest stock picks down" })).toBeDisabled();

    // Move Alerts up to index 0; focus stays on Alerts' reorder control (now Down since Up is disabled).
    const moveAlertsUp = editor.getByRole("button", { name: "Move Alerts up" });
    await user.click(moveAlertsUp);
    expect(editor.getByRole("button", { name: "Move Alerts down" })).toHaveFocus();

    // Hide Watchlist and show Portfolio.
    await user.click(editor.getByRole("button", { name: "Hide Watchlist" }));
    await user.click(editor.getByRole("button", { name: "Show Portfolio and risk" }));

    await user.click(editor.getByRole("button", { name: "Save layout" }));
    await waitFor(() =>
      expect(api.PUT).toHaveBeenCalledWith("/me/dashboard", {
        body: { widgets: ["alerts", "stock_picks", "portfolio"] },
      }),
    );

    expect(await screen.findByText("Dashboard layout saved.")).toBeVisible();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((el) => el.textContent);
    expect(headings).toEqual(["Alerts", "Latest stock picks", "Portfolio and risk"]);
  });

  it("keeps the draft open when saving fails and discards edits on cancel", async () => {
    const user = userEvent.setup();
    setupDefaultMocks();
    let failSave!: () => void;
    api.PUT.mockReturnValue(new Promise((resolve) => {
      failSave = () => resolve({ error: { detail: "Save failed" } });
    }));

    renderDashboard();
    await screen.findByText("BMRI");

    await user.click(screen.getByRole("button", { name: "Customize layout" }));
    const editor = within(screen.getByRole("region", { name: "Customize dashboard layout" }));
    await user.click(editor.getByRole("button", { name: "Hide Alerts" }));
    const save = editor.getByRole("button", { name: "Save layout" });
    await user.click(save);
    await waitFor(() => expect(save).toBeDisabled());
    // Chrome blurs a focused button when it becomes disabled; jsdom does not.
    save.blur();
    failSave();
    expect(await editor.findByText("Save failed")).toBeVisible();
    expect(save).toHaveFocus();
    expect(editor.getByRole("button", { name: "Show Alerts" })).toBeVisible();

    await user.click(editor.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("region", { name: "Customize dashboard layout" })).toBeNull();
    expect(screen.getByTestId("widget-alerts")).toBeVisible();
  });

  it("uses complete id and en copy with no em dashes in dashboard keys", () => {
    const idDash = Object.entries(locales.id).filter(([k]) => k === "nav.dashboard" || k.startsWith("dashboard."));
    const enDash = Object.entries(locales.en).filter(([k]) => k === "nav.dashboard" || k.startsWith("dashboard."));
    expect(idDash.length).toBeGreaterThan(15);
    expect(idDash.map(([k]) => k).sort()).toEqual(enDash.map(([k]) => k).sort());
    for (const [key, value] of [...idDash, ...enDash]) {
      expect(value.includes("\u2014"), `${key} contains an em dash`).toBe(false);
    }
  });
});
