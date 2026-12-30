import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type Auth } from "@/auth/context";
import { I18nContext, type I18n } from "@/i18n/context";
import { locales, type Locale, type MessageKey } from "@/i18n/messages";
import { PUBLIC_STATUS, TRADER_STATUS } from "@/landing/content/status";
import { Landing } from "@/pages/Landing";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mockRegistrationStatus(response: { ok: boolean; open?: boolean } | "reject" | "pending") {
  const fetchMock = vi.fn(() => {
    if (response === "pending") return new Promise<Response>(() => {});
    if (response === "reject") return Promise.reject(new Error("network down"));
    if (!response.ok) {
      return Promise.resolve(new Response(JSON.stringify({ detail: "err" }), { status: 500 }));
    }
    return Promise.resolve(
      new Response(JSON.stringify({ registration_open: Boolean(response.open) }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function Harness({ initialLocale = "id", signedIn = false }: { initialLocale?: Locale; signedIn?: boolean }) {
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
    <MemoryRouter initialEntries={["/"]}>
      <I18nContext.Provider value={i18n}>
        <AuthContext.Provider value={auth}>
          <Landing />
        </AuthContext.Provider>
      </I18nContext.Provider>
    </MemoryRouter>
  );
}

describe("landing page content is honest", () => {
  beforeEach(() => {
    mockRegistrationStatus({ ok: true, open: false });
  });

  it("has no em dash, in either language (R-02)", () => {
    for (const locale of ["id", "en"] as const) {
      const { container, unmount } = render(<Harness initialLocale={locale} />);
      expect(container.textContent).not.toContain("—");
      unmount();
    }
  });

  // L5 removes the indicator count ("13"). Only verified product facts remain:
  // 1, 7, 14, 30 day stock-pick horizons; 95 confidence ceiling; Trader status date;
  // copyright year; and structural list markers 2 to 6.
  it("contains no unexpected figures and removes the indicator count (L5)", () => {
    for (const locale of ["id", "en"] as const) {
      const { container, unmount } = render(<Harness initialLocale={locale} />);
      const clone = container.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("[data-build-commit]").forEach((el) => el.remove());
      const text = (clone.textContent ?? "").replaceAll("2026-12-17", "");
      expect(text).not.toMatch(/13 indikator|13 technical indicators/i);
      const figures = new Set((text.match(/\d+/g) ?? []).map((f) => (f.length === 4 ? f : String(Number(f)))));
      const allowed = new Set(["1", "2", "3", "4", "5", "6", "7", "14", "30", "95", String(new Date().getFullYear())]);
      for (const figure of figures) expect(allowed.has(figure), `unexpected figure ${figure}`).toBe(true);
      expect(text).not.toMatch(/Rp|IDR\s?\d|%|BBCA|BMRI|TLKM/);
      unmount();
    }
  });

  it("uses the single Trader status file with date 2026-12-17 and no outdated or order claims (L1)", () => {
    expect(TRADER_STATUS.id).toBe("trader");
    expect(TRADER_STATUS.lastChecked).toBe("2026-12-17");
    expect(PUBLIC_STATUS.some((item) => item.id === "trader")).toBe(true);

    for (const [locale, expected] of [
      [
        "id",
        "AIDSS Trader adalah layanan terpisah. Layanan kripto ini terhubung ke Indodax, tetapi perdagangannya sedang dihentikan. Status per 2026-12-17.",
      ],
      [
        "en",
        "AIDSS Trader is a separate service. This crypto service is connected to Indodax, but its trading is currently halted. Status as of 2026-12-17.",
      ],
    ] as const) {
      expect(TRADER_STATUS.summary[locale]).toBe(expected);
      const { container, unmount } = render(<Harness initialLocale={locale} />);
      const text = container.textContent ?? "";
      expect(text).toContain(expected);
      expect(text).not.toContain("belum pernah terhubung ke bursa sungguhan");
      expect(text).not.toContain("never been connected to a real one");
      expect(text).not.toContain("belum memperdagangkan apa pun");
      expect(text).not.toContain("has traded nothing");
      expect(text).not.toMatch(/Kokpit Trader|Trader cockpit/i);
      expect(expected).not.toMatch(/\border(s)?\b|\bpesanan\b/i);
      unmount();
    }
  });

  it("renders a qualitative sample card with no digits, no currency, no stock code, and accessible text (L3)", () => {
    for (const [locale, label, issuer] of [
      ["id", "CONTOH, BUKAN REKOMENDASI", "Emiten Contoh"],
      ["en", "SAMPLE, NOT A RECOMMENDATION", "Sample Issuer"],
    ] as const) {
      const { container, unmount } = render(<Harness initialLocale={locale} />);
      const card = container.querySelector("[data-sample-card]") as HTMLElement;
      expect(card).not.toBeNull();
      expect(card.closest('[aria-hidden="true"]')).toBeNull();
      expect(card.textContent).toContain(label);
      expect(card.textContent).toContain(issuer);

      // Clone and strip only the circular numeric annotation markers (.lp-index).
      const clone = card.cloneNode(true) as HTMLElement;
      clone.querySelectorAll(".lp-index").forEach((el) => el.remove());
      const content = clone.textContent ?? "";
      expect(content, `${locale} sample card must not contain digits`).not.toMatch(/\d/);
      expect(content).not.toMatch(/Rp|IDR|USD|%|\$/);
      expect(content).not.toMatch(/BBCA|BMRI|TLKM|BBRI|ASII/);
      unmount();
    }
  });

  it("explains confidence calculation without implying profit probability and covers fundamentals, news, optional debate, and delayed data", () => {
    const idView = render(<Harness initialLocale="id" />);
    const idText = idView.container.textContent ?? "";
    expect(idText).toContain("Keyakinan dihitung, bukan diklaim.");
    expect(idText).toContain("Keyakinan mengukur kekuatan bukti, bukan peluang harga akan naik.");
    expect(idText).toContain("Data harga dapat tertunda. AIDSS bukan sumber harga real-time.");
    expect(idText).toContain("sumber dan waktu harga");
    expect(idText).toContain("fundamental");
    expect(idText).toContain("berita");
    expect(idText).toContain("ditolak");
    expect(idText).toContain("opsional");
    expect(idText).toContain("Sikap adalah pendapat, bukan perintah transaksi.");
    expect(idText).toContain("Tombol untuk membeli atau menjual");
    idView.unmount();

    const enView = render(<Harness initialLocale="en" />);
    const enText = enView.container.textContent ?? "";
    expect(enText).toContain("Confidence is calculated, not claimed.");
    expect(enText).toContain("Confidence measures the strength of the evidence, not the chance that a price will rise.");
    expect(enText).toContain("Price data may be delayed. AIDSS is not a real-time price source.");
    expect(enText).toContain("price source and time");
    expect(enText).toContain("fundamental");
    expect(enText).toContain("news");
    expect(enText).toContain("rejected");
    expect(enText).toContain("optional");
    expect(enText).toContain("A stance is an opinion, not a transaction order.");
    expect(enText).toContain("A button to buy or sell");
    enView.unmount();
  });

  it("asks early for every face the headline is painted with", () => {
    render(<Harness />);
    const hrefs = Array.from(document.querySelectorAll('link[rel="preload"][as="font"]')).map((l) =>
      l.getAttribute("href"),
    );
    expect(hrefs).toContain("/fonts/newsreader-display.woff2");
    expect(hrefs).toContain("/fonts/newsreader-display-italic.woff2");
    expect(hrefs).toContain("/fonts/inter-latin.woff2");
  });

  it("uses no raster image: only the logo symbol is rendered as an <img>", () => {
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

describe("landing page registration-aware actions (L2)", () => {
  it("shows closed actions while status is pending, with no contact channel", () => {
    mockRegistrationStatus("pending");
    const { container } = render(<Harness initialLocale="id" />);
    expect(screen.getAllByRole("link", { name: "Lihat contoh kartu" }).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole("link", { name: "Buat akun" })).toBeNull();
    expect(container.textContent).toContain("Pendaftaran sedang ditutup.");
    expect(container.querySelector("main")!.textContent).not.toMatch(/@|mailto:|whatsapp|telegram|hubungi|contact/i);
  });

  it("stays closed when the status request fails", async () => {
    const fetchMock = mockRegistrationStatus("reject");
    const { container } = render(<Harness initialLocale="en" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getAllByRole("link", { name: "See a sample card" }).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole("link", { name: "Create an account" })).toBeNull();
    expect(container.textContent).toContain("Registration is currently closed.");
  });

  it("switches to direct sign-up when registration is open", async () => {
    mockRegistrationStatus({ ok: true, open: true });
    render(<Harness initialLocale="id" />);
    const createLinks = await screen.findAllByRole("link", { name: "Buat akun" });
    expect(createLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of createLinks) expect(link.getAttribute("href")).toBe("/login?mode=signup");
    expect(screen.queryByText("Pendaftaran sedang ditutup.")).toBeNull();
  });

  it("sends a signed-in user to the workspace and skips the status fetch", () => {
    const fetchMock = mockRegistrationStatus({ ok: true, open: false });
    render(<Harness initialLocale="id" signedIn />);
    for (const link of screen.getAllByRole("link", { name: "Buka ruang kerja" })) {
      expect(link.getAttribute("href")).toBe("/watchlist");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("landing page structure and behaviour", () => {
  beforeEach(() => {
    mockRegistrationStatus({ ok: true, open: false });
  });

  it("keeps header sign-in visible at tablet widths and turns signed-out workspace entries into descriptions", () => {
    const { container, unmount } = render(<Harness />);
    const header = container.querySelector("header")!;
    const headerSignIn = within(header).getByRole("link", { name: "Masuk" });
    expect(headerSignIn.className).not.toContain("md:hidden");

    const features = container.querySelector<HTMLElement>("#ruang")!;
    expect(within(features).queryAllByRole("link")).toHaveLength(0);

    const footer = container.querySelector("footer")!;
    const footerHrefs = Array.from(footer.querySelectorAll("a[href]")).map((a) => a.getAttribute("href"));
    expect(footerHrefs).toContain("/login");
    expect(footerHrefs).not.toContain("/watchlist");
    expect(footerHrefs).not.toContain("/picks");
    expect(footerHrefs).not.toContain("/monitoring");
    expect(footerHrefs.some((h) => h === "https://github.com/zed378/stock-recommendation-be")).toBe(true);
    expect(footer.textContent).not.toMatch(/MIT|Apache|lisensi|license/i);

    const limits = container.querySelector<HTMLElement>("#batas")!;
    const testLink = within(limits).getByRole("link", { name: /test_architecture_constraints\.py|tes arsitektur/i });
    expect(testLink.getAttribute("href")).toBe(
      "https://github.com/zed378/stock-recommendation-be/blob/main/tests/test_architecture_constraints.py",
    );
    unmount();

    // Signed-in users get real workspace links, still without the Trader cockpit.
    const signed = render(<Harness signedIn />);
    const signedFeatures = signed.container.querySelector("#ruang")!;
    const hrefs = Array.from(signedFeatures.querySelectorAll("a[href]")).map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/watchlist", "/picks", "/market-overview", "/portfolio", "/monitoring"]);
    signed.unmount();
  });

  it("only links to sections that exist, keeps one h1, and lowers the non-active stack", () => {
    const { container } = render(<Harness />);
    const hrefs = Array.from(container.querySelectorAll("a[href]")).map((a) => a.getAttribute("href")!);
    for (const href of hrefs.filter((h) => h.startsWith("#") && h.length > 1)) {
      expect(container.querySelector(href), `${href} has no target`).not.toBeNull();
    }
    expect(container.querySelectorAll("h1").length).toBe(1);
    expect(container.querySelector("main#main-content")).not.toBeNull();

    const layerStacks = container.querySelectorAll('#lapisan .lp-stack[data-placement="below-heading"]');
    expect(layerStacks.length).toBe(2);
  });

  it("switches language", () => {
    render(<Harness initialLocale="id" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("bukti sebaliknya");
    fireEvent.click(screen.getByRole("button", { name: "en" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("the evidence against them");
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

  it("keeps a selected sample-card annotation active after blur and mouse leave", () => {
    const { container } = render(<Harness />);
    const lit = () => container.querySelectorAll('.lp-field[data-active="true"]').length;
    expect(lit()).toBe(0);

    const confidence = within(container.querySelector("#kartu ol")!).getByRole("button", { name: /Keyakinan/ });
    fireEvent.click(confidence);
    expect(confidence.getAttribute("aria-pressed")).toBe("true");
    expect(lit()).toBe(1);

    fireEvent.blur(confidence);
    fireEvent.mouseLeave(confidence);
    expect(confidence.getAttribute("aria-pressed")).toBe("true");
    expect(lit()).toBe(1);

    const factors = within(container.querySelector("#kartu ol")!).getByRole("button", { name: /Tiga daftar faktor/ });
    fireEvent.click(factors);
    expect(factors.getAttribute("aria-pressed")).toBe("true");
    expect(confidence.getAttribute("aria-pressed")).toBe("false");
    expect(lit()).toBe(3);

    fireEvent.click(factors);
    expect(factors.getAttribute("aria-pressed")).toBe("false");
    expect(lit()).toBe(0);
  });
});

describe("the five layers and active navigation", () => {
  const callbacks: Array<(entries: Array<{ isIntersecting: boolean; target: Element }>) => void> = [];

  beforeEach(() => {
    mockRegistrationStatus({ ok: true, open: false });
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
  });

  it("marks the active section link in the header navigation", () => {
    const { container } = render(<Harness />);
    const limitsSection = container.querySelector("#batas")!;
    act(() => {
      for (const cb of callbacks) cb([{ isIntersecting: true, target: limitsSection }]);
    });
    const nav = within(container.querySelector("header nav")!);
    expect(nav.getByRole("link", { name: "Batasan" }).getAttribute("aria-current")).toBe("location");
    expect(nav.getByRole("link", { name: "Contoh hasil" }).getAttribute("aria-current")).toBeNull();

    const heroSection = container.querySelector("main section")!;
    act(() => {
      for (const cb of callbacks) cb([{ isIntersecting: true, target: heroSection }]);
    });
    expect(nav.getByRole("link", { name: "Batasan" }).getAttribute("aria-current")).toBeNull();
  });
});

describe("landing polish invariants", () => {
  beforeEach(() => {
    mockRegistrationStatus({ ok: true, open: false });
  });

  it("uses unpadded list numbering matching Layers and SampleCard, drops the copyright period, and keeps comfortable spacing and type", () => {
    const { container } = render(<Harness initialLocale="id" />);

    const wordmark = container.querySelector("header a span")!;
    expect(wordmark.className).not.toContain("tracking-tight");

    const h1 = container.querySelector("h1")!;
    expect(h1.className).not.toContain("leading-[0.97]");

    const heroFigure = container.querySelector("main section figure")!;
    expect(heroFigure.className).toContain("pt-10");

    const levelsList = container.querySelector("#kartu dl")!;
    expect(levelsList.className).toContain("sm:grid-cols-3");
    expect(levelsList.className).toContain("xl:grid-cols-5");
    expect(levelsList.className).not.toContain(" sm:grid-cols-5");

    const featureNumbers = Array.from(container.querySelectorAll("#ruang li > div > span:first-child")).map((el) =>
      el.textContent?.trim(),
    );
    expect(featureNumbers).toEqual(["1", "2", "3", "4", "5"]);

    const copyright = container.querySelector("footer")!.textContent ?? "";
    const year = String(new Date().getFullYear());
    expect(copyright).toContain(`© ${year} AIDSS`);
    expect(copyright).not.toContain(`© ${year} AIDSS.`);
  });
});
