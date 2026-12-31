import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { Monitoring } from "@/pages/Monitoring";
import { ScreenBuilder } from "@/pages/ScreenBuilder";
import { StockPicks } from "@/pages/StockPicks";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({ api: { GET: get, POST: get }, errorMessage: String }));

function open(page: React.ReactElement, responses: Record<string, unknown>, locale = "en") {
  localStorage.setItem("aidss.locale", locale);
  get.mockImplementation(async (path: string) => ({ data: responses[path] ?? [] }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <I18nProvider><MemoryRouter>{page}</MemoryRouter></I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.removeItem("aidss.locale");
  get.mockReset();
});

describe("Stored price freshness", () => {
  it("keeps the traded date at session precision and never substitutes the scan run", async () => {
    const pick = { score: 1, out_of: 2, met: [], unmet: [], unevaluable: [], as_of: "2026-12-29T00:00:00Z" };
    open(<StockPicks />, {
      "/market-scan": { items: [{ ticker: "SCAN", matched_count: 1, session_date: "2026-12-29",
        data_source: "session-feed", latest_data_at: "2026-12-21", close: "1750" }], total: 1 },
      "/stock-picks": { considered: 2, picks: [
        { ...pick, ticker: "PICK", data_source: "pick-feed", latest_data_at: "2026-12-22", close: "5000" },
        { ...pick, ticker: "OLD", close: null },
      ] },
    });
    expect(await screen.findByText("Source: pick-feed")).toBeVisible();
    expect(screen.getByText("Source: session-feed")).toBeVisible();
    expect(screen.getByText("Scan date: Dec 29, 2026")).toBeVisible();
    expect(screen.getByText("Dec 21, 2026")).toHaveAttribute("datetime", "2026-12-21");
    expect(screen.getByText("Dec 22, 2026")).toHaveAttribute("datetime", "2026-12-22");
    expect(screen.getByText("No closing price recorded")).toBeVisible();
    expect(screen.getByText("Price time: Unknown")).toBeVisible();
    expect(screen.getByText("Source: Unknown")).toBeVisible();
    expect(screen.queryByText(/Rp 0/)).toBeNull();
  });

  it("keeps the scan's recorded session on custom screen results too", async () => {
    open(<ScreenBuilder />, {
      "/screens/fields": { fields: [], criteria: [] },
      "/screens/preview": {
        session_date: "2026-12-29", considered: 10, matched: 2, share: 0.2,
        results: [
          { ticker: "PICK", close: "5000", matched: [], signals: { data_source: "idx_trading_summary", as_of: "2026-12-21" } },
          { ticker: "OLD", close: null, matched: [] },
        ],
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Run" }));
    expect(await screen.findByText("Source: IDX trading summary")).toBeVisible();
    expect(screen.getByText("Dec 21, 2026")).toHaveAttribute("datetime", "2026-12-21");
    expect(screen.getByText("No closing price recorded")).toBeVisible();
    expect(screen.getByText("Price time: Unknown")).toBeVisible();
  });

  it("uses quote time, keeps poll time separate and handles a missing observation", async () => {
    const quoteTime = "2026-12-23T06:30:00Z";
    const observed = "2026-12-24T08:00:00Z";
    open(<Monitoring />, {
      "/monitoring/quotes": [
        { ticker: "LATE", price: "100", source: "quote-feed", quoted_at: quoteTime, observed_at: observed, is_delayed: true },
        { ticker: "PART", price: "101", source: "  ", quoted_at: "bad-time", observed_at: observed, is_delayed: false },
        { ticker: "NONE", price: null, source: null, quoted_at: null, observed_at: null, is_delayed: true },
      ],
      "/alerts": [{ id: "1", ticker: "PAST", kind: "level_crossed", observed_price: "103", message: "Crossed 103" }],
    });
    const row = (name: string) => screen.getByRole("link", { name }).closest("tr")!;
    expect(await screen.findByText("Source: quote-feed")).toBeVisible();
    expect(row("LATE").querySelector("time")).toHaveAttribute("datetime", quoteTime);
    expect(row("LATE")).toHaveTextContent("Delayed");
    expect(row("PART")).toHaveTextContent("Source: Unknown");
    expect(row("PART")).toHaveTextContent("Price time: Unknown");
    expect(row("PART")).toHaveTextContent("No delay reported");
    expect(row("PART")).not.toHaveTextContent(/live|real.time/i);
    expect(row("NONE")).toHaveTextContent("Never observed");
    expect(row("NONE")).toHaveTextContent("Delay unknown");
    expect(row("NONE")).not.toHaveTextContent(/Delayed|Rp 0/);
    expect(screen.queryByText(/15 minutes/)).toBeNull();
    expect(screen.getByRole("region", { name: "Latest observations" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("Crossed 103").closest("li")).toHaveTextContent("Price time: Unknown");
  });

  it("shows each alert's observed quote separately from the trigger and the latest poll", async () => {
    const original = "2026-12-21T06:30:00Z";
    const trigger = "2026-12-21T06:40:00Z";
    const alert = { ticker: "BBCA", kind: "level_crossed", observed_price: "103", triggered_at: trigger };
    open(<Monitoring />, {
      "/monitoring/quotes": [{
        ticker: "BBCA", price: "104", source: "new-feed", quoted_at: "2026-12-22T06:00:00Z", is_delayed: false,
      }],
      "/alerts": [
        { ...alert, id: "1", message: "Crossed 103", data_source: "original-feed",
          latest_data_at: original, is_delayed: true },
        { ...alert, id: "2", message: "Older alert", context: { source: "calendar" } },
      ],
    }, "id");
    const row = (await screen.findByText("Crossed 103")).closest("li")!;
    expect(row).toHaveTextContent("Data harga terpantau");
    expect(row).toHaveTextContent("Sumber: original-feed");
    expect(row.querySelector("time")).toHaveAttribute("datetime", original);
    expect(row).toHaveTextContent("Tertunda");
    const legacy = screen.getByText("Older alert").closest("li");
    expect(legacy).toHaveTextContent("Sumber: Tidak diketahui");
    expect(legacy).toHaveTextContent("Waktu harga: Tidak diketahui");
    expect(legacy).toHaveTextContent("Status keterlambatan tidak diketahui");
  });

  it("does not resolve a composite source or silently roll an impossible date into March", async () => {
    open(<Monitoring />, { "/monitoring/quotes": [{
      ticker: "ABCD", price: "  ", source: "composite", quoted_at: "2026-02-30T12:00:00Z",
      observed_at: "2026-03-01T12:00:00Z", is_delayed: null,
    }] });
    expect(await screen.findByText("Source: Composite (underlying price provider unknown)")).toBeVisible();
    expect(screen.getByText("Price time: Unknown")).toBeVisible();
    expect(screen.getByText("No quote recorded")).toBeVisible();
    expect(screen.getByText("Delay unknown")).toBeVisible();
  });

  it("labels delayed observations in Indonesian without inventing a missing quote time", async () => {
    open(<Monitoring />, { "/monitoring/quotes": [{
      ticker: "TLKM", price: "500", source: "feed", quoted_at: null,
      observed_at: "2026-12-30T12:00:00Z", is_delayed: true,
    }] }, "id");
    expect(await screen.findByText("Sumber: feed")).toBeVisible();
    expect(screen.getByText("Waktu harga: Tidak diketahui")).toBeVisible();
    expect(screen.getByText("Tertunda")).toBeVisible();
  });
});
