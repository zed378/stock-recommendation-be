import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { AssetDetail } from "@/pages/AssetDetail";
import { StockPicks } from "@/pages/StockPicks";

afterEach(() => {
  cleanup();
  localStorage.removeItem("aidss.locale");
});

vi.mock("@/components/Toasts", () => ({
  useToasts: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/PriceChart", () => ({
  PriceChart: () => <div data-testid="mock-chart" />,
}));

vi.mock("@/api/client", () => {
  const picksPayload = {
    horizon: "swing",
    considered: 1,
    insufficient_history: [],
    picks: [
      {
        ticker: "ACES",
        name: "PT Aspirasi Hidup Indonesia Tbk",
        sector: "Consumer",
        close: 625,
        score: 4,
        out_of: 4,
        met: [{ key: "trend", describes: "Above SMA 50" }],
        unmet: [],
        unevaluable: [],
        limit_proximity: null,
      },
    ],
  };
  return {
    api: {
      GET: vi.fn().mockImplementation(async (path: string) => {
        if (path.includes("picks")) return { data: picksPayload };
        if (path.includes("candles") || path.includes("news")) return { data: [] };
        if (path.includes("analysis")) return { data: null, response: { status: 404 } };
        return { data: {} };
      }),
      POST: vi.fn().mockResolvedValue({ data: {} }),
      getAsset: vi.fn().mockResolvedValue({
        ticker: "BBCA",
        name: "Bank Central Asia",
        market: "IDX",
        sector: "Finance",
        latest_price: { close: 6500, change: 25, change_pct: 0.39, date: "2026-08-31" },
      }),
      getOhlcv: vi.fn().mockResolvedValue({ ticker: "BBCA", bars: [] }),
      getIndicators: vi.fn().mockResolvedValue({ ticker: "BBCA", indicators: {} }),
      getFundamentals: vi.fn().mockResolvedValue({ ticker: "BBCA", periods: [] }),
      getLatestAnalysis: vi.fn().mockResolvedValue(null),
      getNews: vi.fn().mockResolvedValue({ items: [] }),
      getStockPicks: vi.fn().mockResolvedValue(picksPayload),
    },
  };
});

function wrap(ui: React.ReactElement, initialEntry = "/") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("Mobile overflow guards", () => {
  it.each([
    ["id", "Mode analisis", "Standar", "Jalankan analisis"],
    ["en", "Analysis mode", "Standard", "Run analysis"],
  ])("wraps a single set of analysis controls when no result exists (%s)", async (locale, label, standard, run) => {
    localStorage.setItem("aidss.locale", locale);
    wrap(
      <Routes>
        <Route path="/assets/:ticker" element={<AssetDetail />} />
      </Routes>,
      "/assets/BBCA",
    );

    const analysisTab = await screen.findByRole("tab", { name: /Analysis|Analisis/i });
    fireEvent.click(analysisTab);

    const mode = await screen.findByRole("combobox");
    expect(mode).toHaveAccessibleName(label);
    expect(mode).toHaveDisplayValue(standard);
    expect(mode.parentElement).toHaveClass("flex", "flex-wrap");
    expect(mode.parentElement).toContainElement(screen.getByRole("button", { name: run }));
  });

  it("uses grid-cols-1 on StockPicks so narrow viewports keep minmax(0, 1fr) tracks", async () => {
    wrap(<StockPicks />);

    const tickerLink = await screen.findByRole("link", { name: "ACES" });
    const cardSection = tickerLink.closest("section");
    expect(cardSection?.parentElement).toHaveClass("grid", "grid-cols-1");
  });
});
