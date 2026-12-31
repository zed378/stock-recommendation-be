import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { components } from "@/api/schema";
import { I18nProvider } from "@/i18n";
import { Portfolio } from "@/pages/Portfolio";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/api/client", async (original) => ({ ...(await original<typeof import("@/api/client")>()), api }));

const holdings = [
  { ticker: "BBCA", quantity: "100", average_price: "9000" },
  { ticker: "TLKM", quantity: "500", average_price: "1800" },
].map((holding) => ({
  ...holding, id: holding.ticker, exchange: "IDX", input_method: "manual" as const,
  updated_at: "2026-12-30T00:00:00Z",
}));
const portfolio = { id: "default", name: "Default", base_currency: "IDR", holdings };
const metrics = {
  total_value: "2000000", total_cost: "1800000", position_count: 2, priced_positions: 2,
  weights: { BBCA: 0.5, TLKM: 0.5 }, sector_weights: { Banks: 0.5, Telecom: 0.5 },
  concentration_hhi: 0.5, sector_concentration_hhi: 0.5, diversification_score: 23.14,
  largest_position: { ticker: "BBCA", weight: 0.5 }, unrealised_pnl: "200000",
  unrealised_pnl_pct: 0.111111, concentration_reading: "highly concentrated",
};
const basis = (count: number) =>
  `All figures are historical: they describe observed behaviour over ${count} periods, not a forecast.`;
const risk = {
  observations: 180, annualised_volatility: 0.215, max_drawdown: -0.18, current_drawdown: 0,
  var_95: -0.0315, expected_shortfall_95: -0.042, downside_deviation: 0.14,
  best_day: 0.053, worst_day: -0.06, unavailable: {}, basis: basis(180),
};
const analysis = {
  portfolio: "Default", metrics, risk,
  correlation: {
    available: true, observations: 180, average_pairwise: -0.375,
    matrix: { BBCA: { BBCA: 1, TLKM: -0.375 }, TLKM: { BBCA: -0.375, TLKM: 1 } },
  },
  holdings: holdings.map(({ ticker, quantity, average_price }, i) => ({
    ticker, quantity, average_price, sector: i ? "Telecom" : "Banks", weight: 0.5,
    last_price: i ? "2000" : "10000", market_value: "1000000", valued_at_cost: false,
  })),
  agents: {}, skipped: [], failed: [], disclaimer: "Computed from holdings you entered yourself.",
} satisfies components["schemas"]["PortfolioAnalysisResponse"];

const simulated = {
  changes: [
    { ticker: "BBCA", action: "resize", from: "100", to: "150.25" },
    { ticker: "TLKM", action: "remove", from: "500", to: "0" },
  ],
  before: { portfolio: metrics, risk },
  after: {
    portfolio: {
      ...metrics, total_value: "1502500", total_cost: "1352250", position_count: 1, priced_positions: 1,
      weights: { BBCA: 1 }, sector_weights: { Banks: 1 }, largest_position: { ticker: "BBCA", weight: 1 },
      concentration_hhi: 1, sector_concentration_hhi: 1, diversification_score: 0, unrealised_pnl: "150250",
    },
    risk: { ...risk, observations: 240, basis: basis(240), annualised_volatility: 0.2593, max_drawdown: -0.211 },
  },
  deltas: {
    total_value: "-497500", position_count: -1, concentration_hhi: 0.5, sector_concentration_hhi: 0.5,
    diversification_score: -23.137821, annualised_volatility: 0.0443, max_drawdown: -0.031,
  },
  correlation_after: { available: false, reason: "at least two assets with overlapping price history are required", matrix: {} },
  note: "A hypothetical comparison only. Nothing was changed, and this platform cannot place an order.",
  disclaimer: analysis.disclaimer,
} satisfies components["schemas"]["SimulationResponse"];

function openPortfolio(result: components["schemas"]["PortfolioAnalysisResponse"] = analysis, locale = "en") {
  localStorage.setItem("aidss.locale", locale);
  api.GET.mockImplementation(async (path: string) => {
    if (path === "/portfolio") return { data: portfolio };
    if (path === "/portfolio/analysis") return { data: result };
    throw new Error(path);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter><Portfolio /></MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

afterEach(() => {
  cleanup();
  localStorage.removeItem("aidss.locale");
  vi.resetAllMocks();
});

describe("Portfolio risk", () => {
  it("distinguishes holding edits from the prices used to value each position", async () => {
    const priceTime = "2026-12-18T08:00:00Z";
    openPortfolio({ ...analysis, holdings: [
      { ...analysis.holdings[0], data_source: "holding-feed", latest_data_at: priceTime },
      analysis.holdings[1],
    ] });
    expect(await screen.findByText("Source: holding-feed")).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Remove" })).toBeInTheDocument();
    const first = screen.getByRole("link", { name: "BBCA" }).closest("tr")!;
    expect(within(first).getByRole("button", { name: /BBCA/ })).toHaveClass("whitespace-nowrap");
    expect(first).toHaveTextContent("Source: Manual entry");
    expect(first).toHaveTextContent("Holding updated:");
    expect(first.querySelector(`time[datetime="${priceTime}"]`)).toBeVisible();
    const second = screen.getByRole("link", { name: "TLKM" }).closest("tr")!;
    expect(second).toHaveTextContent("Source: Unknown");
    expect(second).toHaveTextContent("Price time: Unknown");
    expect(second).not.toHaveTextContent("holding-feed");
  });

  it("reads historical risk without running a model and associates every signed figure with its sample", async () => {
    openPortfolio();
    const table = await screen.findByRole("table", { name: "Historical risk" });
    expect(api.POST).not.toHaveBeenCalled();
    expect(screen.getByText(risk.basis)).toBeVisible();
    for (const [label, value] of [
      ["Annualised volatility", "21.50%"], ["Maximum drawdown", "-18.00%"],
      ["Current drawdown", "0.00%"], ["VaR 95%", "-3.15%"], ["Expected Shortfall 95%", "-4.20%"],
    ]) {
      const row = within(table).getByRole("row", { name: new RegExp(label) });
      expect(row).toHaveTextContent(value);
      expect(row).toHaveTextContent("180 observations");
      expect(row).toHaveAccessibleDescription(risk.basis);
    }
    expect(screen.getByText("Diversification score")).toBeVisible();
    expect(screen.getByText("23.14")).toBeVisible();
    expect(screen.queryByText(/concentration_hhi|concentration hhi|annualised_volatility/)).toBeNull();
    const matrix = screen.getByRole("table", { name: "Daily return correlation" });
    expect(matrix).toHaveClass("whitespace-nowrap");
    expect(matrix.parentElement).toHaveAttribute("tabindex", "0");
    expect(matrix.parentElement).toHaveClass("overflow-x-auto");
    expect(within(matrix).getByRole("columnheader", { name: "TLKM" })).toBeVisible();
    const row = within(matrix).getByRole("rowheader", { name: "BBCA" }).closest("tr")!;
    expect(within(row).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["1.000", "-0.375"]);
    expect(screen.queryByText(/at cost/i)).toBeNull();
  });

  it("uses the backend's tail reason for both missing tail figures and preserves the correlation reason", async () => {
    const reason = "21 observations; at least 120 are needed before a 5% tail contains enough days to mean anything";
    const correlationReason = "only 21 overlapping observations; at least 30 are needed for a meaningful correlation";
    openPortfolio({
      ...analysis,
      risk: { ...risk, observations: 21, basis: basis(21), var_95: null, expected_shortfall_95: null,
        unavailable: { var_95: reason } },
      correlation: { available: false, matrix: {}, reason: correlationReason },
    });
    const table = await screen.findByRole("table", { name: "Historical risk" });
    for (const label of [/VaR 95%/, /Expected Shortfall 95%/]) {
      const row = within(table).getByRole("row", { name: label });
      expect(row).toHaveTextContent(reason);
      expect(row).not.toHaveTextContent("0.00%");
    }
    expect(screen.getByText(correlationReason)).toBeVisible();
    expect(screen.queryByRole("table", { name: "Daily return correlation" })).toBeNull();
  });

  it("identifies a holding valued at cost and explains missing profit and partial risk coverage", async () => {
    const coverage = "1 of 2 holdings had no usable price history and are excluded; the figures describe the remainder";
    openPortfolio({
      ...analysis,
      holdings: [analysis.holdings[0], { ...analysis.holdings[1], last_price: null,
        market_value: "900000", valued_at_cost: true }],
      metrics: { ...metrics, priced_positions: 1, total_value: "1900000", unrealised_pnl: null, unrealised_pnl_pct: null },
      risk: { ...risk, unavailable: { coverage } },
      correlation: { available: false, matrix: {}, reason: "at least two assets with overlapping price history are required" },
    });
    expect(await screen.findByText(coverage)).toBeVisible();
    const row = screen.getByRole("link", { name: "TLKM" }).closest("tr")!;
    expect(row).toHaveTextContent(/Unpriced/);
    expect(row).toHaveTextContent(/at cost/i);
    expect(row).toHaveTextContent("Rp 900,000");
    const profit = screen.getByText("Unrealised profit / loss").closest("div")!;
    expect(profit).toHaveTextContent(/missing .*price/i);
    expect(profit).not.toHaveTextContent("Rp 0");
  });

  it("keeps the all-metrics reason and a genuine zero observation count in Indonesian", async () => {
    const reason = "no overlapping price history across the holdings";
    openPortfolio({ ...analysis, risk: {
      observations: 0, basis: basis(0), annualised_volatility: null, max_drawdown: null,
      current_drawdown: null, var_95: null, expected_shortfall_95: null, downside_deviation: null,
      best_day: null, worst_day: null, unavailable: { all: reason },
    } }, "id");
    const table = await screen.findByRole("table", { name: "Risiko historis" });
    const row = within(table).getByRole("row", { name: /Volatilitas tahunan/ });
    expect(row).toHaveTextContent("0 observasi");
    expect(row).toHaveTextContent(reason);
    expect(table).not.toHaveTextContent("0,00%");
    expect(screen.getByText("Skor diversifikasi")).toBeVisible();
  });

  it("distinguishes a missing coefficient from zero and uses a metric's own reason first", async () => {
    openPortfolio({
      ...analysis,
      risk: { ...risk, current_drawdown: null, unavailable: { current_drawdown: "No curve for this period" } },
      correlation: { ...analysis.correlation, average_pairwise: null,
        matrix: { BBCA: { BBCA: 1, TLKM: null }, TLKM: { BBCA: null, TLKM: null } } },
    });
    const row = await screen.findByRole("row", { name: /Current drawdown/ });
    expect(row).toHaveTextContent("No curve for this period");
    const matrix = screen.getByRole("table", { name: "Daily return correlation" });
    expect(matrix).not.toHaveTextContent("0.000");
    expect(within(matrix).getAllByText(/Unavailable/)).toHaveLength(3);
  });

  it("shows a missing valuation alongside available risk without claiming the allocation changed", async () => {
    openPortfolio({
      ...analysis,
      holdings: [{ ticker: "BBCA", market_value: null }, { ...analysis.holdings[1], quantity: "500.00000000" }],
      risk: { observations: 1, basis: basis(1), unavailable: { var_95: "1 observation is insufficient" } },
    });
    const row = await screen.findByRole("row", { name: /Annualised volatility/ });
    expect(within(row).getByText("1 observation")).toBeVisible();
    expect(row).toHaveTextContent("Unavailable");
    expect(row).not.toHaveTextContent("0.00%");
    expect(screen.getByRole("link", { name: "BBCA" }).closest("tr")).toHaveTextContent("Unavailable");
    expect(screen.queryByText(/holdings changed/i)).toBeNull();
  });

  it("retries a failed read without a model and flags old figures when an explicit run fails", async () => {
    api.GET.mockResolvedValueOnce({ data: portfolio }).mockResolvedValueOnce({ error: { detail: "Read failed" } });
    const user = openPortfolio();
    expect(await screen.findByText(/Read failed/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(risk.basis)).toBeVisible();
    expect(api.POST).not.toHaveBeenCalled();
    api.POST.mockResolvedValueOnce({ error: { detail: "Run failed" } });
    await user.click(screen.getByRole("button", { name: "Analyse portfolio" }));
    expect(await screen.findByText(/Run failed/)).toBeVisible();
    expect(screen.getByText(/previous analysis/i)).toBeVisible();
    expect(screen.getByText(risk.basis)).toBeVisible();
    api.POST.mockResolvedValueOnce({ data: { ...analysis, risk: { ...risk, current_drawdown: -0.077 } } });
    await user.click(screen.getByRole("button", { name: "Analyse portfolio" }));
    expect(await screen.findByText("-7.70%")).toBeVisible();
    expect(screen.queryByText(/previous analysis/i)).toBeNull();
  });

  it("keeps the saved allocation when an earlier portfolio read finishes late", async () => {
    let finish!: (value: unknown) => void;
    api.GET.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    api.POST.mockResolvedValueOnce({ data: portfolio });
    const user = openPortfolio();
    await user.type(screen.getByLabelText("Ticker"), "TLKM");
    await user.type(screen.getByLabelText("Quantity"), "500");
    await user.type(screen.getByLabelText("Average price"), "1800");
    await user.click(screen.getByRole("button", { name: "Add holding" }));
    expect(await screen.findByRole("link", { name: "TLKM" })).toBeVisible();
    await act(async () => finish({ data: { ...portfolio, holdings: [] } }));
    expect(screen.getByRole("link", { name: "TLKM" })).toBeVisible();
    expect(await screen.findByText(risk.basis)).toBeVisible();
  });

  it("withholds figures based on a different quantity and lets the user reload both reads", async () => {
    api.GET.mockResolvedValueOnce({ data: portfolio }).mockResolvedValueOnce({ data: {
      ...analysis, holdings: [{ ...analysis.holdings[0], quantity: "150" }, analysis.holdings[1]],
    } });
    const user = openPortfolio();
    expect(await screen.findByText(/holdings changed/i)).toBeVisible();
    expect(screen.queryByText(risk.basis)).toBeNull();
    expect(screen.queryByRole("button", { name: "Run simulation" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(risk.basis)).toBeVisible();
    expect(api.GET.mock.calls.filter(([path]) => path === "/portfolio")).toHaveLength(2);
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("skips the analysis and simulation for an empty portfolio", async () => {
    api.GET.mockResolvedValueOnce({ data: { ...portfolio, holdings: [] } });
    openPortfolio();
    expect(await screen.findByText("No holdings recorded yet.")).toBeVisible();
    expect(api.GET).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Run simulation" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Analyse portfolio" })).toBeNull();
  });
});

describe("Portfolio simulation", () => {
  it("submits absolute decimal strings by keyboard and compares the server's before, after and deltas", async () => {
    api.POST.mockResolvedValueOnce({ data: simulated });
    const user = openPortfolio();
    const bbca = await screen.findByLabelText("Target quantity for BBCA");
    await user.type(bbca, "150.25");
    await user.tab();
    expect(screen.getByLabelText("Target quantity for TLKM")).toHaveFocus();
    await user.keyboard("0{Enter}");
    const table = await screen.findByRole("table", { name: "Simulation results" });
    expect(api.POST.mock.calls).toEqual([["/portfolio/simulate", {
      body: { changes: [{ ticker: "BBCA", quantity: "150.25" }, { ticker: "TLKM", quantity: "0" }] },
    }]]);
    expect(api.DELETE).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "What-if simulation" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 3, name: "Simulation results" })).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText(/saved holdings stay unchanged/i)).toBeVisible();
    for (const name of ["Before", "After", "Change"]) {
      expect(within(table).getByRole("columnheader", { name })).toBeVisible();
    }
    for (const [name, before, after, delta] of [
      ["Total value", "Rp 2,000,000", "Rp 1,502,500", "-Rp 497,500"],
      ["Positions", "2", "1", "-1"],
      ["Diversification score", "23.14", "0.00", "-23.137821"],
      ["Position concentration", "0.5000", "1.0000", "+0.5000"],
      ["Sector concentration", "0.5000", "1.0000", "+0.5000"],
      ["Annualised volatility", "21.50%", "25.93%", "+4.43 pp"],
      ["Maximum drawdown", "-18.00%", "-21.10%", "-3.10 pp"],
    ]) {
      const row = within(table).getByRole("row", { name: new RegExp(name) });
      const cells = within(row).getAllByRole("cell");
      expect(cells[0]).toHaveTextContent(before);
      expect(cells[1]).toHaveTextContent(after);
      expect(cells[2]).toHaveTextContent(delta);
    }
    const volatility = within(table).getByRole("row", { name: /Annualised volatility/ });
    expect(volatility).toHaveTextContent("180 observations");
    expect(volatility).toHaveTextContent("240 observations");
    expect(screen.getByText(basis(240))).toBeVisible();
    expect(within(table).getByRole("row", { name: /VaR 95%/ })).toHaveTextContent(/Change not provided/);
    expect(screen.getByText(simulated.correlation_after.reason)).toBeVisible();
    expect(screen.getByRole("link", { name: "TLKM" })).toBeVisible();
    await user.clear(bbca);
    expect(screen.queryByRole("table", { name: "Simulation results" })).toBeNull();
    expect(screen.getByText(/targets changed/i)).toBeVisible();
  });

  it("rejects an empty change set and an empty portfolio, then omits blank targets and surfaces API errors", async () => {
    api.POST.mockResolvedValueOnce({ error: { detail: "Simulation rejected" } });
    const user = openPortfolio();
    const run = await screen.findByRole("button", { name: "Run simulation" });
    await user.click(run);
    expect(screen.getByRole("alert")).toHaveTextContent(/at least one target/i);
    await user.type(screen.getByLabelText("Target quantity for TLKM"), "0");
    await user.type(screen.getByLabelText("Target quantity for BBCA"), "0");
    await user.click(run);
    expect(screen.getByRole("alert")).toHaveTextContent(/keep at least one holding/i);
    expect(api.POST).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText("Target quantity for BBCA"));
    await user.click(run);
    expect(await screen.findByText(/Simulation rejected/)).toBeVisible();
    expect(api.POST).toHaveBeenCalledWith("/portfolio/simulate", {
      body: { changes: [{ ticker: "TLKM", quantity: "0" }] },
    });
    expect(screen.queryByRole("table", { name: "Simulation results" })).toBeNull();
  });

  it("shows progress and keeps missing risk values and deltas distinct from zero", async () => {
    const reason = "no overlapping price history across the holdings";
    let finish!: (value: unknown) => void;
    api.POST.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const user = openPortfolio();
    await user.type(await screen.findByLabelText("Target quantity for BBCA"), "150.25");
    await user.type(screen.getByLabelText("Target quantity for TLKM"), "0");
    await user.click(screen.getByRole("button", { name: "Run simulation" }));
    expect(await screen.findByRole("button", { name: "Simulating…" })).toBeDisabled();
    finish({ data: {
      ...simulated,
      after: { ...simulated.after, risk: {
        observations: 0, basis: basis(0), annualised_volatility: null, max_drawdown: null,
        current_drawdown: null, var_95: null, expected_shortfall_95: null, unavailable: { all: reason },
      } },
      deltas: { ...simulated.deltas, annualised_volatility: null, max_drawdown: null },
    } });
    const table = await screen.findByRole("table", { name: "Simulation results" });
    const row = within(table).getByRole("row", { name: /Maximum drawdown/ });
    const cells = within(row).getAllByRole("cell");
    expect(cells[1]).toHaveTextContent(reason);
    expect(cells[2]).toHaveTextContent(/unavailable/i);
    expect(cells[2]).not.toHaveTextContent("0.00");
  });

  it("keeps the targets but retires the comparison when the analysis is refreshed", async () => {
    api.POST.mockResolvedValueOnce({ data: simulated }).mockResolvedValueOnce({ data: {
      ...analysis, risk: { ...risk, current_drawdown: -0.0123 },
    } });
    const user = openPortfolio();
    const bbca = await screen.findByLabelText("Target quantity for BBCA");
    await user.type(bbca, "150.25");
    await user.type(screen.getByLabelText("Target quantity for TLKM"), "0{Enter}");
    expect(await screen.findByRole("table", { name: "Simulation results" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Analyse portfolio" }));
    expect(await screen.findByText("-1.23%")).toBeVisible();
    expect(screen.queryByRole("table", { name: "Simulation results" })).toBeNull();
    expect(screen.getByLabelText("Target quantity for BBCA")).toHaveValue(150.25);
    expect(screen.getByText(/analysis refreshed/i)).toBeVisible();
  });

  it("keeps small nonzero money deltas distinct from zero", async () => {
    api.POST.mockResolvedValueOnce({ data: {
      ...simulated, deltas: { ...simulated.deltas, total_value: "1E-21" },
    } });
    const user = openPortfolio();
    await user.type(await screen.findByLabelText("Target quantity for BBCA"), "100.0000000000000000000000001{Enter}");
    const table = await screen.findByRole("table", { name: "Simulation results" });
    const row = within(table).getByRole("row", { name: /Total value/ });
    expect(within(row).getAllByRole("cell")[2]).toHaveTextContent("+Rp 1E-21");
    expect(api.POST.mock.calls[0][1].body.changes[0].quantity).toBe("100.0000000000000000000000001");
  });
});
