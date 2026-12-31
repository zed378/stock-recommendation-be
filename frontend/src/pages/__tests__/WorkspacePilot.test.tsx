import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toasts";
import { I18nProvider } from "@/i18n";
import { Profile } from "@/pages/Profile";
import { Watchlist } from "@/pages/Watchlist";

const api = vi.hoisted(() => ({ GET: vi.fn(), PATCH: vi.fn(), POST: vi.fn() }));
vi.mock("@/api/client", async (original) => ({ ...await original<typeof import("@/api/client")>(), api }));
vi.mock("@/components/RiskScreening", () => ({ RiskScreening: () => null }));

function open(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><I18nProvider><ToastProvider><MemoryRouter>{ui}</MemoryRouter></ToastProvider></I18nProvider></QueryClientProvider>);
}

beforeEach(() => {
  localStorage.setItem("aidss.locale", "en");
  vi.resetAllMocks();
});
afterEach(() => { cleanup(); localStorage.clear(); });

it("names watchlist search and returns focus after clearing without changing group membership", async () => {
  const user = userEvent.setup();
  api.GET.mockImplementation(async (path: string) => ({ data: path === "/watchlist/categories"
    ? [{ name: "Banks" }]
    : [{ id: "bank", ticker: "BBCA", category: "Banks", note: "Keep this note", added_at: "2026-12-29T02:04:00Z" }] }));
  open(<Watchlist />);
  await screen.findByRole("link", { name: "BBCA" });
  const search = within(screen.getByRole("search", { name: "Search" }));
  const input = search.getByRole("searchbox", { name: "Search" });
  await user.type(input, "bb");
  await user.click(search.getByRole("button", { name: "Clear search" }));
  expect(input).toHaveValue("");
  expect(input).toHaveFocus();
  expect(screen.getByText("Keep this note")).toBeVisible();
  expect(api.PATCH).not.toHaveBeenCalled();
  expect(api.POST).not.toHaveBeenCalled();
});

it("describes profile choice groups and retains all answers after an autosave failure", async () => {
  api.GET.mockResolvedValue({ data: {
    stated: ["investment_horizon", "risk_appetite", "experience_level", "explanation_depth", "privacy_mode"],
    investment_horizon: "long", risk_appetite: "moderate", experience_level: "advanced",
    explanation_depth: "detailed", privacy_mode: "high",
  } });
  api.PATCH.mockResolvedValue({ error: { detail: "Preferences unavailable" } });
  open(<Profile />);
  const horizon = await screen.findByRole("group", { name: "Horizon" });
  expect(horizon).toHaveAccessibleDescription();
  fireEvent.click(within(horizon).getByText("Horizon"));
  expect(api.PATCH).not.toHaveBeenCalled();
  const short = within(horizon).getByRole("button", { name: /Short/ });
  fireEvent.click(short);
  await waitFor(() => expect(api.PATCH).toHaveBeenCalledExactlyOnceWith("/me/preferences", { body: { investment_horizon: "short" } }));
  expect(await screen.findByText("Preferences unavailable")).toBeVisible();
  expect(short).toHaveAttribute("aria-pressed", "true");
  for (const name of [/Moderate/, /Advanced/, /Detailed/, /High/]) {
    expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
  }
});
