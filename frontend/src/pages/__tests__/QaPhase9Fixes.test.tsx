import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { ToastProvider } from "@/components/Toasts";
import { Profile } from "@/pages/Profile";
import { PlatformSettingsPanel } from "@/components/admin/PlatformSettings";
import { CronPicker } from "@/components/CronPicker";
import { NotificationBell } from "@/components/Notifications";
import { ConfirmDialog } from "@/components/primitives";
import { MultiSelect } from "@/components/MultiSelect";
import { KronosForecastPanel } from "@/components/KronosForecastPanel";
import { StockPicks } from "@/pages/StockPicks";
import { LanguageSwitch } from "@/components/TranslateToggle";
import { useState } from "react";

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();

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
    const group = screen.getByRole("group", { name: "Horizon" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "7d" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("My watchlist only").closest("label")).toHaveClass("max-sm:min-h-11");
  });

  it("gives LanguageSwitch buttons 44px phone tap targets", () => {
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
    expect(screen.getByRole("button", { name: "EN" })).toHaveClass("max-sm:min-h-11", "max-sm:min-w-11");
    expect(screen.getByRole("button", { name: "ID" })).toHaveClass("max-sm:min-h-11", "max-sm:min-w-11");
  });
});
