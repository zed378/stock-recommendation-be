import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { TradingAgentsPanel } from "@/components/TradingAgentsPanel";

const mockGet = vi.fn();
const mockPost = vi.fn();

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

function LocationEcho() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderPanel(
  trace: Record<string, unknown> | null | undefined,
  initialEntry = "/assets/BBCA?from=picks&tab=analysis",
) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route
              path="/assets/:ticker"
              element={
                <>
                  <LocationEcho />
                  <TradingAgentsPanel ticker="BBCA" trace={trace} />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const fullTrace: Record<string, unknown> = {
  decision_log_id: "dec-1",
  research_debate: [
    {
      round: 1,
      speaker: "Bull Researcher",
      stance: "bullish",
      thesis: "Loan growth supports earnings resilience.",
      key_arguments: ["CASA ratio stayed high."],
      counter_points: ["Credit costs are not rising yet."],
    },
    {
      round: 1,
      speaker: "Bear Researcher",
      stance: "bearish",
      thesis: "Valuation leaves thin margin for error.",
      key_arguments: ["Trading above historical book multiple."],
      counter_points: ["Net interest margin may compress."],
    },
  ],
  research_manager: {
    consensus_bias: "neutral",
    bull_case_summary: "Strong funding franchise supports margin defense.",
    bear_case_summary: "Premium multiple magnifies any slowdown surprise.",
    investment_plan: "Wait for clearer margin trend before adding.",
    key_catalysts: ["Q1 loan disbursement report"],
    key_risks: ["Funding cost pressure"],
  },
  trader_proposal: {
    proposed_stance: "watchlist",
    horizon: "swing",
    thesis: "Hold off until breakout confirms volume.",
    position_sizing_note: "No sizing recommended while on watchlist.",
    invalidation_conditions: ["Weekly close below support level"],
  },
  risk_debate: [
    {
      round: 1,
      speaker: "Aggressive Risk Analyst",
      risk_posture: "accept higher drawdown",
      evaluation: "Upside skew favors staged participation.",
      risk_arguments: ["Pullbacks have attracted buyers."],
      recommended_adjustments: ["Monitor intraday breakout volume."],
    },
    {
      round: 1,
      speaker: "Conservative Risk Analyst",
      risk_posture: "capital preservation",
      evaluation: "Drawdown risk is asymmetric at rich multiples.",
      risk_arguments: ["Foreign outflows add volatility."],
      recommended_adjustments: ["Require tighter confirmation criteria."],
    },
  ],
  portfolio_manager: {
    final_rating: "hold",
    decision_summary: "Maintain neutral stance while monitoring margin trend.",
    risk_adjusted_rationale: "Balanced upside and valuation risks justify waiting.",
    key_conditions: ["Reassess after quarterly earnings release"],
    lessons_applied: ["Avoid chasing extended multiples before results."],
  },
  past_lessons: [
    {
      scope: "same_ticker",
      ticker: "BBCA",
      trade_date: "2026-11-01",
      final_rating: "buy",
      realized_return_pct: 2.4,
      outcome_label: "aligned",
      lesson: "Patience near support improved risk-reward.",
    },
    {
      scope: "cross_ticker",
      ticker: "BMRI",
      trade_date: "2026-11-10",
      final_rating: "watchlist",
      realized_return_pct: null,
      outcome_label: null,
      lesson: "Wait for volume confirmation after macro releases.",
    },
  ],
};

beforeEach(() => {
  localStorage.setItem("aidss.locale", "en");
  mockGet.mockReset();
  mockPost.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("TradingAgentsPanel", () => {
  it("renders nothing and makes no decision-memory fetch when trace is absent", () => {
    const { container } = renderPanel(null);
    expect(container.querySelector("section")).toBeNull();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("shows researcher disagreement before research synthesis and final assessment with no avatars", () => {
    const { container } = renderPanel(fullTrace);

    expect(mockGet).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /settle/i })).not.toBeInTheDocument();
    expect(container.querySelectorAll("img")).toHaveLength(0);

    const disagreementHeading = screen.getByRole("heading", {
      name: "Where the researchers disagreed (before final assessment)",
    });
    const synthesisHeading = screen.getByRole("heading", {
      name: "Research Manager synthesis",
    });
    const finalHeading = screen.getByRole("heading", {
      name: "Portfolio Manager final assessment",
    });

    expect(
      disagreementHeading.compareDocumentPosition(synthesisHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      synthesisHeading.compareDocumentPosition(finalHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(screen.getByText("Stance disagreement recorded")).toBeInTheDocument();
    expect(screen.getByText("Strong funding franchise supports margin defense.")).toBeVisible();
    expect(screen.getByText("Premium multiple magnifies any slowdown surprise.")).toBeVisible();
    expect(screen.getByText("Credit costs are not rising yet.")).toBeInTheDocument();
    expect(screen.getByText("Net interest margin may compress.")).toBeInTheDocument();
    expect(screen.getByText("Weekly close below support level")).toBeInTheDocument();
    expect(screen.getByText("Differing risk postures recorded")).toBeInTheDocument();
    expect(screen.getByText("Foreign outflows add volatility.")).toBeInTheDocument();
    expect(screen.getByText("Reassess after quarterly earnings release")).toBeInTheDocument();
  });

  it("links to the Decisions tab instead of duplicating the decision-memory list", () => {
    renderPanel(fullTrace, "/assets/BBCA?from=picks&tab=analysis");

    const decisionsLinks = screen.getAllByRole("link", {
      name: "View decision history and outcomes",
    });
    expect(decisionsLinks.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(decisionsLinks[0]);
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/assets/BBCA?from=picks&tab=decisions",
    );
  });

  it("reports aligned stances and insufficient turns honestly without inventing disagreements", () => {
    const alignedTrace: Record<string, unknown> = {
      research_debate: [
        { round: 1, speaker: "Bull Researcher", stance: "bullish", thesis: "A" },
        { round: 1, speaker: "Bear Researcher", stance: "bullish", thesis: "B" },
      ],
    };
    const { unmount } = renderPanel(alignedTrace);
    expect(screen.getByText("No stance disagreement recorded")).toBeInTheDocument();
    unmount();

    const singleTurnTrace: Record<string, unknown> = {
      research_debate: [
        { round: 1, speaker: "Bull Researcher", stance: "bullish", thesis: "Only one turn" },
      ],
    };
    renderPanel(singleTurnTrace);
    expect(
      screen.getByText("Insufficient debate turns recorded to compare stances."),
    ).toBeInTheDocument();
  });

  it("shows past lessons inside a disclosure and marks missing returns explicitly", () => {
    renderPanel(fullTrace);

    const toggle = screen.getByText("Past lessons included in context (2)");
    fireEvent.click(toggle);

    const details = toggle.closest("details");
    expect(details).not.toBeNull();
    expect(within(details!).getByText(/\+2\.40%/)).toBeInTheDocument();
    expect(within(details!).getByText("Cross-issuer")).toBeInTheDocument();
    expect(within(details!).getByText(/Not recorded/)).toBeInTheDocument();
  });

  it("renders translated Indonesian copy when locale is id", () => {
    localStorage.setItem("aidss.locale", "id");
    renderPanel(fullTrace);

    expect(screen.getByRole("heading", { name: "Debat TradingAgents" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Titik perbedaan peneliti (sebelum penilaian akhir)",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Lihat riwayat keputusan & penyelesaian" }),
    ).toBeInTheDocument();
  });
});
