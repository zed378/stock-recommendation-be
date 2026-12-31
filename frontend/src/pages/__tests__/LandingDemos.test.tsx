import "@testing-library/jest-dom/vitest";
import { useState, type ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nContext, type I18n } from "@/i18n/context";
import { locales, type Locale } from "@/i18n/messages";
import { DemoRecommendation } from "@/landing/demo/DemoRecommendation";
import { ConfidenceBreakdown } from "@/landing/demo/ConfidenceBreakdown";
import { DemoChart } from "@/landing/demo/DemoChart";
import { EvidenceToggle } from "@/landing/demo/EvidenceToggle";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Harness({ locale: initialLocale = "en", children = <DemoRecommendation /> }: { locale?: Locale; children?: ReactNode }) {
  const [locale, setLocale] = useState(initialLocale);
  const dict = locales[locale];
  const i18n: I18n = {
    locale, setLocale,
    t: (key) => dict[key],
    n: (value) => new Intl.NumberFormat(locale).format(Number(value)),
    money: (value) => String(value),
    pct: (value) => String(value),
    date: (value) => String(value),
    dateTime: (value) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }).format(new Date(String(value))),
  };
  return <I18nContext.Provider value={i18n}>{children}<button onClick={() => setLocale(locale === "en" ? "id" : "en")}>Switch language</button></I18nContext.Provider>;
}

describe("Public illustrative research demos", () => {
  it("labels the fictional issuer, source, timestamp and every embedded demo", () => {
    render(<Harness />);
    expect(screen.getByRole("article", { name: /DEMO-A Sample issuer/ })).toBeVisible();
    expect(screen.getByText("Fictional issuer, not a tradable security")).toBeVisible();
    expect(screen.getAllByText("ILLUSTRATIVE DATA")).toHaveLength(4);
    expect(screen.getByText("Source: static synthetic data, no market connection")).toBeVisible();
    expect(document.querySelector("time")).toHaveAttribute("datetime", "2026-12-30T09:00:00Z");
    expect(screen.getByText(/news analysis skipped for missing data/)).toBeVisible();
  });

  it("switches analysis and both evidence sides by keyboard without a network call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<Harness />);
    await user.tab();
    expect(screen.getByRole("button", { name: "Standard analysis" })).toHaveFocus();
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "TradingAgents" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Two arguments, disagreement stays visible" })).toBeVisible();
    expect(screen.getByText(/bullish analyst highlights cash flow/)).toBeVisible();
    await user.tab();
    await user.tab();
    await user.keyboard("[Space]");
    expect(screen.getByRole("button", { name: "Conflicting" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("The sample price rise lacks volume confirmation")).toBeVisible();
    expect(screen.queryByText("The sample price sits above its moving average")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Supporting" }));
    expect(screen.getByText("The sample price sits above its moving average")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Standard analysis" }));
    expect(screen.getByRole("heading", { name: "Read the signals, check the gaps" })).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains 40/40/20 as methodology weights rather than profit probabilities", () => {
    render(<Harness />);
    const weights = screen.getByRole("region", { name: "Methodology weights" });
    expect(within(weights).getAllByText("40%")).toHaveLength(2);
    expect(within(weights).getByText("20%")).toBeVisible();
    for (const label of ["Coverage", "Agreement", "Balance"]) expect(within(weights).getByText(label)).toBeVisible();
    expect(within(weights).getByText(/not the probability of profit or guaranteed returns/)).toBeVisible();
    expect(within(weights).getByText("Assessment weights, not three prediction results")).toBeVisible();
  });

  it("keeps historical observations and projected estimates in separately labelled paths", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const chart = screen.getByRole("img", { name: /Sample price path Two separate series/ });
    const historical = chart.querySelector('[data-series="historical"]');
    const projected = chart.querySelector('[data-series="projected"]');
    expect(historical).toBeInTheDocument();
    expect(projected).toBeInTheDocument();
    expect(projected).toHaveAttribute("stroke-dasharray", "7 6");
    expect(historical).not.toHaveAttribute("stroke-dasharray");
    expect(projected?.getAttribute("d")).not.toEqual(historical?.getAttribute("d"));
    expect(screen.getByText("Sample history (solid)")).toBeVisible();
    expect(screen.getByText("Sample projection (dashed)")).toBeVisible();
    expect(screen.getByText(/not observed prices or market forecasts/)).toBeVisible();
    const historyPath = historical?.getAttribute("d");
    await user.click(screen.getByRole("button", { name: "TradingAgents" }));
    expect(historical).toHaveAttribute("d", historyPath);
  });

  it("updates the full demo and its active controls when the language changes", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Conflicting" }));
    await user.click(screen.getByRole("button", { name: "Switch language" }));
    expect(screen.getAllByText("DATA ILUSTRASI")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Berlawanan" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Kenaikan harga contoh belum didukung volume")).toBeVisible();
    expect(screen.getByRole("button", { name: "Analisis standar" })).toBeVisible();
    expect(screen.getByText(/bukan probabilitas profit atau jaminan imbal hasil/)).toBeVisible();
    expect(screen.queryByText("ILLUSTRATIVE DATA")).not.toBeInTheDocument();
  });

  it.each([
    ["confidence", ConfidenceBreakdown],
    ["evidence", EvidenceToggle],
    ["chart", DemoChart],
  ])("keeps the %s demo visibly labelled when rendered on its own", (_name, Demo) => {
    render(<Harness locale="id"><Demo /></Harness>);
    expect(screen.getByText("DATA ILUSTRASI")).toBeVisible();
    expect(document.body.textContent).not.toContain("landing.demo.");
  });
});
