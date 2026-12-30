import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { Journal } from "@/pages/Journal";

const api = vi.hoisted(() => ({ GET: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/api/client", async (original) => ({ ...await original<typeof import("@/api/client")>(), api }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

function openJournal(summary: unknown) {
  const created = "2026-12-29T02:04:00Z";
  api.GET.mockImplementation(async (path) => path === "/journal/summary" ? summary : {
    data: [{ id: "entry", decision: "Review earnings", created_at: created }],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><I18nProvider><Journal /></I18nProvider></QueryClientProvider>);
}

it("localizes both summary labels in Indonesian and keeps a real zero", async () => {
  localStorage.setItem("aidss.locale", "id");
  openJournal({ data: { entries: 1, linked_to_recommendation: 0, first_entry_at: "2026-12-29T02:04:00Z" } });
  expect(await screen.findByText("Terkait rekomendasi")).toBeVisible();
  expect(screen.getByText("Catatan pertama")).toBeVisible();
  expect(screen.getByText("0")).toBeVisible();
});

it("reports a failed summary independently of the entries", async () => {
  openJournal({ error: { detail: "Summary failed" } });
  expect(await screen.findByRole("alert")).toHaveTextContent("Summary failed");
  expect(screen.getByText("Review earnings")).toBeVisible();
});

it("shows a failed deletion beside the retained entry", async () => {
  localStorage.setItem("aidss.locale", "en");
  api.DELETE.mockResolvedValue({ error: { detail: "Deletion failed" } });
  openJournal({ data: { entries: 1 } });
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Deletion failed");
  expect(screen.getByText("Review earnings")).toBeVisible();
});
