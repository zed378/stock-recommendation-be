import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type Auth } from "@/auth/context";
import { I18nProvider } from "@/i18n";
import { Login } from "@/pages/Login";
import { Register } from "@/pages/Register";

const getMock = vi.fn();
vi.mock("@/api/client", () => ({ api: { GET: (...args: unknown[]) => getMock(...args) } }));

beforeEach(() => {
  localStorage.setItem("aidss.locale", "en");
  getMock.mockResolvedValue({ data: { registration_open: false } });
});
afterEach(() => { cleanup(); getMock.mockReset(); localStorage.clear(); });

function Location() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}{location.search}{location.hash}</div>;
}

function renderAuth(entry = "/login", overrides: Partial<Auth> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const auth = { user: null, loading: false, signIn: vi.fn(async () => {}), signUp: vi.fn(async () => {}), signOut: vi.fn(), expiredNotice: false, dismissExpiredNotice: vi.fn(), ...overrides } as Auth;
  const view = render(
    <QueryClientProvider client={queryClient}><I18nProvider><AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[entry]}>
        <Location />
        <Routes><Route path="/" element={<h1>Home fixture</h1>} /><Route path="/login" element={<Login />} /><Route path="/register" element={<Register />} /></Routes>
      </MemoryRouter>
    </AuthContext.Provider></I18nProvider></QueryClientProvider>,
  );
  return { ...view, auth, queryClient };
}

function fillCredentials() {
  fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "researcher@example.test" } });
  fireEvent.change(screen.getByLabelText("Password", { exact: true }), { target: { value: "research-password" } });
}

describe("Auth return navigation", () => {
  it.each([
    ["/login", "en", "Back to home"],
    ["/register", "en", "Back to home"],
    ["/login", "id", "Kembali ke beranda"],
    ["/register", "id", "Kembali ke beranda"],
  ])("returns from %s to the home page in %s", async (route, locale, label) => {
    localStorage.setItem("aidss.locale", locale);
    renderAuth(route);
    const back = within(screen.getByRole("main")).getByRole("link", { name: label });
    expect(back).toBeVisible();
    expect(back).toHaveAttribute("href", "/");
    await userEvent.setup().click(back);
    expect(screen.getByRole("heading", { name: "Home fixture" })).toBeVisible();
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/$/);
  });
});

describe("Login", () => {
  it("keeps sign-in available while checking registration without a premature registration link", () => {
    getMock.mockReturnValue(new Promise(() => {}));
    renderAuth();
    expect(screen.getByRole("heading", { level: 1, name: "Sign in to AIDSS" })).toBeVisible();
    expect(screen.getByRole("form", { name: "Sign in" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("link", { name: "Create an account" })).not.toBeInTheDocument();
  });

  it("links to dedicated registration when the existing status check opens it", async () => {
    getMock.mockResolvedValue({ data: { registration_open: true } });
    renderAuth();
    expect(await screen.findByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/register");
  });

  it("uses browser validation for missing fields and invalid email", async () => {
    const { auth } = renderAuth();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("textbox", { name: "Email" })).toBeInvalid();
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "not-an-email" } });
    expect(screen.getByRole("textbox", { name: "Email" })).toBeInvalid();
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it("calls existing signIn once, disables submission, and dismisses the expired-session notice", async () => {
    let finish!: () => void;
    const signIn = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { auth } = renderAuth("/login", { signIn, expiredNotice: true });
    expect(screen.getByText("Your session ended. Please sign in again.")).toBeVisible();
    fillCredentials();
    const form = screen.getByRole("form", { name: "Sign in" });
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(signIn).toHaveBeenCalledExactlyOnceWith("researcher@example.test", "research-password");
    expect(auth.dismissExpiredNotice).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    expect(screen.getByLabelText("Password", { exact: true })).toBeDisabled();
    await act(async () => { finish(); });
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it.each([
    [new Error("auth.failed"), "Wrong email or password."],
    [new Error("Please contact your account administrator"), "Please contact your account administrator"],
    [null, "Wrong email or password."],
  ])("preserves API error handling for %s", async (failure, expected) => {
    renderAuth("/login", { signIn: vi.fn().mockRejectedValue(failure) });
    fillCredentials();
    fireEvent.submit(screen.getByRole("form", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(expected);
  });

  it("toggles password visibility without changing value or password-manager attributes", async () => {
    renderAuth();
    fillCredentials();
    const password = screen.getByLabelText("Password", { exact: true });
    const user = userEvent.setup();
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    expect(password).toHaveValue("research-password");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
  });

  it("switches language with full accessible names and keeps a visible main heading", async () => {
    renderAuth();
    const group = screen.getByRole("group", { name: "Language" });
    expect(within(group).getAllByRole("button")).toHaveLength(2);
    await userEvent.setup().click(within(group).getByRole("button", { name: "Bahasa Indonesia" }));
    expect(screen.getByRole("heading", { level: 1, name: "Masuk ke AIDSS" })).toBeVisible();
    expect(document.documentElement.lang).toBe("id");
    expect(within(group).getByRole("button", { name: "Bahasa Indonesia" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Register", () => {
  it("keeps a heading and pending status without exposing autofill fields", () => {
    getMock.mockReturnValue(new Promise(() => {}));
    renderAuth("/register");
    expect(screen.getByRole("heading", { level: 1, name: "Create an account" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it.each([
    [{ data: { registration_open: false } }, /Registration is currently closed/],
    [{ data: {} }, /Registration status could not be checked/],
    [{ error: { detail: "unavailable" } }, /Registration status could not be checked/],
  ])("prevents signup when registration does not return open: %j", async (response, expected) => {
    getMock.mockResolvedValue(response);
    const { auth } = renderAuth("/register");
    expect(await screen.findByText(expected)).toBeVisible();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Password", { exact: true })).not.toBeInTheDocument();
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("treats a failed status request as unavailable", async () => {
    getMock.mockRejectedValue(new Error("network unavailable"));
    renderAuth("/register");
    expect(await screen.findByText(/Registration status could not be checked/)).toBeVisible();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });

  it("registers the first account through signUp with an optional empty full name and prevents duplicates", async () => {
    getMock.mockResolvedValue({ data: { registration_open: true } });
    let finish!: () => void;
    const signUp = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    renderAuth("/register", { signUp });
    const form = await screen.findByRole("form", { name: "Create an account" });
    fillCredentials();
    expect(screen.getByLabelText(/Full name/)).not.toBeRequired();
    expect(screen.getByLabelText(/Full name/)).toHaveAttribute("autocomplete", "name");
    expect(screen.getByLabelText("Password", { exact: true })).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByLabelText("Password", { exact: true })).toHaveAttribute("minlength", "10");
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(signUp).toHaveBeenCalledExactlyOnceWith("researcher@example.test", "research-password", "");
    expect(screen.getByRole("button", { name: "Signing up…" })).toBeDisabled();
    await act(async () => { finish(); });
    expect(screen.getByRole("button", { name: "Sign up" })).toBeEnabled();
  });

  it("passes a supplied full name and preserves the server's password-policy detail", async () => {
    getMock.mockResolvedValue({ data: { registration_open: true } });
    const signUp = vi.fn().mockRejectedValue(new Error("Password must contain a digit"));
    renderAuth("/register", { signUp });
    const form = await screen.findByRole("form", { name: "Create an account" });
    fillCredentials();
    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: "Research Analyst" } });
    fireEvent.submit(form);
    expect(await screen.findByRole("alert")).toHaveTextContent("Password must contain a digit");
    expect(signUp).toHaveBeenCalledExactlyOnceWith("researcher@example.test", "research-password", "Research Analyst");
  });

  it("removes a cached open form while a fresh registration policy check is in flight", async () => {
    getMock.mockResolvedValue({ data: { registration_open: true } });
    const { queryClient } = renderAuth("/register");
    await screen.findByRole("form");
    getMock.mockReturnValue(new Promise(() => {}));
    await act(async () => { void queryClient.invalidateQueries({ queryKey: ["registration-status"] }); });
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
  });
});

describe("Legacy signup link", () => {
  it.each([
    ["/login?mode=signup", "/register"],
    ["/login?source=research&mode=signup&next=%2Fwatchlist#details", "/register?source=research&next=%2Fwatchlist#details"],
  ])("redirects %s and preserves other query parameters and fragments", async (entry, expected) => {
    renderAuth(entry);
    expect(await screen.findByRole("heading", { level: 1, name: "Create an account" })).toBeVisible();
    expect(screen.getByTestId("location")).toHaveTextContent(expected);
    expect(screen.queryByRole("form", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("leaves other mode values on the sign-in route", () => {
    renderAuth("/login?mode=signin&source=research");
    expect(screen.getByTestId("location")).toHaveTextContent("/login?mode=signin&source=research");
    expect(screen.getByRole("form", { name: "Sign in" })).toBeVisible();
  });
});
