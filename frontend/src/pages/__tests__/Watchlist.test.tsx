import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { Watchlist } from "@/pages/Watchlist";

const api = vi.hoisted(() => ({ GET: vi.fn(), DELETE: vi.fn(), PATCH: vi.fn() }));
vi.mock("@/api/client", async (original) => ({ ...await original<typeof import("@/api/client")>(), api }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

const rows = [{ id: "item", ticker: "BBCA", category: "Default", added_at: "2026-12-29T02:04:00Z" }];

async function openList(search: unknown = { data: [] }, categories: unknown = { data: [{ name: "Banks" }] }) {
  localStorage.setItem("aidss.locale", "en");
  api.GET.mockImplementation(async (path) => {
    if (path === "/watchlist/search") return search;
    if (path === "/watchlist/categories") return categories;
    return { data: rows };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><I18nProvider><MemoryRouter><Watchlist /></MemoryRouter></I18nProvider></QueryClientProvider>);
  await screen.findByRole("link", { name: "BBCA" });
}

it("distinguishes no search matches from an empty watchlist", async () => {
  await openList();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "absent" } });
  expect(await screen.findByText(/Nothing matches/)).toBeVisible();
  expect(screen.queryByText("Your watchlist is empty.")).toBeNull();
});

it("does not claim there are no matches when search fails", async () => {
  await openList({ error: { detail: "Search failed" } });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bank" } });
  expect(await screen.findByText("Search failed")).toBeVisible();
  expect(screen.queryByText(/Nothing matches/)).toBeNull();
});

it("omits Collapse all while search forces matching groups open", async () => {
  await openList({ data: [...rows, { ...rows[0], id: "second", category: "Banks" }] });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bb" } });
  await screen.findByText(/2 results for/);
  expect(screen.queryByRole("button", { name: "Collapse all" })).toBeNull();
});

it("keeps rows visible and offers a retry when only the category request fails", async () => {
  await openList(undefined, { error: { detail: "Categories failed" } });
  expect(await screen.findByText("Categories failed")).toBeVisible();
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
});

it("wraps past disabled confirmation and returns to the opener on Escape", async () => {
  const user = userEvent.setup();
  await openList();
  const move = screen.getByRole("button", { name: "Move" });
  await user.click(move);
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("combobox")).toHaveFocus();
  await user.tab({ shift: true });
  expect(dialog.getByRole("button", { name: "Cancel" })).toHaveFocus();
  await user.tab();
  expect(dialog.getByRole("combobox")).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(move).toHaveFocus();
});

it("shows the latest failed action beside the retained ticker", async () => {
  api.DELETE.mockResolvedValue({ error: { detail: "Remove failed" } });
  api.PATCH.mockResolvedValue({ error: { detail: "Move failed" } });
  await openList();
  const row = within(screen.getByRole("link", { name: "BBCA" }).closest("li")!);
  for (const name of ["Remove", "Move"]) {
    fireEvent.click(row.getByRole("button", { name }));
    const dialog = within(screen.getByRole("dialog"));
    if (name === "Move") fireEvent.change(dialog.getByRole("combobox"), { target: { value: "Banks" } });
    fireEvent.click(dialog.getByRole("button", { name }));
    expect(await row.findByText(`${name} failed`)).toBeVisible();
    expect(row.getByRole("alert")).toHaveTextContent(`${name} failed`);
  }
  expect(row.queryByText("Remove failed")).toBeNull();
});
