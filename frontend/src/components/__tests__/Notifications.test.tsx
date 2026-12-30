import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { NotificationBell } from "@/components/Notifications";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn() }));
vi.mock("@/api/client", async (original) => ({ ...await original<typeof import("@/api/client")>(), api }));
vi.mock("@/audio/chime", () => ({ isMuted: () => false, unlockAudio: vi.fn() }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

async function openPanel() {
  const user = userEvent.setup();
  localStorage.setItem("aidss.locale", "en");
  const row = {
    id: "n", status: "unread", event: "screen_matched", created_at: "2026-12-29T02:04:00Z",
    context: { screen_name: "Banks", matched: 1, tickers: ["BBCA"] },
  };
  api.GET.mockImplementation(async (path) => ({ data: path === "/notifications" ? [row] : { unread: 1 } }));
  render(<QueryClientProvider client={new QueryClient()}><I18nProvider><NotificationBell /></I18nProvider></QueryClientProvider>);
  const bell = await screen.findByRole("button", { name: "1 unread" });
  await user.click(bell);
  await screen.findByText(/Banks:/);
  return { user, bell };
}

it("keeps a missing issuer count distinct from zero", async () => {
  await openPanel();
  expect(screen.getByText(/Banks:/)).toHaveTextContent("1 of — issuers");
});

it("returns focus to the bell on Escape from inside the panel", async () => {
  const { user, bell } = await openPanel();
  await user.tab();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(bell).toHaveFocus();
});

it.each(["Mark all", "Mark as read"])("reports a failed %s without dropping the row", async (name) => {
  api.POST.mockResolvedValue({ error: { detail: "Update failed" } });
  const { user } = await openPanel();
  await user.click(screen.getByRole("button", { name }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Update failed");
  expect(screen.getByText(/Banks:/)).toBeVisible();
});

it.each(["Mark all", "Mark as read"])("keeps focus at the bell when %s disappears", async (name) => {
  const { user, bell } = await openPanel();
  api.POST.mockResolvedValue({});
  api.GET.mockImplementation(async (path) => ({ data: path === "/notifications" ? [] : { unread: 0 } }));
  const action = screen.getByRole("button", { name });
  action.focus();
  await user.keyboard("{Enter}");
  await screen.findByText("No notifications yet.");
  expect(bell).toHaveFocus();
  await user.tab();
  expect(screen.getByRole("button", { name: "Mute notification sound" })).toHaveFocus();
});
