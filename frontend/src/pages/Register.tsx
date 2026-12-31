import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useRegistrationStatus } from "@/landing/useRegistrationStatus";
import { useAuth } from "@/auth/context";
import { useI18n, type MessageKey } from "@/i18n/context";
import { id as messages } from "@/i18n/messages";
import { AuthShell } from "@/components/layout/AuthShell";
import { AuthFormPanel } from "@/components/layout/AuthFormPanel";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";

export function Register() {
  const { t } = useI18n();
  const { signUp, dismissExpiredNotice } = useAuth();
  const registration = useRegistrationStatus();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || registration !== "open") return;
    submitting.current = true;
    setError(null);
    setBusy(true);
    dismissExpiredNotice();
    try {
      await signUp(email, password, fullName);
    } catch (caught) {
      // Keep server policy details visible, while local message keys follow the selected language.
      const raw = caught instanceof Error ? caught.message : "";
      setError(raw in messages ? t(raw as MessageKey) : raw || t("auth.registerFailed"));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <AuthFormPanel title={t("login.createAccount")} description={t("login.createAccountHint")} secondary={<p>{t("auth.haveAccount")} <Link to="/login">{t("auth.signIn")}</Link></p>}>
        {registration === "open" ? (
          <form onSubmit={submit} className="auth-form" aria-busy={busy} aria-label={t("login.createAccount")}>
            <Input label={`${t("auth.fullName")} (${t("common.optional")})`} name="fullName" value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" disabled={busy} />
            <Input label={t("auth.email")} type="email" name="email" required value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} disabled={busy} />
            <PasswordInput label={t("auth.password")} name="password" hint={t("auth.passwordHint")} required minLength={10} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" disabled={busy} />
            {error && <p role="alert" className="auth-message auth-message--error">{error}</p>}
            <Button type="submit" busy={busy}>{t(busy ? "auth.signingUp" : "auth.signUp")}</Button>
          </form>
        ) : (
          <p role="status" aria-busy={registration === "pending" || undefined} className="auth-message">
            {t(registration === "pending" ? "auth.registrationChecking" : registration === "closed" ? "auth.registrationClosed" : "auth.registrationUnavailable")}
          </p>
        )}
      </AuthFormPanel>
    </AuthShell>
  );
}
