import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type Auth } from "@/auth/context";
import { SidebarNav } from "@/components/Sidebar";
import { readCollapsed } from "@/components/useCollapsedGroups";
import { I18nContext, type I18n } from "@/i18n/context";
import { locales } from "@/i18n/messages";

const KEY = "aidss.nav.collapsed";

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const i18n: I18n = {
  locale: "en",
  setLocale: () => {},
  t: (key) => locales.en[key] ?? key,
  n: (v) => String(v ?? "-"),
  money: (v) => String(v ?? "-"),
  pct: (v) => String(v ?? "-"),
  date: (v) => String(v ?? "-"),
  dateTime: (v) => String(v ?? "-"),
};

function renderNav(
  path = "/watchlist",
  role: "trader" | "viewer" | "investor" | "admin" = "trader",
  locale: "en" | "id" = "en",
) {
  const auth = {
    user: { id: "u", email: "o@example.com", full_name: "O", role },
    loading: false,
    signIn: async () => {},
    signUp: async () => {},
    signOut: () => {},
    expiredNotice: false,
    dismissExpiredNotice: () => {},
  } as unknown as Auth;
  const activeI18n: I18n = {
    ...i18n,
    locale,
    t: (key) => locales[locale][key] ?? key,
  };
  return render(
    <I18nContext.Provider value={activeI18n}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[path]}>
          <SidebarNav />
        </MemoryRouter>
      </AuthContext.Provider>
    </I18nContext.Provider>,
  );
}

const header = (name: RegExp | string) => screen.getByRole("button", { name });

describe("navigation regrouping and role visibility", () => {
  const expectedBase: Array<[string, string[]]> = [
    ["Intelligence", ["/dashboard", "/picks", "/market-overview"]],
    ["Research", ["/screens", "/market-chat", "/chat"]],
    ["Portfolio", ["/portfolio", "/journal"]],
    ["Monitoring", ["/watchlist", "/monitoring", "/agenda"]],
  ];
  const traderPaths = [
    "/trader",
    "/trader/approvals",
    "/trader/strategies",
    "/trader/parameters",
    "/trader/paper",
    "/trader/credentials",
    "/trader/signals",
    "/trader/limits",
  ];
  const systemBasePaths = ["/profile", "/shared"];
  const adminPaths = [
    "/admin",
    "/admin/users",
    "/admin/news",
    "/admin/issuers",
    "/admin/queue",
    "/admin/providers",
    "/admin/settings",
    "/admin/budget",
    "/admin/audit",
  ];

  const groupPaths = (groupName: string) => {
    const listId = header(groupName).getAttribute("aria-controls")!;
    const list = document.getElementById(listId)!;
    return Array.from(list.querySelectorAll("a")).map((a) => a.getAttribute("href"));
  };

  it("shows the Phase 6 groups and routes for viewer and investor without Trader or admin links", () => {
    for (const role of ["viewer", "investor"] as const) {
      const view = renderNav("/watchlist", role);
      expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
        "Intelligence",
        "Research",
        "Portfolio",
        "Monitoring",
        "System",
      ]);
      for (const [name, paths] of expectedBase) {
        expect(groupPaths(name)).toEqual(paths);
      }
      expect(groupPaths("System")).toEqual(systemBasePaths);
      view.unmount();
    }
  });

  it("adds Trader with all eight existing routes for trader without admin links", () => {
    renderNav("/watchlist", "trader");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Intelligence",
      "Research",
      "Portfolio",
      "Monitoring",
      "Trader",
      "System",
    ]);
    for (const [name, paths] of expectedBase) {
      expect(groupPaths(name)).toEqual(paths);
    }
    expect(groupPaths("Trader")).toEqual(traderPaths);
    expect(groupPaths("System")).toEqual(systemBasePaths);
  });

  it("adds admin sections inside System for admin alongside Trader", () => {
    renderNav("/watchlist", "admin");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Intelligence",
      "Research",
      "Portfolio",
      "Monitoring",
      "Trader",
      "System",
    ]);
    for (const [name, paths] of expectedBase) {
      expect(groupPaths(name)).toEqual(paths);
    }
    expect(groupPaths("Trader")).toEqual(traderPaths);
    expect(groupPaths("System")).toEqual([...systemBasePaths, ...adminPaths]);
  });

  it("renders translated Indonesian group labels with no raw message keys", () => {
    renderNav("/watchlist", "admin", "id");
    const labels = screen.getAllByRole("button").map((b) => b.textContent);
    expect(labels).toEqual([
      "Intelijen",
      "Riset",
      "Portofolio",
      "Pemantauan",
      "Trader",
      "Sistem",
    ]);
  });

  it("opens System when an admin arrives on an admin section even if System was folded", () => {
    window.localStorage.setItem(KEY, JSON.stringify({ "nav.group.system": true }));
    renderNav("/admin/audit", "admin");
    expect(header("System")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Audit log" })).toBeVisible();
  });
});

describe("collapsible sidebar groups", () => {
  it("starts with every group open and each header says so", () => {
    renderNav();
    const headers = screen.getAllByRole("button");
    expect(headers.length).toBeGreaterThanOrEqual(4);
    for (const h of headers) expect(h).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Watchlist" })).toBeVisible();
  });

  it("folds a group, hides its links from view and the accessibility tree, and reports it", () => {
    renderNav();
    fireEvent.click(header(/^trader$/i));
    expect(header(/^trader$/i)).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Approvals" })).not.toBeInTheDocument();
    // The other groups are untouched.
    expect(screen.getByRole("link", { name: "Watchlist" })).toBeVisible();
  });

  it("unfolds it again with the same control", () => {
    renderNav();
    fireEvent.click(header(/^trader$/i));
    fireEvent.click(header(/^trader$/i));
    expect(header(/^trader$/i)).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Approvals" })).toBeVisible();
  });

  it("is operable by keyboard: the header is a real button reachable by Tab", () => {
    renderNav();
    const h = header(/^trader$/i);
    expect(h.tagName).toBe("BUTTON");
    expect(h).toHaveAttribute("type", "button");
    h.focus();
    expect(h).toHaveFocus();
    expect(h).toHaveAttribute("aria-controls");
    expect(document.getElementById(h.getAttribute("aria-controls")!)).toBeInTheDocument();
  });

  it("remembers the choice for the next visit", () => {
    const first = renderNav();
    fireEvent.click(header(/^trader$/i));
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? "{}")).toMatchObject({
      "nav.group.trader": true,
    });
    first.unmount();
    renderNav("/watchlist");
    expect(header(/^trader$/i)).toHaveAttribute("aria-expanded", "false");
  });

  it("opens the group that holds the page you arrive on, even if it was folded", () => {
    window.localStorage.setItem(KEY, JSON.stringify({ "nav.group.trader": true }));
    renderNav("/trader/limits");
    expect(header(/^trader$/i)).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Risk limits" })).toBeVisible();
  });

  it("does not reopen a group the reader folds after arriving", () => {
    renderNav("/trader/limits");
    fireEvent.click(header(/^trader$/i));
    act(() => {});
    expect(header(/^trader$/i)).toHaveAttribute("aria-expanded", "false");
  });

  it("still works when browser storage is blocked, in both directions", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    renderNav();
    fireEvent.click(header(/^trader$/i));
    expect(header(/^trader$/i)).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(header(/^trader$/i));
    expect(header(/^trader$/i)).toHaveAttribute("aria-expanded", "true");
  });

  it("ignores a stored value it cannot understand and starts open", () => {
    window.localStorage.setItem(KEY, "{not json");
    expect(readCollapsed()).toEqual({});
    window.localStorage.setItem(KEY, JSON.stringify({ "nav.group.trader": "yes", ok: true }));
    expect(readCollapsed()).toEqual({ ok: true });
    renderNav();
    expect(header(/^trader$/i)).toHaveAttribute("aria-expanded", "true");
  });

  it("shows no Trader group to a role that cannot use it, so nothing about it can be folded", () => {
    renderNav("/watchlist", "viewer");
    expect(screen.queryByRole("button", { name: /^trader$/i })).not.toBeInTheDocument();
  });
});
