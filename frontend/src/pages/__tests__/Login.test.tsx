import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type Auth } from "@/auth/context";
import { I18nProvider } from "@/i18n";
import { Login } from "@/pages/Login";

const getMock = vi.fn();
vi.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => getMock(...args),
  },
}));

afterEach(() => {
  cleanup();
  getMock.mockReset();
});

function renderLogin(entry = "/login") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const auth = {
    user: null,
    loading: false,
    signIn: async () => {},
    signUp: async () => {},
    signOut: () => {},
    expiredNotice: false,
    dismissExpiredNotice: () => {},
  } as unknown as Auth;
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <AuthContext.Provider value={auth}>
          <MemoryRouter initialEntries={[entry]}>
            <Login />
          </MemoryRouter>
        </AuthContext.Provider>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("Login registration-status gating", () => {
  it("keeps both language controls at least 44px on phones", () => {
    getMock.mockResolvedValue({ data: { registration_open: false } });
    renderLogin("/login");
    for (const button of within(screen.getByRole("group")).getAllByRole("button")) {
      expect(button).toHaveClass("max-sm:min-h-11", "max-sm:min-w-11");
      if (button.getAttribute("aria-pressed") === "true") expect(button).toHaveClass("font-semibold");
    }
  });

  it("does not flash the sign-up toggle while registration status is loading", () => {
    getMock.mockReturnValue(new Promise(() => {}));
    renderLogin("/login");
    expect(within(screen.getByRole("main")).getByRole("heading", { level: 1 })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^(Sign up|Daftar)$/i })).toBeNull();
  });

  it("keeps a page heading while checking a direct sign-up link", () => {
    getMock.mockReturnValue(new Promise(() => {}));
    renderLogin("/login?mode=signup");
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1 })).toHaveTextContent(/Create an account|Buat akun/i);
    expect(main.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(main.queryByRole("textbox")).toBeNull();
  });

  it("does not show the sign-up toggle when the status request fails", async () => {
    getMock.mockRejectedValue(new Error("boom"));
    renderLogin("/login");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("button", { name: /^(Sign up|Daftar)$/i })).toBeNull();
  });

  it("opens the sign-up form directly on /login?mode=signup when registration is open", async () => {
    getMock.mockResolvedValue({ data: { registration_open: true } });
    renderLogin("/login?mode=signup");
    expect(await screen.findByRole("button", { name: /^(Sign up|Daftar)$/i })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: /Create an account|Create account|Buat akun/i })).toBeTruthy();
  });

  it("stays on sign-in and shows a closed notice on /login?mode=signup when registration is closed", async () => {
    getMock.mockResolvedValue({ data: { registration_open: false } });
    renderLogin("/login?mode=signup");
    expect(
      await screen.findByText(/Pendaftaran sedang ditutup\.|Registration is currently closed\./i),
    ).toBeTruthy();
    expect(screen.queryByLabelText(/Nama lengkap|Full name/i)).toBeNull();
  });
});
