import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "@/auth/AuthContext";
import { I18nProvider } from "@/i18n";
import { Landing } from "@/pages/Landing";

// Auth verification and registration checks run only in the browser.
export function prerender(build: string) {
  return renderToString(
    <I18nProvider>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <MemoryRouter>
            <Landing build={build} />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
}
