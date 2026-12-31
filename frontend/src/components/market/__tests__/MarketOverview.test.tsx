import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nContext, type I18n } from "@/i18n/context";
import { locales, type Locale, type MessageKey } from "@/i18n/messages";
import { MarketOverview } from "@/pages/MarketOverview";
import {
  decimalSign,
  formatCompactCount,
  formatSignedPct,
  moverDirection,
  type MarketOverviewData,
} from "@/components/market/format";

const apiGetMock = vi.fn();

vi.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => apiGetMock(...args),
  },
  errorMessage: (error: unknown, fallback: string) =>
    typeof error === "string"
      ? error
      : error && typeof error === "object" && "detail" in error && typeof error.detail === "string"
        ? error.detail
        : fallback,
}));

function makeI18n(locale: Locale = "en"): I18n {
  const tag = locale === "id" ? "id-ID" : "en-US";
  const dict = locales[locale];
  const n = (raw: number | string | null | undefined, digits = 2) => {
    if (raw === null || raw === undefined || raw === "") return "—";
    const parsed = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(parsed)) return "—";
    return parsed.toLocaleString(tag, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  };
  return {
    locale,
    setLocale: () => {},
    t: (key: MessageKey, values?: Record<string, string | number>) => {
      const template = dict[key] ?? key;
      if (!values) return template;
      return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in values ? String(values[name]) : match,
      );
    },
    n,
    money: (raw) => {
      if (raw === null || raw === undefined || raw === "") return "—";
      const parsed = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(parsed)) return "—";
      const abs = Math.abs(parsed);
      if (abs >= 1e12) return `Rp ${n(parsed / 1e12, 2)} T`;
      if (abs >= 1e9) return `Rp ${n(parsed / 1e9, 2)} ${locale === "id" ? "M" : "B"}`;
      if (abs >= 1e6) return `Rp ${n(parsed / 1e6, 2)} ${locale === "id" ? "jt" : "M"}`;
      return `Rp ${n(parsed, abs < 100 ? 2 : 0)}`;
    },
    pct: (raw, digits = 2) => {
      if (raw === null || raw === undefined || raw === "") return "—";
      const parsed = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(parsed)) return "—";
      return `${n(parsed * 100, digits)}%`;
    },
    date: (raw) => {
      if (!raw) return "—";
      const parsed = raw instanceof Date ? raw : new Date(raw);
      if (Number.isNaN(parsed.getTime())) return "—";
      return parsed.toLocaleDateString(tag, {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    },
    dateTime: (raw) => String(raw ?? ""),
  };
}

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{`${loc.pathname}${loc.search}`}</div>;
}

function renderPage(initialEntry = "/market-overview", locale: Locale = "en") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <I18nContext.Provider value={makeI18n(locale)}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route
              path="/market-overview"
              element={
                <>
                  <MarketOverview />
                  <LocationProbe />
                </>
              }
            />
            <Route path="/assets/:ticker" element={<div>Asset page</div>} />
          </Routes>
        </MemoryRouter>
      </I18nContext.Provider>
    </QueryClientProvider>,
  );
}

const FULL_OVERVIEW: MarketOverviewData = {
  session_date: "2026-08-21",
  source: "daily_trading_summaries",
  sector_source: "assets.sector_with_issuers_fallback",
  completeness: {
    row_count: 10,
    prior_sessions_available: 20,
    prior_window: 20,
    threshold_pct: "90",
    prior_median_row_count: "10.0",
    threshold_row_count: "9.0",
    is_incomplete: false,
    status: "complete",
  },
  coverage: {
    total_rows: 10,
    covered: 7,
    excluded: 3,
    excluded_reasons: {
      missing_close: 1,
      zero_volume: 2,
    },
  },
  breadth: {
    advancers: 3,
    decliners: 3,
    unchanged: 1,
    advancers_pct: "42.86",
    decliners_pct: "42.86",
    unchanged_pct: "14.29",
    coverage: {
      total_rows: 10,
      covered: 7,
      excluded: 3,
      excluded_reasons: {
        missing_close: 1,
        zero_volume: 2,
      },
    },
  },
  totals: {
    total_value: "12500000000",
    value_coverage: {
      total_rows: 10,
      covered: 6,
      excluded: 4,
      excluded_reasons: {
        missing_value: 2,
        zero_volume: 2,
      },
    },
    total_volume: "50000000",
    volume_coverage: {
      total_rows: 10,
      covered: 8,
      excluded: 2,
      excluded_reasons: {
        zero_volume: 2,
      },
    },
  },
  top_movers: {
    limit: 10,
    gainers: [
      {
        ticker: "UPCO",
        name: "PT Up Example Tbk",
        sector: "Financials",
        close: "1100",
        previous_close: "1000",
        change: "100",
        change_pct: "10.00",
        volume: "1000000",
        value: "1100000000",
      },
    ],
    losers: [
      {
        ticker: "TINY",
        name: "PT Tiny Drop Tbk",
        sector: "Energy",
        close: "99999",
        previous_close: "100000",
        change: "-1",
        change_pct: "0.00",
        volume: "10",
        value: "999990",
      },
    ],
    price_change_coverage: {
      total_rows: 10,
      covered: 7,
      excluded: 3,
      excluded_reasons: {
        missing_close: 1,
        zero_volume: 2,
      },
    },
    by_value: [
      {
        ticker: "VALU",
        name: "PT Value Leader Tbk",
        sector: "Financials",
        close: "2000",
        previous_close: "2000",
        change: "0",
        change_pct: "0.00",
        volume: "500000",
        value: "9000000000",
      },
    ],
    value_coverage: {
      total_rows: 10,
      covered: 6,
      excluded: 4,
      excluded_reasons: {
        missing_value: 2,
        zero_volume: 2,
      },
    },
    by_volume: [
      {
        ticker: "VOLX",
        name: "PT Partial Row Tbk",
        sector: null,
        close: null,
        previous_close: "500",
        change: null,
        change_pct: null,
        volume: "25000000",
        value: null,
      },
    ],
    volume_coverage: {
      total_rows: 10,
      covered: 8,
      excluded: 2,
      excluded_reasons: {
        zero_volume: 2,
      },
    },
  },
  sector_performance: {
    sectors: [
      {
        sector: "Financials",
        issuers_covered: 4,
        advancers: 3,
        decliners: 0,
        unchanged: 1,
        equal_weight_change_pct: "4.50",
        median_change_pct: "3.25",
        total_value: "11000000000",
        value_covered: 3,
        value_excluded: 1,
        total_volume: "20000000",
        volume_covered: 4,
      },
      {
        sector: "Energy",
        issuers_covered: 2,
        advancers: 0,
        decliners: 2,
        unchanged: 0,
        equal_weight_change_pct: "-2.10",
        median_change_pct: "-2.10",
        total_value: null,
        value_covered: 0,
        value_excluded: 2,
        total_volume: null,
        volume_covered: 0,
      },
    ],
    coverage: {
      total_rows: 10,
      covered: 6,
      excluded: 4,
      excluded_reasons: {
        missing_close: 1,
        missing_sector: 1,
        zero_volume: 2,
      },
    },
  },
  caveat:
    "End-of-session aggregates computed from stored exchange trading summaries (daily_trading_summaries). Figures are descriptive observations for the stated session date, not an index, not real-time quotes, and not investment advice.",
};

beforeEach(() => {
  apiGetMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("market overview formatting helpers", () => {
  it("reads exact decimal signs without floating-point coercion", () => {
    expect(decimalSign("10.00")).toBe(1);
    expect(decimalSign("-0.00001")).toBe(-1);
    expect(decimalSign("-0.00")).toBe(0);
    expect(decimalSign("0")).toBe(0);
    expect(decimalSign(null)).toBeNull();
    expect(decimalSign("NaN")).toBeNull();
  });

  it("uses unrounded change before rounded change_pct for mover direction", () => {
    expect(
      moverDirection({
        ticker: "TINY",
        change: "-1",
        change_pct: "0.00",
      }),
    ).toBe(-1);
    expect(
      moverDirection({
        ticker: "FLAT",
        change: "0",
        change_pct: "0.00",
      }),
    ).toBe(0);
    expect(
      moverDirection({
        ticker: "FALLBACK",
        change: null,
        change_pct: "1.25",
      }),
    ).toBe(1);
  });

  it("formats signed percentages and compact volumes without returning zero for missing values", () => {
    const i18n = makeI18n("en");
    expect(formatSignedPct("10.00", 1, i18n.n)).toBe("+10.00%");
    expect(formatSignedPct("-2.10", -1, i18n.n)).toBe("-2.10%");
    expect(formatSignedPct("0.00", -1, i18n.n)).toBe("0.00%");
    expect(formatSignedPct("0.00", 0, i18n.n)).toBe("0.00%");
    expect(formatSignedPct(null, null, i18n.n)).toBeNull();

    expect(formatCompactCount("50000000", "en", i18n.n)).toBe("50.00 M");
    expect(formatCompactCount("50000000", "id", makeI18n("id").n)).toBe("50,00 jt");
    expect(formatCompactCount("1500", "en", i18n.n)).toBe("1,500");
    expect(formatCompactCount(null, "en", i18n.n)).toBeNull();
  });
});

describe("MarketOverview page", () => {
  it("shows a loading state while fetching the overview", () => {
    apiGetMock.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByText(/loading market overview/i)).toBeInTheDocument();
  });

  it("shows an error state and retries on click", async () => {
    apiGetMock
      .mockResolvedValueOnce({ data: undefined, error: { detail: "Backend unavailable" } })
      .mockResolvedValueOnce({ data: FULL_OVERVIEW, error: undefined });

    renderPage();
    expect(await screen.findByText("Backend unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Market breadth" })).toBeInTheDocument();
  });

  it("shows an empty state when no stored trading summaries exist", async () => {
    const empty: MarketOverviewData = {
      ...FULL_OVERVIEW,
      session_date: null,
      completeness: {
        row_count: 0,
        prior_sessions_available: 0,
        prior_window: 20,
        threshold_pct: "90",
        prior_median_row_count: null,
        threshold_row_count: null,
        is_incomplete: null,
        status: "no_data",
      },
      coverage: { total_rows: 0, covered: 0, excluded: 0, excluded_reasons: {} },
      breadth: {
        advancers: null,
        decliners: null,
        unchanged: null,
        advancers_pct: null,
        decliners_pct: null,
        unchanged_pct: null,
        coverage: { total_rows: 0, covered: 0, excluded: 0, excluded_reasons: {} },
      },
      totals: {
        total_value: null,
        value_coverage: { total_rows: 0, covered: 0, excluded: 0, excluded_reasons: {} },
        total_volume: null,
        volume_coverage: { total_rows: 0, covered: 0, excluded: 0, excluded_reasons: {} },
      },
      top_movers: {
        limit: 10,
        gainers: [],
        losers: [],
        price_change_coverage: { total_rows: 0, covered: 0, excluded: 0, excluded_reasons: {} },
        by_value: [],
        value_coverage: { total_rows: 0, covered: 0, excluded: 0, excluded_reasons: {} },
        by_volume: [],
        volume_coverage: { total_rows: 0, covered: 0, excluded: 0, excluded_reasons: {} },
      },
      sector_performance: {
        sectors: [],
        coverage: { total_rows: 0, covered: 0, excluded: 0, excluded_reasons: {} },
      },
    };
    apiGetMock.mockResolvedValue({ data: empty, error: undefined });

    renderPage();
    expect(await screen.findByText(/no stored trading summaries/i)).toBeInTheDocument();
  });

  it("shows an empty state with reset action when a chosen session date has no data", async () => {
    const noDateData: MarketOverviewData = {
      ...FULL_OVERVIEW,
      session_date: "2026-01-01",
      completeness: {
        ...FULL_OVERVIEW.completeness,
        row_count: 0,
        is_incomplete: null,
        prior_median_row_count: null,
        threshold_row_count: null,
        status: "no_data",
      },
    };
    apiGetMock.mockResolvedValueOnce({ data: noDateData, error: undefined });
    apiGetMock.mockResolvedValueOnce({ data: FULL_OVERVIEW, error: undefined });

    renderPage("/market-overview?session_date=2026-01-01");
    expect(await screen.findByText(/no stored trading summaries were found for/i)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /latest session/i })[0]);
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/market-overview"));
    expect(screen.getByTestId("location").textContent).not.toContain("session_date=2026-01-01");
  });

  it("renders all four sections with date, coverage, exclusions, completeness, and no forbidden copy", async () => {
    apiGetMock.mockResolvedValue({ data: FULL_OVERVIEW, error: undefined });
    const { container } = renderPage();

    const breadth = await screen.findByRole("region", { name: "Market breadth" });
    expect(breadth.querySelector("dl > div > p")).toBeNull();
    const totals = screen.getByRole("region", { name: "Session totals" });
    const movers = screen.getByRole("region", { name: "Top movers" });
    const sectors = screen.getByRole("region", { name: "Sector performance" });

    for (const section of [breadth, totals, movers, sectors]) {
      expect(section.textContent).toMatch(/Aug 21, 2026/);
      expect(section.textContent).toMatch(/Complete/);
      expect(section.textContent).toMatch(/excluded/i);
    }

    expect(breadth.textContent).toContain("7 of 10");
    expect(breadth.textContent).toContain("Missing close: 1");
    expect(breadth.textContent).toContain("Zero volume: 2");
    expect(breadth.textContent).toContain("Advancers");
    expect(breadth.textContent).toContain("Decliners");
    expect(breadth.textContent).toContain("Unchanged");

    expect(totals.textContent).toContain("Rp 12.50 B");
    expect(totals.textContent).toContain("6 of 10");
    expect(totals.textContent).toContain("50.00 M");
    expect(totals.textContent).toContain("8 of 10");

    expect(sectors.textContent).toContain("6 of 10");
    expect(sectors.textContent).toContain("Missing sector: 1");
    expect(sectors.textContent).toContain("Up +4.50%");
    expect(sectors.textContent).toContain("Down -2.10%");
    // Missing sector totals must explain why instead of printing 0.
    expect(sectors.textContent).toMatch(/unavailable.*2 excluded/i);

    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\bIHSG\b/i);
    expect(text).not.toMatch(/\blive\b/i);
    expect(text).not.toMatch(/\bregime\b|\brezim\b/i);
    expect(text).not.toContain("—");
  });

  it("does not scroll past the session and breadth when the movers load", async () => {
    const scroll = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      apiGetMock.mockResolvedValue({ data: FULL_OVERVIEW });
      renderPage();
      const gainers = await screen.findByRole("tab", { name: "Gainers" });
      expect(scroll).not.toHaveBeenCalled();
      fireEvent.keyDown(gainers, { key: "End" });
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  it("switches top movers tabs by click and keyboard, preserving tiny negative direction and missing reasons", async () => {
    apiGetMock.mockResolvedValue({ data: FULL_OVERVIEW, error: undefined });
    renderPage();

    const movers = await screen.findByRole("region", { name: "Top movers" });
    const gainersTab = within(movers).getByRole("tab", { name: "Gainers" });
    const losersTab = within(movers).getByRole("tab", { name: "Losers" });
    const valueTab = within(movers).getByRole("tab", { name: "Top value" });
    const volumeTab = within(movers).getByRole("tab", { name: "Top volume" });

    expect(gainersTab).toHaveAttribute("aria-selected", "true");
    expect(movers.textContent).toContain("UPCO");
    for (const name of within(movers).getAllByText("PT Up Example Tbk")) {
      expect(name).not.toHaveClass("truncate");
    }
    expect(movers.textContent).toContain("Up +10.00%");

    gainersTab.focus();
    fireEvent.keyDown(gainersTab, { key: "ArrowRight" });
    expect(losersTab).toHaveAttribute("aria-selected", "true");
    expect(losersTab).toHaveFocus();
    // TINY has change "-1" and rounded change_pct "0.00": must say Down, never Unchanged.
    expect(movers.textContent).toContain("TINY");
    expect(movers.textContent).toContain("Down");
    expect(movers.textContent).not.toContain("Unchanged 0.00%");

    fireEvent.keyDown(losersTab, { key: "ArrowRight" });
    expect(valueTab).toHaveAttribute("aria-selected", "true");
    expect(movers.textContent).toContain("VALU");
    expect(movers.textContent).toContain("6 of 10");
    expect(movers.textContent).toContain("Unchanged 0.00%");

    fireEvent.keyDown(valueTab, { key: "End" });
    expect(volumeTab).toHaveAttribute("aria-selected", "true");
    expect(movers.textContent).toContain("VOLX");
    expect(movers.textContent).toContain("8 of 10");
    expect(movers.textContent).toMatch(/Missing close/i);
    expect(movers.textContent).toMatch(/Missing value/i);

    fireEvent.keyDown(volumeTab, { key: "Home" });
    expect(gainersTab).toHaveAttribute("aria-selected", "true");
  });

  it("labels incomplete sessions and shows missing breadth/totals with reasons instead of zero", async () => {
    const incomplete: MarketOverviewData = {
      ...FULL_OVERVIEW,
      completeness: {
        row_count: 5,
        prior_sessions_available: 20,
        prior_window: 20,
        threshold_pct: "90",
        prior_median_row_count: "10.0",
        threshold_row_count: "9.0",
        is_incomplete: true,
        status: "incomplete_session",
      },
      breadth: {
        advancers: null,
        decliners: null,
        unchanged: null,
        advancers_pct: null,
        decliners_pct: null,
        unchanged_pct: null,
        coverage: {
          total_rows: 5,
          covered: 0,
          excluded: 5,
          excluded_reasons: { zero_volume: 5 },
        },
      },
      totals: {
        total_value: null,
        value_coverage: {
          total_rows: 5,
          covered: 0,
          excluded: 5,
          excluded_reasons: { zero_volume: 5 },
        },
        total_volume: null,
        volume_coverage: {
          total_rows: 5,
          covered: 0,
          excluded: 5,
          excluded_reasons: { zero_volume: 5 },
        },
      },
      top_movers: {
        ...FULL_OVERVIEW.top_movers,
        gainers: [],
        losers: [],
        by_value: [],
        by_volume: [],
      },
      sector_performance: {
        sectors: [],
        coverage: {
          total_rows: 5,
          covered: 0,
          excluded: 5,
          excluded_reasons: { zero_volume: 5 },
        },
      },
    };
    apiGetMock.mockResolvedValue({ data: incomplete, error: undefined });

    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(/incomplete session/i);
    const breadth = screen.getByRole("region", { name: "Market breadth" });
    const totals = screen.getByRole("region", { name: "Session totals" });
    const movers = screen.getByRole("region", { name: "Top movers" });
    const sectors = screen.getByRole("region", { name: "Sector performance" });

    for (const section of [breadth, totals, movers, sectors]) {
      expect(section.textContent).toMatch(/Incomplete session/i);
    }
    expect(breadth.textContent).toMatch(/unavailable/i);
    expect(breadth.textContent).toMatch(/Zero volume: 5/);
    expect(totals.textContent).toMatch(/unavailable/i);
  });

  it("labels completeness as unknown when fewer than 20 prior sessions exist", async () => {
    const unknown: MarketOverviewData = {
      ...FULL_OVERVIEW,
      completeness: {
        row_count: 10,
        prior_sessions_available: 6,
        prior_window: 20,
        threshold_pct: "90",
        prior_median_row_count: null,
        threshold_row_count: null,
        is_incomplete: null,
        status: "insufficient_prior_sessions",
      },
    };
    apiGetMock.mockResolvedValue({ data: unknown, error: undefined });

    renderPage();
    expect(await screen.findByRole("status")).toHaveTextContent(/completeness unknown/i);
    for (const name of ["Market breadth", "Session totals", "Top movers", "Sector performance"]) {
      expect(screen.getByRole("region", { name }).textContent).toMatch(/Completeness unknown/i);
    }
  });

  it("passes date and movers limit to the API and updates the URL", async () => {
    apiGetMock.mockResolvedValue({ data: FULL_OVERVIEW, error: undefined });
    renderPage();

    const dateInput = await screen.findByLabelText("Session date");
    expect(dateInput).toHaveClass("focus-within:outline-2", "scheme-dark");
    const limitSelect = screen.getByLabelText("Rows per list");

    fireEvent.change(dateInput, { target: { value: "2026-08-20" } });
    await waitFor(() => {
      expect(apiGetMock).toHaveBeenLastCalledWith("/market-overview", {
        params: { query: { session_date: "2026-08-20", movers_limit: 10 } },
      });
    });

    fireEvent.change(limitSelect, { target: { value: "20" } });
    await waitFor(() => {
      expect(apiGetMock).toHaveBeenLastCalledWith("/market-overview", {
        params: { query: { session_date: "2026-08-20", movers_limit: 20 } },
      });
    });
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/market-overview?session_date=2026-08-20&limit=20",
    );
  });

  it("renders Indonesian copy without raw keys, em dashes, or forbidden words", async () => {
    apiGetMock.mockResolvedValue({ data: FULL_OVERVIEW, error: undefined });
    const { container } = renderPage("/market-overview", "id");

    await screen.findByRole("region", { name: "Luas pasar" });
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/market\./);
    expect(text).not.toMatch(/\bIHSG\b/i);
    expect(text).not.toMatch(/\blive\b/i);
    expect(text).not.toMatch(/\bregime\b|\brezim\b/i);
    expect(text).not.toContain("—");
    expect(text).toContain("Naik +10,00%");
  });
});
