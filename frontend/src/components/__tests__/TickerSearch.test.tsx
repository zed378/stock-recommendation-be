import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nContext, type I18n } from "@/i18n/context";
import { locales } from "@/i18n/messages";
import { TickerSearch } from "@/components/TickerSearch";

const getMock = vi.fn();

vi.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => getMock(...args),
  },
  errorMessage: (err: unknown, fallback: string) =>
    typeof err === "object" && err && "detail" in err && typeof err.detail === "string"
      ? err.detail
      : fallback,
}));

const i18n: I18n = {
  locale: "en",
  setLocale: () => {},
  t: (key, vars) => {
    const template = locales.en[key] ?? key;
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ""));
  },
  n: (v) => String(v ?? "-"),
  money: (v) => String(v ?? "-"),
  pct: (v) => String(v ?? "-"),
  date: (v) => String(v ?? "-"),
  dateTime: (v) => String(v ?? "-"),
};

function AssetProbe() {
  const { ticker } = useParams();
  return <p data-testid="asset-route">Asset {ticker}</p>;
}

function renderSearch(initialEntry = "/watchlist") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <I18nContext.Provider value={i18n}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/assets/:ticker" element={<AssetProbe />} />
            <Route path="*" element={<TickerSearch />} />
          </Routes>
        </MemoryRouter>
      </I18nContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SAMPLE_RESULTS = [
  {
    ticker: "BBCA",
    name: "Bank Central Asia Tbk",
    exchange: "IDX",
    sector: "Financials",
    sub_sector: "Banks",
    registered: true,
  },
  {
    ticker: "BBRI",
    name: "Bank Rakyat Indonesia Tbk",
    exchange: "IDX",
    sector: "Financials",
    sub_sector: "Banks",
    registered: false,
  },
];

describe("TickerSearch", () => {
  it("shows loading, then renders results with unregistered status and navigates on Enter", async () => {
    let resolveQuery!: (value: unknown) => void;
    getMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveQuery = resolve;
        }),
    );

    renderSearch();
    const input = screen.getByRole("combobox", { name: "Search ticker" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "bb" } });

    expect(await screen.findByText("Searching tickers...")).toBeVisible();
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(1));

    resolveQuery({ data: SAMPLE_RESULTS, error: undefined });

    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent("BBCA");
    expect(options[0]).toHaveTextContent("Bank Central Asia Tbk");
    expect(options[0]).not.toHaveTextContent("Not registered");
    expect(options[1]).toHaveTextContent("BBRI");
    expect(options[1]).toHaveTextContent("Not registered");

    expect(input).toHaveAttribute("aria-activedescendant", options[0].id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", options[1].id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", options[0].id);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveAttribute("aria-activedescendant", options[1].id);
    fireEvent.keyDown(input, { key: "Home" });
    expect(input).toHaveAttribute("aria-activedescendant", options[0].id);
    fireEvent.keyDown(input, { key: "End" });
    expect(input).toHaveAttribute("aria-activedescendant", options[1].id);

    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByTestId("asset-route")).toHaveTextContent("Asset BBRI");
  });

  it("navigates on option click and passes query and limit to /assets/search", async () => {
    getMock.mockResolvedValue({ data: SAMPLE_RESULTS, error: undefined });

    renderSearch();
    const input = screen.getByRole("combobox", { name: "Search ticker" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "bbca" } });

    const option = await screen.findByRole("option", { name: /BBCA/i });
    expect(getMock).toHaveBeenCalledWith(
      "/assets/search",
      expect.objectContaining({
        params: { query: { q: "bbca", limit: 15 } },
      }),
    );

    fireEvent.click(option);
    expect(await screen.findByTestId("asset-route")).toHaveTextContent("Asset BBCA");
  });

  it("shows an empty state and does not navigate on Enter when nothing matches", async () => {
    getMock.mockResolvedValue({ data: [], error: undefined });

    renderSearch();
    const input = screen.getByRole("combobox", { name: "Search ticker" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "zzzz" } });

    const message = await screen.findByText(/No tickers matched "zzzz"/i);
    expect(message).toBeVisible();
    expect(message).toHaveClass("wrap-anywhere");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByTestId("asset-route")).not.toBeInTheDocument();
  });

  it("keeps the results keyboard accessible after retrying a failed search", async () => {
    const user = userEvent.setup();
    getMock
      .mockResolvedValueOnce({ data: undefined, error: { detail: "Search failed" } })
      .mockResolvedValueOnce({ data: SAMPLE_RESULTS, error: undefined });

    renderSearch();
    const input = screen.getByRole("combobox", { name: "Search ticker" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "bb" } });

    expect(await screen.findByRole("alert")).toHaveTextContent("Search failed");
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("option", { name: /BBCA/i })).toBeVisible();
    expect(input).toHaveFocus();
  });

  it("closes on Escape and clears with the clear button while keeping focus", async () => {
    getMock.mockResolvedValue({ data: SAMPLE_RESULTS, error: undefined });

    renderSearch();
    const input = screen.getByRole("combobox", { name: "Search ticker" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "bb" } });
    await screen.findByRole("option", { name: /BBCA/i });

    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveAttribute("aria-expanded", "false");

    const clear = screen.getByRole("button", { name: "Clear search" });
    fireEvent.click(clear);
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("focuses the desktop input on Ctrl+K and / when not typing in another field", async () => {
    const { container } = renderSearch();
    const other = document.createElement("input");
    container.appendChild(other);

    const searchInput = screen.getByRole("combobox", { name: "Search ticker" });
    other.focus();
    fireEvent.keyDown(other, { key: "/" });
    expect(other).toHaveFocus();

    other.blur();
    fireEvent.keyDown(window, { key: "/" });
    expect(searchInput).toHaveFocus();

    searchInput.blur();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(searchInput).toHaveFocus();
  });

  it.each(["desktop", "mobile"])("returns to the field that invoked Ctrl+K on %s", async (viewport) => {
    vi.stubGlobal("matchMedia", () => ({
      matches: viewport === "desktop", addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    const user = userEvent.setup();
    const { container } = renderSearch();
    const filter = container.appendChild(document.createElement("input"));
    filter.focus();
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("combobox", { expanded: true })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(filter).toHaveFocus();
  });

  it("dismisses the inline popup on Tab out and on Escape from Clear", async () => {
    const user = userEvent.setup();
    renderSearch();
    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.tab();
    expect(input).toHaveAttribute("aria-expanded", "false");
    await user.type(input, "b");
    await user.tab();
    expect(screen.getByRole("button", { name: "Clear search" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute("aria-expanded", "false");
  });

  it("wraps mobile focus and accepts Escape from the close button", async () => {
    const user = userEvent.setup();
    renderSearch();
    const trigger = screen.getByRole("button", { name: "Open ticker search" });
    await user.click(trigger);
    const dialog = within(screen.getByRole("dialog"));
    await waitFor(() => expect(dialog.getByRole("combobox")).toHaveFocus());
    expect(dialog.getByRole("combobox")).toHaveAttribute("placeholder", locales.en["search.label"]);
    await user.tab({ shift: true });
    expect(dialog.getByRole("button")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("offers a mobile trigger button that opens a dialog, searches, and closes on Escape", async () => {
    getMock.mockResolvedValue({ data: SAMPLE_RESULTS, error: undefined });

    renderSearch();
    const trigger = screen.getByRole("button", { name: "Open ticker search" });
    expect(trigger).toHaveClass("max-sm:size-11");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", { name: "Search ticker" });
    const inputs = screen.getAllByRole("combobox", { name: "Search ticker" });
    const mobileInput = inputs.find((el) => dialog.contains(el));
    expect(mobileInput).toBeDefined();
    await waitFor(() => expect(mobileInput).toHaveFocus());

    fireEvent.change(mobileInput!, { target: { value: "bb" } });
    expect(await screen.findByRole("option", { name: /BBCA/i })).toBeVisible();

    fireEvent.keyDown(mobileInput!, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Search ticker" })).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
