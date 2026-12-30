import { useEffect, useState } from "react";

export type RegistrationState = "signedIn" | "open" | "closed";

/**
 * Reads `/api/auth/registration-status` for signed-out visitors.
 *
 * Defaults to `"closed"` until the endpoint confirms registration is open, and
 * stays `"closed"` on any network error or malformed payload, so a new visitor
 * is never shown a sign-up path that fails when clicked. Skips the request
 * when already signed in and never runs during SSR pre-rendering.
 */
export function useRegistrationStatus(signedIn: boolean): RegistrationState {
  const [registrationOpen, setRegistrationOpen] = useState(false);

  useEffect(() => {
    if (signedIn) return;
    if (typeof fetch !== "function") return;
    const controller = new AbortController();
    fetch("/api/auth/registration-status", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return false;
        const body = (await response.json()) as { registration_open?: unknown };
        return body?.registration_open === true;
      })
      .then((isOpen) => {
        if (!controller.signal.aborted) setRegistrationOpen(isOpen);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRegistrationOpen(false);
      });
    return () => controller.abort();
  }, [signedIn]);

  if (signedIn) return "signedIn";
  return registrationOpen ? "open" : "closed";
}
