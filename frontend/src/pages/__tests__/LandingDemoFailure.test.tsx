import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { ProductPreview } from "@/landing/components/ProductPreview";

vi.mock("@/landing/demo/DemoRecommendation", () => { throw new Error("Fixture: demo chunk unavailable"); });
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

it("keeps the public page readable when downloading the optional demo fails", async () => {
  localStorage.setItem("aidss.locale", "en");
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(<I18nProvider><h1>Public page</h1><ProductPreview /><footer>Public footer</footer></I18nProvider>);
  await userEvent.setup().click(screen.getByRole("button", { name: /Open research demo/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("The research demo could not be loaded.");
  expect(screen.getByRole("button", { name: "Reload" })).toBeEnabled();
  expect(screen.getByRole("heading", { level: 1, name: "Public page" })).toBeVisible();
  expect(screen.getByText("Public footer")).toBeVisible();
});
