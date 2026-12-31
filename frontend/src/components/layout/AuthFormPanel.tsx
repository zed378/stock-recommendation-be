import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { Logo } from "@/components/ui/Logo";

export function AuthFormPanel({ title, description, children, secondary }: { title: string; description: string; children: ReactNode; secondary: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="public-light auth-form-panel">
      <header className="auth-form-top"><Logo tone="primary" /><LanguageSwitcher /></header>
      <main className="auth-form-content" id="main-content">
        <Link to="/" className="pub-button pub-button--secondary auth-back-home">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8H3m4-4L3 8l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {t("auth.backHome")}
        </Link>
        <header className="auth-form-heading"><h1>{title}</h1><p>{description}</p></header>
        {children}
        <div className="auth-secondary">{secondary}</div>
      </main>
      <footer className="auth-form-disclaimer"><p>{t("auth.formDisclaimer")}</p></footer>
    </div>
  );
}
