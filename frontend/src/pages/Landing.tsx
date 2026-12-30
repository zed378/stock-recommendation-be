import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { preload } from "react-dom";
import { useAuth } from "@/auth/context";
import { useI18n, type MessageKey } from "@/i18n/context";
import type { Locale } from "@/i18n/messages";
import { useRegistrationStatus } from "@/landing/useRegistrationStatus";
import { useStackMotion } from "@/landing/useStackMotion";
import { ACTION_CLASS, Hero } from "@/landing/sections/Hero";
import { SampleCard } from "@/landing/sections/SampleCard";
import { Confidence } from "@/landing/sections/Confidence";
import { Layers } from "@/landing/sections/Layers";
import { Limits } from "@/landing/sections/Limits";
import { Features } from "@/landing/sections/Features";
import { Closing } from "@/landing/sections/Closing";
import "@/landing/landing.css";

const NAV: ReadonlyArray<{ id: string; label: MessageKey }> = [
  { id: "kartu", label: "landing.nav.card" },
  { id: "lapisan", label: "landing.nav.layers" },
  { id: "batas", label: "landing.nav.limits" },
  { id: "ruang", label: "landing.nav.workspaces" },
];

const REPO_URL = "https://github.com/zed378/stock-recommendation-be";

declare const __AIDSS_COMMIT__: string | undefined;

export function Landing() {
  const { user } = useAuth();
  const { locale, setLocale, t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const heroStack = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [layer, setLayer] = useState(0);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const registrationState = useRegistrationStatus(Boolean(user));

  // Ask early for the faces painted on first frame so the headline does not reflow.
  preload("/fonts/newsreader-display.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  preload("/fonts/newsreader-display-italic.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  preload("/fonts/inter-latin.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });

  useStackMotion(heroStack, hero, { scroll: true, tilt: true });

  // Add the reveal class only after JS runs so a script failure still shows every block.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const targets = el.querySelectorAll<HTMLElement>(".lp-reveal");
    if (typeof IntersectionObserver === "undefined") return;
    el.classList.add("lp-js");
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).dataset.in = "true";
            seen.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    targets.forEach((node) => seen.observe(node));
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const steps = el.querySelectorAll<HTMLElement>("[data-step]");
    if (typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setLayer(Number((entry.target as HTMLElement).dataset.step));
        }
      },
      { rootMargin: "-42% 0px -42% 0px" },
    );
    steps.forEach((node) => watch.observe(node));
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const heroEl = hero.current;
    const sections = NAV.map((item) => el.querySelector<HTMLElement>(`#${item.id}`)).filter(
      (node): node is HTMLElement => node !== null,
    );
    const observed = heroEl ? [heroEl, ...sections] : sections;
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          if (entry.target === heroEl) setActiveSection(null);
          else if (entry.target.id) setActiveSection(entry.target.id);
        }
      },
      { rootMargin: "-35% 0px -55% 0px" },
    );
    observed.forEach((node) => watch.observe(node));
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const entryTo = user ? "/watchlist" : "/login";
  const entryLabel = user ? t("landing.cta.open") : t("landing.cta.signInShort");
  const buildCommit = typeof __AIDSS_COMMIT__ === "string" && __AIDSS_COMMIT__ ? __AIDSS_COMMIT__ : null;

  return (
    <div ref={root} className="lp min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[3px] focus:bg-[var(--lp-accent-fill)] focus:px-4 focus:py-2 focus:text-[var(--lp-ink)]"
      >
        {t("landing.skipToMain")}
      </a>

      <header className="sticky top-0 z-30 border-b border-[var(--lp-line)] bg-[var(--lp-ink)]">
        <div className="mx-auto flex max-w-[88rem] items-center gap-2 px-5 sm:gap-2 sm:px-6 lg:gap-4 lg:px-8">
          <Link to="/" className="flex min-h-14 shrink-0 items-center gap-2 text-[var(--lp-text)]">
            <img src="/logo-symbol.svg" alt="" width="22" height="22" className="h-[22px] w-[22px]" />
            <span className="text-base font-semibold">{t("app.shortName")}</span>
          </Link>

          <nav
            aria-label={t("landing.nav.label")}
            className="ml-2 hidden items-center gap-0 md:flex lg:ml-8 lg:gap-1"
          >
            {NAV.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={activeSection === item.id ? "location" : undefined}
                className="lp-nav-link inline-flex min-h-11 items-center whitespace-nowrap px-2 text-sm text-[var(--lp-muted)] transition-colors hover:text-[var(--lp-text)] lg:px-3"
              >
                {t(item.label)}
              </a>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-3">
            <LocaleSwitch locale={locale} onChange={setLocale} label={t("nav.language")} />
            <Link
              to={entryTo}
              className={`${ACTION_CLASS} hidden whitespace-nowrap bg-[var(--lp-accent-fill)] text-[var(--lp-ink)] hover:bg-[var(--lp-accent)] sm:inline-flex md:px-4 lg:px-6`}
            >
              {entryLabel}
            </Link>
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="lp-menu"
              onClick={() => setMenuOpen((was) => !was)}
              className="lp-menu-toggle inline-flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap px-2 text-sm text-[var(--lp-text)] transition-colors hover:text-[var(--lp-accent)] active:text-[var(--lp-accent)] md:hidden"
            >
              {menuOpen ? t("landing.nav.closeMenu") : t("landing.nav.menu")}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            id="lp-menu"
            aria-label={t("landing.nav.label")}
            className="border-t border-[var(--lp-line)] px-5 pb-4 pt-2 md:hidden"
          >
            {NAV.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={activeSection === item.id ? "location" : undefined}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-11 items-center text-[var(--lp-text)] transition-colors hover:text-[var(--lp-accent)] active:text-[var(--lp-accent)]"
              >
                {t(item.label)}
              </a>
            ))}
            <Link
              to={entryTo}
              className={`${ACTION_CLASS} mt-2 flex w-full bg-[var(--lp-accent-fill)] text-[var(--lp-ink)]`}
            >
              {entryLabel}
            </Link>
          </nav>
        )}
      </header>

      <main id="main-content">
        <Hero heroRef={hero} stackRef={heroStack} registrationState={registrationState} />
        <SampleCard />
        <Confidence />
        <Layers layer={layer} />
        <Limits />
        <Features signedIn={Boolean(user)} />
        <Closing registrationState={registrationState} />
      </main>

      <footer className="border-t border-[var(--lp-line)]">
        <div className="mx-auto grid max-w-[88rem] gap-10 px-5 py-12 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="flex items-center gap-2">
              <img src="/logo-symbol.svg" alt="" width="22" height="22" className="h-[22px] w-[22px]" />
              <span className="text-base font-semibold">{t("app.shortName")}</span>
            </div>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-[var(--lp-muted)]">
              <span className="font-semibold text-[var(--lp-text)]">{t("disclaimer.title")}. </span>
              {t("disclaimer.long")}
            </p>
          </div>
          <nav aria-label={t("landing.footer.sectionsLabel")} className="lg:col-span-2 lg:col-start-8">
            <ul>
              {NAV.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className="inline-flex min-h-11 items-center text-sm text-[var(--lp-muted)] transition-colors hover:text-[var(--lp-text)]"
                  >
                    {t(item.label)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={t("landing.footer.label")} className="lg:col-span-3 lg:col-start-10">
            <ul>
              <li>
                <Link
                  to={entryTo}
                  className="inline-flex min-h-11 items-center text-sm text-[var(--lp-muted)] transition-colors hover:text-[var(--lp-text)]"
                >
                  {user ? t("landing.cta.open") : t("landing.footer.login")}
                </Link>
              </li>
              <li>
                <a
                  href={REPO_URL}
                  className="inline-flex min-h-11 items-center text-sm text-[var(--lp-muted)] transition-colors hover:text-[var(--lp-text)]"
                >
                  {t("landing.footer.repo")}
                </a>
              </li>
            </ul>
          </nav>
        </div>
        <div className="mx-auto flex max-w-[88rem] flex-wrap items-center justify-between gap-2 px-5 pb-10 text-xs text-[var(--lp-faint)] sm:px-8">
          <p>{t("landing.footer.copyright", { year: new Date().getFullYear() })}</p>
          {buildCommit && (
            <p data-build-commit>{t("landing.footer.commit", { commit: buildCommit })}</p>
          )}
        </div>
      </footer>
    </div>
  );
}

function LocaleSwitch({
  locale,
  onChange,
  label,
}: {
  locale: Locale;
  onChange: (next: Locale) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden rounded-[3px] border border-[var(--lp-line)]">
      {(["id", "en"] as const).map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          aria-pressed={locale === option}
          className={`min-h-11 min-w-11 px-2 text-xs uppercase transition-colors ${
            locale === option
              ? "bg-[var(--lp-ink-raised)] text-[var(--lp-text)] shadow-[inset_0_-2px_0_var(--lp-accent)]"
              : "text-[var(--lp-muted)] hover:text-[var(--lp-text)] active:text-[var(--lp-accent)]"
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
