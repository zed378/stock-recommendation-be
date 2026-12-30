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
import { locales, type Locale, type MessageKey } from "@/i18n/messages";
import { Landing } from "@/pages/Landing";
import { Login } from "@/pages/Login";
import { NotificationBell } from "@/components/Notifications";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({ api: { GET: get } }));
vi.mock("@/components/Backdrop", () => ({ Backdrop: () => null }));

beforeEach(() => {
  get.mockReset().mockResolvedValue({ data: { registration_open: false } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Harness({ initialLocale = "id", signedIn = false, path = "/" }: {
  initialLocale?: Locale; signedIn?: boolean; path?: string;
}) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }));
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const dict = locales[locale];
  const i18n: I18n = {
    locale,
    setLocale,
    t: (key: MessageKey, values?: Record<string, string | number>) => {
      let msg: string = dict[key] ?? key;
      if (values) for (const [k, v] of Object.entries(values)) msg = msg.replaceAll(`{${k}}`, String(v));
      return msg;
    },
    n: (v) => String(v ?? "-"),
    money: (v) => String(v ?? "-"),
    pct: (v) => String(v ?? "-"),
    date: (v) => String(v ?? "-"),
    dateTime: (v) => String(v ?? "-"),
  };
  const auth = {
    user: signedIn ? { id: "u", email: "o@example.com", full_name: "O", role: "trader" } : null,
    loading: false,
    signIn: async () => {},
    signUp: async () => {},
    signOut: () => {},
    expiredNotice: false,
    dismissExpiredNotice: () => {},
  } as unknown as Auth;
  return (
    <MemoryRouter initialEntries={[path]}>
      <I18nContext.Provider value={i18n}>
        <AuthContext.Provider value={auth}>
          <QueryClientProvider client={client}>
            {path === "/watchlist" ? <NotificationBell /> : path.startsWith("/login") ? <Login /> : <Landing />}
          </QueryClientProvider>
        </AuthContext.Provider>
      </I18nContext.Provider>
    </MemoryRouter>
  );
}

describe("landing page content is honest", () => {
  it("lets crawlers read noindex and keeps missing files out of the SPA fallback", () => {
    expect(readFileSync("index.html", "utf8")).toMatch(/<meta name="robots" content="noindex"/);
    expect(readFileSync("public/robots.txt", "utf8").trim()).toMatch(/^User-agent: \*\s+Allow: \/$/);
    const config = readFileSync("nginx.conf", "utf8");
    expect(config).toMatch(/location = \/sitemap\.xml\s*\{\s*return 404;/);
    expect(config).toMatch(/location = \/robots\.txt\s*\{[^}]*try_files \$uri =404;/);
    expect(config).toMatch(/location [^{]*\/fonts\/[^}]+immutable/);
    expect(config).toContain("try_files $uri $uri/ /index.html");
    const index = config.match(/location = \/index\.html\s*\{([^}]+)/)?.[1];
    expect(index).toBeDefined();
    if (index?.includes("add_header")) {
      for (const name of ["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"]) expect(index).toContain(name);
    }
  });

  it("keeps every landing colour token, with no overrides", () => {
    const styles = readFileSync("src/landing/landing.css", "utf8");
    const tokens = Array.from(styles.matchAll(/(--lp-[\w-]+)\s*:\s*([^;]+);/g), ([, name, value]) => [name, value.trim()]);
    expect(tokens).toHaveLength(15);
    expect(Object.fromEntries(tokens)).toEqual({
      "--lp-ink": "#0b0f14",
      "--lp-ink-raised": "#121821",
      "--lp-line": "rgb(230 237 243 / 0.16)",
      "--lp-text": "#e6edf3",
      "--lp-muted": "#9aa7b8",
      "--lp-faint": "#7a8594",
      "--lp-accent": "#4cc2b6",
      "--lp-accent-fill": "#26a69a",
      "--lp-down": "#e57373",
      "--lp-paper": "#eee9df",
      "--lp-paper-raised": "#f6f2ea",
      "--lp-paper-line": "rgb(21 26 33 / 0.18)",
      "--lp-paper-text": "#151a21",
      "--lp-paper-muted": "#4d5663",
      "--lp-paper-accent": "#0f6d66",
    });
  });

  it.each(["id", "en"] as const)("publishes only the reviewed Trader disclosure (%s)", (locale) => {
    const { container } = render(<Harness initialLocale={locale} />);
    const limits = container.querySelector("#batas")!;
    const text = container.textContent ?? "";
    expect(text.match(/Trader/g)).toHaveLength(1);
    expect(limits.textContent).toContain("2026-12-17");
    expect(limits.textContent).toContain(locale === "id" ? "terhubung ke Indodax" : "connected to Indodax");
    expect(limits.textContent).toContain(locale === "id" ? "sedang dihentikan" : "currently halted");
    expect(text).not.toMatch(/13 (?:indikator|technical)|never been connected|belum pernah terhubung/);
    expect(container.querySelector('a[href^="/trader"]')).toBeNull();
  });

  it("has no em dash, in either language (R-02)", () => {
    for (const locale of ["id", "en"] as const) {
      const { container, unmount } = render(<Harness initialLocale={locale} />);
      expect(container.textContent).not.toContain("—");
      unmount();
    }
  });

  it.each(["id", "en"] as const)("shows a labelled, qualitative sample with both sides accessible (%s)", (locale) => {
    const { container } = render(<Harness initialLocale={locale} />);
    const sample = container.querySelector<HTMLElement>("#kartu")!;
    const id = locale === "id";
    const card = within(sample).getByRole("article", { name: id ? /Emiten Contoh/ : /Sample Issuer/ });
    expect(card.textContent).toContain(id ? "CONTOH, BUKAN REKOMENDASI" : "SAMPLE, NOT A RECOMMENDATION");
    expect(sample.textContent).not.toMatch(/\d|\p{Sc}|%|\b(?:Rp|IDR|USD|[A-Z]{4})\b/u);
    expect(card.querySelectorAll(".lp-field")).toHaveLength(6);
    expect(card.querySelector("#lp-confidence")).toHaveTextContent(id
      ? "Cakupan sebagian. Arah sinyal belum sepakat." : "Partial coverage. The signals do not yet agree.");
    expect(card.querySelector("#lp-factors")).toHaveTextContent(id
      ? "Laporan keuangan terbaru belum tersedia." : "The latest financial report is not available yet.");
    for (const phrase of id ? ["Pantau", "rata-rata", "Volume melemah", "belum tersedia", "Cakupan", "Keseimbangan"]
      : ["Watch", "long-term average", "Volume is weakening", "not available", "Partial coverage", "Balance"]) {
      const text = within(card).getByText(new RegExp(phrase));
      expect(text.closest('[aria-hidden="true"], [hidden]')).toBeNull();
    }
    expect(container.textContent).not.toMatch(/Rp\s?\d|IDR\s?\d|%|BBCA|BMRI|TLKM/);
    const content = container.querySelector("main")!.cloneNode(true) as HTMLElement;
    content.querySelectorAll("[aria-hidden], time").forEach((el) => el.remove());
    expect(content.textContent).not.toMatch(/\d/);
  });

  it.each(["id", "en"] as const)("explains evidence, optional analysis and the order boundary (%s)", (locale) => {
    const { container } = render(<Harness initialLocale={locale} />);
    const id = locale === "id";
    const layers = container.querySelector("#lapisan")!;
    expect(Array.from(layers.querySelectorAll("[data-step] h3"), el => el.textContent)).toEqual(id
      ? ["Data", "Pengukuran", "Analisis", "Uji bantahan", "Kalibrasi"]
      : ["Data", "Measurement", "Analysis", "Counter-evidence check", "Calibration"]);
    expect(layers.textContent).toContain(id ? "Harga" : "Price");
    expect(layers.textContent).toContain(id ? "dapat tertunda" : "may be delayed");
    expect(layers.textContent).toMatch(id ? /fundamental.*berita/ : /fundamentals.*news/);
    expect(layers.textContent).toMatch(id ? /ditolak.*disimpan/ : /rejected.*stored/);
    expect(layers.textContent).toMatch(id ? /Opsional.*Kronos-base.*TradingAgents Debate/ : /Optional.*Kronos-base.*TradingAgents Debate/);
    const definitions = container.querySelectorAll('[aria-labelledby="lp-confidence-title"] dd');
    expect(Array.from(definitions, el => el.textContent)).toEqual(id
      ? ["Seberapa lengkap buktinya", "Apakah sinyalnya searah", "Apakah kedua sisi ditimbang"]
      : ["How complete the evidence is", "Whether the signals point the same way", "Whether both sides were weighed"]);
    expect(container.textContent).toContain(id ? "bukan peluang harga akan naik" : "not the chance that a price will rise");
    expect(container.textContent).toContain(id ? "Tidak ada pesanan dan tidak ada broker" : "No orders and no broker");
    expect(container.querySelector('#batas a[href$="/tests/test_architecture_constraints.py"]')).not.toBeNull();
    expect(container.querySelector('footer a[href="https://github.com/zed378/stock-recommendation-be"]')).not.toBeNull();
    expect(container.textContent).toContain(locales[locale]["disclaimer.long"]);
    expect(container.textContent).not.toMatch(/landing\.|\{\w+\}/);
  });

  it("asks early for every face the headline is painted with, so it does not re-flow when one arrives", () => {
    render(<Harness />);
    const hrefs = Array.from(document.querySelectorAll('link[rel="preload"][as="font"]')).map((l) =>
      l.getAttribute("href"),
    );
    for (const font of ["newsreader-display", "newsreader-display-italic", "inter-latin"]) {
      expect(hrefs).toContain(`/fonts/${font}.woff2`);
    }
  });

  it("uses no raster image: the stack is drawn, and only the logo is an <img>", () => {
    const { container } = render(<Harness />);
    const images = Array.from(container.querySelectorAll("img"));
    expect(images.length).toBe(2);
    for (const img of images) {
      expect(img.getAttribute("src")).toBe("/logo-symbol.svg");
      expect(img.getAttribute("width")).toBeTruthy();
      expect(img.getAttribute("height")).toBeTruthy();
      expect(img.getAttribute("alt")).toBe("");
    }
  });
});

describe("landing page behaviour", () => {
  it("uses the logo to return to the focusable start of the page", () => {
    render(<Harness />);
    const logo = within(screen.getByRole("banner")).getByRole("link", { name: "AIDSS" });
    expect(logo).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");
  });

  it.each(["id", "en"] as const)("labels each note separately from its explanation (%s)", locale => {
    const { container } = render(<Harness initialLocale={locale} />);
    const card = screen.getByRole("article");
    const buttons = within(card).getAllByRole("button");
    for (const button of buttons) {
      const field = document.getElementById(button.getAttribute("aria-controls")!)!;
      expect(button).toHaveAccessibleName(field.getAttribute("aria-label")!);
      expect(button).toHaveAccessibleDescription(/\S/);
    }
    expect(buttons[0]).toHaveAccessibleDescription(locale === "id"
      ? "Sikap adalah pendapat, bukan perintah transaksi." : "A stance is an opinion, not a transaction order.");
    expect(container.querySelector("#kartu article")).toHaveTextContent(locale === "id" ? "Pilih catatan" : "Select a note");
  });

  it.each(["id", "en"] as const)("only explains access to visitors and presents independent tasks without numbering (%s)", locale => {
    const { container, rerender } = render(<Harness initialLocale={locale} />);
    const tasks = container.querySelector("#ruang")!;
    const prompt = locales[locale]["landing.spaces.lead"];
    expect(tasks).toHaveTextContent(prompt);
    rerender(<Harness initialLocale={locale} signedIn />);
    expect(tasks).not.toHaveTextContent(prompt);
    expect(tasks.querySelector("ul")).not.toHaveTextContent(/[\d.]/);
  });

  it("restores the localized title after leaving a workspace with an unread count", async () => {
    get.mockResolvedValueOnce({ data: { unread: 3 } });
    const { rerender } = render(<Harness path="/watchlist" signedIn />);
    await waitFor(() => expect(document.title).toBe(`(3) ${locales.id["app.shortName"]}`));
    rerender(<Harness signedIn />);
    expect(document.title).toBe(locales.id["landing.meta.title"]);
  });

  it.each(["id", "en"] as const)("keeps the closed actions until registration is explicitly open (%s)", async (locale) => {
    let resolve!: (value: unknown) => void;
    get.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const { container } = render(<Harness initialLocale={locale} />);
    const id = locale === "id";
    expect(get).toHaveBeenCalledWith("/auth/registration-status", expect.anything());
    const closed = id ? "Pendaftaran sedang ditutup." : "Registration is currently closed.";
    expect(screen.getAllByText(closed)).toHaveLength(2);
    const primary = () => Array.from(container.querySelectorAll("main .lp-actions a:first-child"), el => el.getAttribute("href"));
    expect(primary()).toEqual(["#kartu", "#kartu"]);
    expect(container.querySelector('header a[href="/login"]')).not.toBeNull();
    resolve({ data: { registration_open: true } });
    await waitFor(() => expect(primary()).toEqual(["/login?mode=signup", "/login?mode=signup"]));
    expect(screen.queryByText(closed)).toBeNull();
    expect(screen.getAllByRole("link", { name: id ? "Buat akun" : "Create an account" })).toHaveLength(2);
    expect(container.querySelector('main a[href="#kartu"]')).not.toBeNull();
  });

  it.each(["closed", "empty", "malformed", "failed"])("keeps signup unavailable on %s status, including on direct links", async (status) => {
    if (status === "failed") get.mockRejectedValue(new Error("offline"));
    if (status === "empty") get.mockResolvedValue({});
    if (status === "malformed") get.mockResolvedValue({ data: { registration_open: "true" } });
    for (const path of ["/", "/login?mode=signup"]) {
      const { container, unmount } = render(<Harness path={path} />);
      await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).toBeNull());
      expect(container.textContent).toContain("Pendaftaran sedang ditutup.");
      expect(container.querySelector('[href*="signup"], [autocomplete="new-password"]')).toBeNull();
      expect(screen.queryByRole("button", { name: "Daftar" })).toBeNull();
      unmount();
    }
  });

  it("opens the requested signup form only after a successful check", async () => {
    get.mockResolvedValue({ data: { registration_open: true } });
    const { container } = render(<Harness path="/login?mode=signup" />);
    expect(screen.getByRole("status").textContent).toContain(locales.id["landing.cta.checking"]);
    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getByRole("link", { name: "Masuk" }).getAttribute("href")).toBe("/login");
    expect(screen.queryByRole("button", { name: "Daftar" })).toBeNull();
    await screen.findByRole("button", { name: "Daftar" });
    expect(container.querySelector('[autocomplete="new-password"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Masuk" }));
    expect(container.querySelector('[autocomplete="current-password"]')).not.toBeNull();
  });

  it("rechecks a previously open status before showing signup on navigation", async () => {
    get.mockResolvedValueOnce({ data: { registration_open: true } }).mockRejectedValueOnce(new Error("offline"));
    const { container, rerender } = render(<Harness path="/login?mode=signup" />);
    await screen.findByRole("button", { name: "Daftar" });
    rerender(<Harness />);
    expect(container.querySelector('[href*="signup"]')).toBeNull();
    await screen.findAllByText(/Status pendaftaran belum dapat dikonfirmasi/);
    expect(container.querySelector('[href*="signup"]')).toBeNull();
  });

  it("sends signed-in users to the workspace and skips the public status request", () => {
    const { container } = render(<Harness signedIn />);
    expect(get).not.toHaveBeenCalled();
    expect(screen.getAllByRole("link", { name: "Buka ruang kerja" }).length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('a[href^="/login"]')).toBeNull();
    for (const route of ["/watchlist", "/picks", "/portfolio", "/monitoring"]) {
      expect(container.querySelector(`#ruang a[href="${route}"]`)).not.toBeNull();
    }
    expect(container.querySelector('a[href^="/trader"]')).toBeNull();
  });

  it("only links to sections that exist, and every workspace link is a real route", () => {
    const { container } = render(<Harness />);
    const hrefs = Array.from(container.querySelectorAll("a[href]")).map((a) => a.getAttribute("href")!);
    for (const href of hrefs.filter((h) => h.startsWith("#") && h.length > 1)) {
      expect(container.querySelector(href), `${href} has no target`).not.toBeNull();
    }
    for (const anchor of ["#kartu", "#lapisan", "#batas", "#ruang"]) {
      expect(hrefs).toContain(anchor);
      expect(container.querySelector(`footer a[href="${anchor}"]`)).not.toBeNull();
    }
    expect(container.querySelector("#ruang a")).toBeNull();
    expect(hrefs.filter(h => h.startsWith("/") && !["/", "/login"].includes(h))).toEqual([]);
    expect(container.querySelectorAll("h1").length).toBe(1);
    expect(container.querySelector("main#main-content")).not.toBeNull();
  });

  it("names both languages in their own language and indicates the selection", () => {
    render(<Harness initialLocale="id" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("bukti sebaliknya");
    const [indonesian, english] = within(screen.getByRole("group", { name: "Bahasa" })).getAllByRole("button");
    expect(indonesian).toHaveAccessibleName(/Bahasa Indonesia/);
    expect(indonesian).toHaveAttribute("lang", "id");
    expect(indonesian).toHaveAttribute("aria-pressed", "true");
    expect(english).toHaveAccessibleName(/English/);
    expect(english).toHaveAttribute("lang", "en");
    fireEvent.click(english);
    expect(english).toHaveAttribute("aria-pressed", "true");
    expect(indonesian).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("the evidence against them");
    expect(document.title).toContain("stock recommendations");
  });

  it("opens the phone menu, and Escape closes it", () => {
    render(<Harness />);
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(menu);
    expect(screen.getByRole("button", { name: "Tutup menu" }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Menu" }).getAttribute("aria-expanded")).toBe("false");
  });

  it.each(["id", "en"] as const)("persists a tapped or keyboard-selected annotation after focus leaves (%s)", async (locale) => {
    const user = userEvent.setup();
    const { container } = render(<Harness initialLocale={locale} />);
    const buttons = within(container.querySelector<HTMLElement>("#kartu")!).getAllByRole("button");
    expect(buttons).toHaveLength(6);
    await user.click(buttons[0]);
    await user.tab();
    expect(buttons[0].getAttribute("aria-pressed")).toBe("true");
    await user.keyboard("{Enter}");
    expect(buttons[0].getAttribute("aria-pressed")).toBe("false");
    expect(buttons[1].getAttribute("aria-pressed")).toBe("true");
    const field = document.getElementById(buttons[1].getAttribute("aria-controls")!);
    expect(field?.getAttribute("data-active")).toBe("true");
    expect(container.querySelector("#kartu [role=status]")?.textContent).toContain(locale === "id" ? "Keyakinan" : "Confidence");
  });
});

describe("the five layers beside the stack", () => {
  const callbacks: Array<(entries: Array<{ isIntersecting: boolean; target: Element }>) => void> = [];

  beforeEach(() => {
    callbacks.length = 0;
    class FakeObserver {
      constructor(cb: (entries: Array<{ isIntersecting: boolean; target: Element }>) => void) {
        callbacks.push(cb);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
  });

  it("brings forward the plane of the step that reaches the middle of the screen", () => {
    const { container } = render(<Harness />);
    const stacks = () => Array.from(container.querySelectorAll(".lp-stack[data-active]")).map((e) => e.getAttribute("data-active"));
    expect(stacks()).toContain("0");
    const step = container.querySelector('[data-step="3"]')!;
    act(() => {
      for (const cb of callbacks) cb([{ isIntersecting: true, target: step }]);
    });
    expect(stacks()).toContain("3");
    expect(stacks()).not.toContain("0");
    expect(container.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(step).toHaveAttribute("aria-current", "step");
  });
});
