/// <reference types="node" />
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type Auth } from "@/auth/context";
import { I18nContext, type I18n } from "@/i18n/context";
import { locales, type Locale } from "@/i18n/messages";
import { Landing } from "@/pages/Landing";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({ api: { GET: get } }));
beforeEach(() => { get.mockReset().mockResolvedValue({ data: { registration_open: false } }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Harness({ initialLocale = "id", signedIn = false }: { initialLocale?: Locale; signedIn?: boolean }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }));
  const [locale, setLocale] = useState(initialLocale);
  const i18n: I18n = {
    locale, setLocale,
    t: (key, values) => {
      let message: string = locales[locale][key] ?? key;
      if (values) for (const [name, value] of Object.entries(values)) message = message.replaceAll(`{${name}}`, String(value));
      return message;
    },
    n: String, money: String, pct: String, date: String, dateTime: String,
  };
  const auth = { user: signedIn ? { id: "fixture-user", role: "viewer" } : null, loading: false } as Auth;
  return <MemoryRouter><I18nContext.Provider value={i18n}><AuthContext.Provider value={auth}><QueryClientProvider client={client}><Landing /></QueryClientProvider></AuthContext.Provider></I18nContext.Provider></MemoryRouter>;
}

describe("public landing content", () => {
  it("keeps noindex and static-file fallback protections", () => {
    expect(readFileSync("index.html", "utf8")).toMatch(/<meta name="robots" content="noindex"/);
    const config = readFileSync("nginx.conf", "utf8");
    expect(config).toMatch(/location = \/sitemap\.xml\s*\{\s*return 404;/);
    expect(config).toMatch(/location = \/robots\.txt\s*\{[^}]*try_files \$uri =404;/);
    expect(config).toContain("try_files $uri $uri/ /index.html");
  });

  it.each(["id", "en"] as const)("renders all sections without unresolved text or execution claims (%s)", locale => {
    const { container } = render(<Harness initialLocale={locale} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    container.querySelectorAll("main > section").forEach(section => expect(section.querySelector("svg use")).toBeInTheDocument());
    for (const id of ["platform", "research", "workflow", "intelligence", "portfolio", "evidence", "limits"]) expect(container.querySelector(`#${id}`)).toBeInTheDocument();
    expect(screen.getByText("INVESTMENT INTELLIGENCE PLATFORM")).toBeVisible();
    expect(container.textContent).not.toMatch(/landing\.|auth\.|\{\w+\}|—/);
    expect(container.textContent).not.toMatch(/Trader|Indodax|crypto|kripto|BBCA|BMRI|TLKM/);
    expect(container.textContent).toContain(locales[locale]["disclaimer.long"]);
    if (locale === "en") expect(screen.getByRole("link", { name: /Explore the platform/ })).toHaveAttribute("href", "#platform");
  });

  it.each(["id", "en"] as const)("labels sample evidence and explains confidence and limitations (%s)", locale => {
    const { container } = render(<Harness initialLocale={locale} />);
    const note = container.querySelector(".lp-hero-note")!;
    expect(note.textContent).toContain("DEMO-A");
    expect(note.textContent).toContain(locale === "id" ? "DATA ILUSTRASI" : "ILLUSTRATIVE DATA");
    expect(note.querySelectorAll("dt")).toHaveLength(3);
    const evidence = container.querySelector<HTMLElement>("#evidence")!;
    expect(within(evidence).getAllByText("40%")).toHaveLength(2);
    expect(within(evidence).getByText("20%")).toBeVisible();
    expect(evidence.textContent).toMatch(locale === "id" ? /bukan probabilitas profit/ : /not the probability of profit/);
    expect(container.querySelector('#limits a[href$="/tests/test_architecture_constraints.py"]')).toBeInTheDocument();
    expect(container.querySelector('footer a[href="https://github.com/zed378/stock-recommendation-be"]')).toBeInTheDocument();
  });
});

describe("landing access and interactions", () => {
  it.each(["id", "en"] as const)("updates the original SVG evidence lens with keyboard controls (%s)", async locale => {
    const user = userEvent.setup();
    render(<Harness initialLocale={locale} />);
    const note = document.querySelector<HTMLElement>(".lp-hero-note")!;
    const buttons = within(note).getAllByRole("button");
    expect(note.querySelector("use")).toHaveAttribute("href", "/illustrations/research-lens.svg#scene");
    expect(within(note).getByRole("img")).toHaveAccessibleName(locales[locale]["landing.revamp.hero.illustration"]);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");
    buttons[1].focus();
    await user.keyboard("{Enter}");
    expect(note).toHaveAttribute("data-evidence", "against");
    expect(buttons[0]).toHaveAttribute("aria-pressed", "false");
    expect(buttons[1]).toHaveAttribute("aria-pressed", "true");
    await user.tab();
    await user.keyboard(" ");
    expect(note).toHaveAttribute("data-evidence", "coverage");
    expect(buttons[2]).toHaveFocus();
    expect(buttons[2]).toHaveAccessibleDescription(locales[locale]["landing.revamp.hero.coverage"]);
    expect(get.mock.calls.every(([path]) => path === "/auth/registration-status")).toBe(true);
  });

  it("reveals offscreen sections once and exposes keyboard targets before entry", () => {
    let intersect!: IntersectionObserverCallback;
    const unobserve = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback) { intersect = callback; }
      observe = vi.fn();
      unobserve = unobserve;
      disconnect = disconnect;
    });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 2000 } as DOMRect);
    try {
      const { unmount } = render(<Harness />);
      const intro = document.querySelector<HTMLElement>("#research .lp-editorial-grid")!;
      expect(intro).toHaveAttribute("data-reveal", "pending");
      act(() => intersect([{ isIntersecting: true, target: intro }] as unknown as IntersectionObserverEntry[], {} as IntersectionObserver));
      expect(intro).toHaveAttribute("data-reveal", "visible");
      expect(unobserve).toHaveBeenCalledWith(intro);
      const preview = document.querySelector<HTMLElement>(".lp-preview-reserved")!;
      expect(preview).toHaveAttribute("data-reveal", "pending");
      fireEvent.focusIn(within(preview).getByRole("button"));
      expect(preview).toHaveAttribute("data-reveal", "visible");
      unmount();
      expect(disconnect).toHaveBeenCalled();
    } finally { rect.mockRestore(); }
  });

  it("shows every section when reduced motion is enabled during the visit", () => {
    let change!: () => void;
    const preference = { matches: false, addEventListener: (_: string, callback: () => void) => { change = callback; }, removeEventListener: vi.fn() };
    vi.stubGlobal("matchMedia", () => preference);
    vi.stubGlobal("IntersectionObserver", class { observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn(); });
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 2000 } as DOMRect);
    try {
      render(<Harness />);
      expect(document.querySelector('[data-reveal="pending"]')).not.toBeNull();
      preference.matches = true;
      act(() => change());
      expect(document.querySelector('[data-reveal="pending"]')).toBeNull();
    } finally { rect.mockRestore(); }
  });

  it("loads the labelled research demo on demand", async () => {
    render(<Harness initialLocale="en" />);
    expect(screen.queryByRole("article", { name: /DEMO-A Sample issuer/ })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Open research demo/ }));
    expect(await screen.findByRole("article", { name: /DEMO-A Sample issuer/ })).toBeVisible();
    expect(screen.getAllByText("ILLUSTRATIVE DATA").length).toBeGreaterThanOrEqual(5);
    expect(get.mock.calls.every(([path]) => path === "/auth/registration-status")).toBe(true);
  });

  it("waits for explicit registration availability before linking to signup", async () => {
    let finish!: (value: unknown) => void;
    get.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<Harness initialLocale="en" />);
    expect(document.querySelector('a[href="/register"]')).toBeNull();
    await act(async () => { finish({ data: { registration_open: true } }); });
    expect(await screen.findAllByRole("link", { name: "Create an account" })).not.toHaveLength(0);
    expect(document.querySelector('a[href="/register"]')).toBeInTheDocument();
  });

  it.each([
    ["closed", { data: { registration_open: false } }],
    ["empty", { data: {} }],
    ["malformed", { data: { registration_open: "true" } }],
    ["failed", { error: { detail: "fixture unavailable" } }],
  ])("keeps signup unavailable for a %s status", async (_name, response) => {
    get.mockResolvedValue(response);
    render(<Harness initialLocale="en" />);
    await waitFor(() => expect(screen.getByText(/Registration is currently closed|Registration status could not be checked/)).toBeInTheDocument());
    expect(document.querySelector('a[href="/register"]')).toBeNull();
    expect(document.querySelector('a[href="/login"]')).toBeInTheDocument();
  });

  it("shows signed-in workspace links without checking public registration", () => {
    render(<Harness signedIn initialLocale="en" />);
    for (const path of ["/watchlist", "/portfolio", "/market-overview"]) expect(document.querySelector(`a[href="${path}"]`)).toBeInTheDocument();
    expect(document.querySelector('a[href="/register"]')).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it("uses anchors that exist and existing workspace routes", () => {
    const { container } = render(<Harness signedIn />);
    for (const link of Array.from(container.querySelectorAll('a[href^="#"]'))) expect(container.querySelector(link.getAttribute("href")!)).toBeInTheDocument();
    for (const link of Array.from(container.querySelectorAll('a[href^="/"]'))) expect(["/watchlist", "/market-overview", "/portfolio"]).toContain(link.getAttribute("href"));
  });

  it("switches the full public copy and language selection", async () => {
    render(<Harness />);
    const group = screen.getByRole("group", { name: "Bahasa" });
    await userEvent.setup().click(within(group).getByRole("button", { name: "English" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Better research.Clearer decisions.");
    expect(within(group).getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
    expect(document.title).toBe(locales.en["landing.meta.title"]);
  });

  it("closes the phone menu on section selection and restores focus on Escape", async () => {
    const user = userEvent.setup();
    render(<Harness initialLocale="en" />);
    const menu = screen.getByRole("button", { name: "Menu" });
    await user.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(menu).toHaveFocus();
    await user.click(menu);
    await user.click(within(document.querySelector<HTMLElement>("#lp-menu")!).getByRole("link", { name: "Research" }));
    expect(menu).toHaveAttribute("aria-expanded", "false");
  });
});
