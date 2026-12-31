import { useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useRegistrationStatus } from "@/landing/useRegistrationStatus";
import { useAuth } from "@/auth/context";
import { useI18n, type MessageKey } from "@/i18n/context";
import { id as messages } from "@/i18n/messages";
import { AuthShell } from "@/components/layout/AuthShell";
import { AuthFormPanel } from "@/components/layout/AuthFormPanel";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";

export function Login() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  if (params.get("mode") === "signup") {
    params.delete("mode");
    const query = params.toString();
    return <Navigate replace to={{ pathname: "/register", search: query ? `?${query}` : "", hash: location.hash }} />;
  }
  return <SignInForm />;
}

function SignInForm() {
  const { t } = useI18n();
  const { signIn, expiredNotice, dismissExpiredNotice } = useAuth();
  const registration = useRegistrationStatus();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    setBusy(true);
    dismissExpiredNotice();
    try {
      await signIn(email, password);
    } catch (caught) {
      const raw = caught instanceof Error ? caught.message : "";
      setError(raw in messages ? t(raw as MessageKey) : raw || t("auth.failed"));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <AuthFormPanel title={t("login.welcomeBack")} description={t("login.welcomeBackHint")} secondary={
        registration === "open" ? <p>{t("auth.noAccount")} <Link to="/register">{t("login.createAccount")}</Link></p> :
        <p role="status" aria-busy={registration === "pending" || undefined}>{t(registration === "pending" ? "auth.registrationChecking" : registration === "closed" ? "auth.registrationClosed" : "auth.registrationUnavailable")}</p>
      }>
        {expiredNotice && <p role="status" className="auth-message auth-message--expired">{t("auth.sessionExpired")}</p>}
        <form onSubmit={submit} className="auth-form" aria-busy={busy} aria-label={t("auth.signIn")}>
          <Input label={t("auth.email")} type="email" name="email" required value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} disabled={busy} />
          <PasswordInput label={t("auth.password")} name="password" required value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" disabled={busy} />
          {error && <p role="alert" className="auth-message auth-message--error">{error}</p>}
          <Button type="submit" busy={busy}>{t(busy ? "auth.signingIn" : "auth.signIn")}</Button>
        </form>
      </AuthFormPanel>
    </AuthShell>
  );
}
