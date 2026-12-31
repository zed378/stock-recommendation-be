import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { ToastProvider } from "@/components/Toasts";
import { Profile } from "@/pages/Profile";
import { PlatformSettingsPanel } from "@/components/admin/PlatformSettings";
import { UsersPanel } from "@/components/admin/Users";
import { NewsSourcesPanel } from "@/components/admin/NewsSources";
import { AIProvidersPanel } from "@/components/admin/AIProviders";
import { CronPicker } from "@/components/CronPicker";
import { NotificationBell } from "@/components/Notifications";
import { ConfirmDialog } from "@/components/primitives";
import { MultiSelect } from "@/components/MultiSelect";
import { KronosForecastPanel } from "@/components/KronosForecastPanel";
import { StockPicks } from "@/pages/StockPicks";
import { Shared } from "@/pages/Shared";
import { ScreenBuilder } from "@/pages/ScreenBuilder";
import { Chat } from "@/pages/Chat";
import { MarketChat } from "@/pages/MarketChat";
import { TraderSignals } from "@/pages/TraderSignals";
import { Agenda } from "@/pages/Agenda";
import { Admin } from "@/pages/Admin";
import { LanguageSwitch } from "@/components/TranslateToggle";
import { useState } from "react";

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();

const user = { role: "viewer", email: "reader@example.test" };
vi.mock("@/auth/context", () => ({ useAuth: () => ({ user }) }));

vi.mock("@/trader/hooks", async (original) => ({
  ...(await original<typeof import("@/trader/hooks")>()),
  useTraderQuery: (key: string[]) => key.at(-1) === "summary" ? {
    data: { meta: { stale: false, source: "test" }, data: {
      total: 1, overall: {}, episode_stats: {}, states: {},
      by_side: { LONG: { closed: 0 } }, by_strategy: {}, by_score: {}, score_correlation: null, correlation_min_closed: 30,
    } },
    dataUpdatedAt: Date.now(),
  } : { isPending: true },
}));

vi.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: (...args: unknown[]) => mockPost(...args),
    PATCH: (...args: unknown[]) => mockPatch(...args),
  },
  errorMessage: (error: unknown, fallback: string) =>
    error && typeof error === "object" && "detail" in error
      ? String((error as { detail: unknown }).detail)
      : fallback,
}));

vi.mock("@/audio/chime", () => ({
  isMuted: () => true,
  setMuted: vi.fn(),
  playChime: vi.fn(),
  unlockAudio: vi.fn(),
}));

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  user.role = "viewer";
  localStorage.setItem("aidss.locale", "en");
  mockGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("QA Phase 9 regression tests", () => {
  it("distinguishes a missing match count from a filter that matched nothing", async () => {
    const filter = { rules: [{ field: "close" }], last_run_at: "2026-12-30T09:00:00Z" };
    mockGet.mockImplementation(async (path: string) => path === "/screens/fields"
      ? { data: { fields: [], criteria: [] } }
      : { data: [
          { ...filter, id: "first", name: "Missing", last_match_count: null },
          { ...filter, id: "second", name: "Empty", last_match_count: 0 },
        ] });
    wrap(<ScreenBuilder />);
    await screen.findByText("Missing");
    expect(screen.getAllByText(/0 matched/)).toHaveLength(1);
    expect(screen.getByText(/last ran .*match count unavailable/)).toBeVisible();
    expect(screen.getAllByText("1 rule")).toHaveLength(2);
  });

  it.each([
    [null, "Provider responded. Response time unavailable."],
    [0, "Answered in 0 ms"],
  ])("reports provider latency %s consistently in the result and the toast", async (latency_ms, message) => {
    mockGet.mockResolvedValue({ data: [{ id: "p", name: "Provider", is_active: true }] });
    mockPost.mockResolvedValue({ data: { ok: true, latency_ms } });
    wrap(<AIProvidersPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Test" }));
    await screen.findByRole("dialog");
    expect(screen.getAllByText(message)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Dismiss notification" })).toHaveClass("max-sm:size-11");
  });

  it.each(["provider", "feed"])("returns focus after a delayed %s test disables its opener", async (kind) => {
    const item = { id: "test", name: "Example", feed_url: "https://example.test/rss", is_active: true };
    mockGet.mockResolvedValue({ data: kind === "provider" ? [item] : { items: [item], total: 1 } });
    let finish!: () => void;
    mockPost.mockReturnValue(new Promise((resolve) => {
      finish = () => resolve({ data: { ok: true, entries: 0 } });
    }));
    wrap(kind === "provider" ? <AIProvidersPanel /> : <NewsSourcesPanel />);
    const test = await screen.findByRole("button", { name: "Test" });
    test.focus();
    fireEvent.click(test);
    await waitFor(() => expect(test).toBeDisabled());
    test.blur();
    finish();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Close" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(test).toHaveFocus());
  });

  it("uses the singular day for the first overview window", async () => {
    user.role = "admin";
    mockGet.mockResolvedValue({ data: { attention: [] } });
    wrap(<Admin />);
    await screen.findByRole("button", { name: "7 days" });
    expect(screen.getByRole("button", { name: "1 day" })).toBeVisible();
  });

  it("brings focused account actions fully into view and names the one-day suspension", async () => {
    mockGet.mockResolvedValue({ data: { total: 1, items: [{
      id: "other", email: "other@example.test", created_at: "2026-12-01T00:00:00Z",
      role: "viewer", effective_status: "active",
    }] } });
    wrap(<UsersPanel />);
    const action = await screen.findByRole("button", { name: "Delete" });
    action.scrollIntoView = vi.fn();
    action.focus();
    expect(action.scrollIntoView).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
    fireEvent.click(screen.getByRole("button", { name: "Suspend" }));
    expect(screen.getByRole("button", { name: "1 day" })).toBeVisible();
  });

  it("keeps the source count legible on the selected filter background", async () => {
    mockGet.mockResolvedValue({ data: { total: 1, items: [{
      id: "feed", name: "Test feed", feed_url: "https://example.test/feed", is_active: true,
    }] } });
    wrap(<NewsSourcesPanel />);
    const all = await screen.findByRole("button", { name: /^All/, pressed: true });
    expect(all.querySelector("span")).toHaveClass("text-muted");
  });

  it("keeps the admin heading when a viewer opens a restricted route", () => {
    wrap(<Admin />);
    expect(screen.getByText("This page is for administrators.")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("does not submit the first preference when the group label is clicked", async () => {
    mockGet.mockImplementation(async (path: string) => ({ data: path === "/me/preferences"
      ? { stated: ["investment_horizon"], investment_horizon: "long" } : null }));
    mockPatch.mockResolvedValue({ data: {} });
    wrap(<Profile />);
    fireEvent.click(await screen.findByText("Horizon"));
    expect(screen.getByRole("button", { name: /Long \(years\)/ })).toHaveAttribute("aria-pressed", "true");
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it("distinguishes missing four-hour statistics from a measured zero and names the table", () => {
    const { container } = wrap(<TraderSignals />);
    fireEvent.click(screen.getByRole("button", { name: "4-hour signals" }));
    expect(container).not.toHaveTextContent(/undefined|NaN/);
    expect(screen.getByText("Closed", { selector: "dt" }).nextElementSibling).toHaveTextContent("-");
    expect(screen.getByRole("cell", { name: "0" })).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "By side" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "By side" })).toHaveAttribute("tabindex", "0");
  });

  it("keeps failed share lists distinct from empty lists and recovers on retry", async () => {
    mockGet.mockImplementation(async (path: string) => path.startsWith("/shares/")
      ? { error: { detail: path } } : { data: [] });
    wrap(<Shared />);
    expect(await screen.findByText("/shares/incoming")).toBeVisible();
    expect(screen.getByText("/shares/outgoing")).toBeVisible();
    expect(screen.queryByText("Nothing has been shared with you")).toBeNull();
    mockGet.mockResolvedValue({ data: [] });
    fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    expect(await screen.findByText("Nothing has been shared with you")).toBeVisible();
    expect(screen.getByText("/shares/outgoing")).toBeVisible();
  });

  it("keeps the filter builder heading on a field lookup failure", async () => {
    mockGet.mockResolvedValue({ error: { detail: "Fields unavailable" } });
    wrap(<ScreenBuilder />);
    expect(await screen.findByText("Fields unavailable")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Filter builder");
  });

  it("labels both range endpoints and reports a failed saved-filter request separately", async () => {
    mockGet.mockImplementation(async (path: string) => path === "/screens/fields"
      ? { data: { fields: [{ key: "close", type: "number", operators: ["gt", "between"] }], criteria: [] } }
      : { error: { detail: "Saved filters unavailable" } });
    wrap(<ScreenBuilder />);
    fireEvent.click(await screen.findByRole("button", { name: "Add rule" }));
    expect(screen.getByRole("combobox", { name: "Field" })).toHaveValue("close");
    expect(screen.getByRole("spinbutton", { name: "Value" })).toBeVisible();
    fireEvent.change(screen.getByRole("combobox", { name: "Operator" }), { target: { value: "between" } });
    expect(screen.getByRole("spinbutton", { name: "Minimum" })).toBeVisible();
    expect(screen.getByRole("spinbutton", { name: "Maximum" })).toBeVisible();
    expect(await screen.findByText("Saved filters unavailable")).toBeVisible();
  });

  it("offers retry instead of an unusable screening when the questions fail", async () => {
    mockGet.mockImplementation(async (path: string) => path.endsWith("/questions")
      ? { error: { detail: "No questions available" } }
      : { data: path === "/me/preferences" ? { stated: [] } : null });
    wrap(<Profile />);
    expect(await screen.findByText("No questions available")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Start screening" })).toBeNull();
    mockGet.mockResolvedValue({ data: { questions: [{ key: "drawdown_reaction", options: ["hold"] }] } });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Start screening" })).toBeVisible();
  });

  it("names the chat inputs and exposes the selected mode", () => {
    wrap(<Chat />);
    expect(screen.getByRole("textbox", { name: "Ticker" })).toBeVisible();
    const question = screen.getByRole("textbox", { name: /ask about/i });
    expect(question.closest("form")).toHaveClass("bg-surface");
    fireEvent.click(screen.getByRole("button", { name: "Research" }));
    expect(screen.getByRole("button", { pressed: true })).toHaveTextContent("Research");
  });

  it("displays Indonesian mode names and sends the API mode unchanged", async () => {
    localStorage.setItem("aidss.locale", "id");
    mockPost.mockResolvedValue({ data: { answer: "Jawaban" } });
    wrap(<Chat />);
    fireEvent.click(screen.getByRole("button", { name: "Riset" }));
    fireEvent.change(screen.getByRole("textbox", { name: /pasar/i }), { target: { value: "Volume?" } });
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    expect(await screen.findByText("Jawaban")).toBeVisible();
    expect(mockPost).toHaveBeenCalledWith("/chat", { body: { question: "Volume?", mode: "research", ticker: null } });
  });

  it("keeps a failed chat turn distinct when the next answer arrives", async () => {
    mockPost.mockResolvedValueOnce({ error: { detail: "First answer failed" } })
      .mockResolvedValueOnce({ data: { answer: "Second answer", sources_used: ["feed"], data_sufficiency: "partial" } });
    wrap(<Chat />);
    const ask = (value: string) => {
      fireEvent.change(screen.getByRole("textbox", { name: /ask/i }), { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    };
    ask("First question");
    expect(await screen.findByText("First answer failed")).toBeVisible();
    ask("Second question");
    expect(await screen.findByText("Second answer")).toBeVisible();
    expect(screen.queryByText("Sending…")).toBeNull();
    expect(screen.getByText("First answer failed")).toBeVisible();
    expect(screen.getByText("Sources: 1")).toBeVisible();
    expect(screen.getByText("Data sufficiency: Partial")).toBeVisible();
  });

  it("retries the same market question after a failed answer", async () => {
    mockPost.mockResolvedValueOnce({ error: { detail: "Market unavailable" } })
      .mockResolvedValueOnce({ data: { answer: "Market answer" } });
    wrap(<MarketChat />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Volume?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Market answer")).toBeVisible();
    expect(mockPost).toHaveBeenLastCalledWith("/chat", { body: { question: "Volume?", mode: "market" } });
  });

  it.each([Chat, MarketChat])("reports an empty answer from %s", async (Page) => {
    mockPost.mockResolvedValue({ data: { answer: "  " } });
    wrap(<Page />);
    fireEvent.change(screen.getByRole("textbox", { name: /ask/i }), { target: { value: "Volume?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("No answer was returned.")).toBeVisible();
  });

  it("exposes the selected agenda window to assistive technology", () => {
    mockGet.mockResolvedValue({ data: { items: [] } });
    wrap(<Agenda />);
    fireEvent.click(screen.getByRole("button", { name: "7d" }));
    expect(screen.getByRole("button", { pressed: true })).toHaveTextContent("7d");
  });

  it("renders an error with retry and keeps h1 on Profile when preferences return 500", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/me/preferences") {
        return { error: { detail: "Simulated 500" }, response: { status: 500 } };
      }
      return { data: { questions: [], caveat: "" }, response: { status: 200 } };
    });

    wrap(<Profile />);
    expect(await screen.findByText("Simulated 500")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("syncs CronPicker when value prop updates after mount", () => {
    const { rerender } = render(
      <I18nProvider>
        <CronPicker value="" onSave={vi.fn()} />
      </I18nProvider>,
    );
    expect(screen.getByLabelText("Frequency")).toHaveValue("off");

    rerender(
      <I18nProvider>
        <CronPicker value="30 17 * * 1-5" onSave={vi.fn()} />
      </I18nProvider>,
    );
    expect(screen.getByLabelText("Frequency")).toHaveValue("weekdays");
    expect(screen.getByLabelText("Hour")).toHaveValue("17");
    expect(screen.getByLabelText("Minute")).toHaveValue("30");
  });

  it("loads server cron schedules and avoids nested labels in PlatformSettingsPanel", async () => {
    mockGet.mockResolvedValue({
      data: {
        registration_open: false,
        news_sweep_cron: "0 */4 * * *",
        market_scan_cron: "30 17 * * 1-5",
        market_scan_jitter_seconds: 120,
      },
      response: { status: 200 },
    });

    const { container } = wrap(<PlatformSettingsPanel />);
    const freqSelects = await screen.findAllByLabelText("Frequency");
    await waitFor(() => {
      expect(freqSelects[0]).toHaveValue("weekdays");
      expect(freqSelects[1]).toHaveValue("hourly");
    });
    expect(container.querySelector("label label")).toBeNull();
  });

  it("restores focus to NotificationBell on Escape from inside the panel and keeps mobile panel in-viewport", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/notifications/unread-count") return { data: { unread: 1 }, response: { status: 200 } };
      return {
        data: [
          {
            id: "n1",
            subject: "Analysis ready",
            message: "Done",
            status: "unread",
            created_at: "2026-12-30T09:00:00Z",
            event: "analysis_ready",
            context: { ticker: "BBCA", agents: 3 },
          },
        ],
        response: { status: 200 },
      };
    });

    wrap(<NotificationBell />);
    const bell = await screen.findByRole("button", { name: "1 unread" });
    bell.focus();
    fireEvent.click(bell);

    const dialog = await screen.findByRole("dialog", { name: "Notifications" });
    expect(dialog).toHaveClass("max-sm:fixed", "max-sm:inset-x-4");
    const mute = screen.getByRole("button", { name: /notification sound/i });
    expect(mute).toHaveClass("max-sm:min-h-11", "max-sm:min-w-11");
    mute.focus();
    expect(mute).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(bell).toHaveFocus();
    });
  });

  it("restores focus to trigger when ConfirmDialog closes with Escape", () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Delete all
          </button>
          {open && (
            <ConfirmDialog
              title="Delete"
              message="Sure?"
              confirmLabel="Delete"
              onCancel={() => setOpen(false)}
              onConfirm={() => setOpen(false)}
            />
          )}
        </>
      );
    }

    wrap(<Harness />);
    const trigger = screen.getByRole("button", { name: "Delete all" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("banner")).toBeNull();
    expect(screen.queryByRole("contentinfo")).toBeNull();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("restores focus to MultiSelect trigger on Escape and gives options 44px phone height", () => {
    wrap(
      <MultiSelect
        label="Criteria"
        options={["volume_spike"]}
        selected={[]}
        onChange={vi.fn()}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Criteria" });
    trigger.focus();
    fireEvent.click(trigger);
    const optionLabel = screen.getByText("volume_spike").closest("label");
    expect(screen.getByRole("textbox", { name: "Search" })).toBeVisible();
    expect(optionLabel).toHaveClass("max-sm:min-h-11");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("renders KronosForecastPanel title as h2 so heading hierarchy does not skip from h1", () => {
    wrap(<KronosForecastPanel ticker="BBCA" timeframe="1d" />);
    expect(screen.getByRole("heading", { level: 2, name: "Kronos candlestick forecast" })).toBeInTheDocument();
  });

  it("marks StockPicks horizon controls as an accessible pressed group and pads phone checkbox labels", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/market-scan/criteria") return { data: [], response: { status: 200 } };
      if (path === "/market-scan") return { data: { items: [], total: 0, limit: 25, offset: 0 }, response: { status: 200 } };
      return { data: { horizon: "7d", considered: 0, insufficient_history: [], picks: [], caveat: "" }, response: { status: 200 } };
    });

    wrap(<StockPicks />);
    expect(screen.getAllByRole("heading")[0]).toHaveTextContent("Stock picks");
    const group = screen.getByRole("group", { name: "Horizon" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "7d" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("My watchlist only").closest("label")).toHaveClass("max-sm:min-h-11");
  });

  it("gives LanguageSwitch buttons 44px phone tap targets and underlines the pressed language", () => {
    wrap(
      <LanguageSwitch
        showing={false}
        isPending={false}
        source="en"
        target="id"
        onOriginal={vi.fn()}
        onTranslate={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "EN" })).toHaveClass("max-sm:min-h-11", "max-sm:min-w-11", "aria-pressed:underline");
    expect(screen.getByRole("button", { name: "ID" })).toHaveClass("max-sm:min-h-11", "max-sm:min-w-11", "aria-pressed:underline");
  });
});
