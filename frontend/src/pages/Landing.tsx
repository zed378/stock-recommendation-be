import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { preload } from "react-dom";
import { useAuth } from "@/auth/context";
import { useI18n, type MessageKey } from "@/i18n/context";
import { useRegistrationStatus } from "@/landing/useRegistrationStatus";
import { REPOSITORY } from "@/landing/content/status";
import { Hero } from "@/landing/sections/Hero";
import { SampleCard } from "@/landing/sections/SampleCard";
import { Confidence } from "@/landing/sections/Confidence";
import { Layers } from "@/landing/sections/Layers";
import { Limits } from "@/landing/sections/Limits";
import { Features } from "@/landing/sections/Features";
import { Closing } from "@/landing/sections/Closing";

const NAV: ReadonlyArray<{ id: string; label: MessageKey }> = [
  { id: "kartu", label: "landing.nav.card" },
  { id: "lapisan", label: "landing.nav.layers" },
  { id: "batas", label: "landing.nav.limits" },
  { id: "ruang", label: "landing.nav.workspaces" },
];

const FONTS: string[] = import.meta.env.LANDING_FONTS ?? [
  "/fonts/newsreader-display.woff2", "/fonts/newsreader-display-italic.woff2", "/fonts/inter-latin.woff2",
];

export function Landing({ build = document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content }: { build?: string }) {
  const { user, loading } = useAuth();
  const registration = useRegistrationStatus(!user && !loading);
  const access = user ? "signedIn" : registration;
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState("");

  for (const href of FONTS) preload(href, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });

  // Run after the outgoing notification bell has cleared its unread count.
  useEffect(() => {
    document.title = t("landing.meta.title");
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = t("landing.meta.description");
    return () => { document.title = t("app.shortName"); };
  }, [t]);

  useEffect(() => {
    const sections = NAV.map(({ id }) => document.getElementById(id)!);
    const update = () => {
      const section = sections.findLast(el => el.getBoundingClientRect().top <= window.innerHeight * 0.35);
      setActive(section?.id ?? "");
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const targets = el.querySelectorAll<HTMLElement>(".lp-reveal");
    if (typeof IntersectionObserver === "undefined") return;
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
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menu.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const links = NAV.map(({ id, label }) => (
    <a key={id} href={`#${id}`} aria-current={active === id ? "location" : undefined}
      onClick={() => setMenuOpen(false)} className="lp-nav-link">
      {t(label)}
    </a>
  ));
  return (
    <div ref={root} className="lp min-h-screen" data-checking={loading}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:min-h-11 focus:rounded-[3px] focus:bg-[var(--lp-accent-fill)] focus:px-4 focus:py-3 focus:text-[var(--lp-ink)]"
      >
        {t("landing.skipToMain")}
      </a>

      <header className="lp-header sticky top-0 z-30 border-b border-[var(--lp-line)] bg-[var(--lp-ink)]"
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
        }}>
        <div className="lp-wrap lp-bar">
          <a href="#main-content" className="lp-brand gap-2" aria-label={t("app.shortName")} onClick={() => setMenuOpen(false)}>
            <img src="/logo-symbol.svg" alt="" width="22" height="22" className="h-[22px] w-[22px]" />
            <span className="text-base font-semibold">{t("app.shortName")}</span>
          </a>

          <nav aria-label={t("landing.nav.label")}>
            {links}
          </nav>

          <LocaleSwitch />
          <Link data-access="" to={user ? "/watchlist" : "/login"} className="font-semibold">
            {user ? t("landing.footer.watchlist") : t("landing.cta.signInShort")}
          </Link>
          <button
            ref={menu}
            type="button"
            aria-expanded={menuOpen}
            aria-controls="lp-menu"
            aria-label={menuOpen ? t("landing.nav.closeMenu") : undefined}
            onClick={() => setMenuOpen((was) => !was)}
          >
            {t("landing.nav.menu")}
          </button>
        </div>

        <nav id="lp-menu" hidden={!menuOpen} aria-label={t("landing.nav.label")}
          className="lp-wrap border-t border-[var(--lp-line)] py-2">
          {links}
        </nav>
      </header>

      <main id="main-content" tabIndex={-1}>
        <Hero access={access} />
        <SampleCard />
        <Confidence />
        <Layers />
        <Limits />
        <Features signedIn={Boolean(user)} />
        <Closing access={access} />
      </main>

      <footer className="border-t border-[var(--lp-line)]">
        <div className="lp-wrap lp-columns grid gap-6 py-10 lg:grid-cols-12 lg:gap-10 lg:py-12">
          <div className="lg:col-span-6">
            <div className="flex items-center gap-2">
              <img src="/logo-symbol.svg" alt="" width="22" height="22" className="h-[22px] w-[22px]" />
              <span className="font-semibold">{t("app.shortName")}</span>
            </div>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-[var(--lp-muted)]">
              <span className="font-semibold text-[var(--lp-text)]">{t("disclaimer.title")}. </span>
              {t("disclaimer.long")}
            </p>
          </div>
          <nav aria-label={t("landing.footer.label")} className="lp-pair grid gap-x-6 lg:col-span-5 lg:col-start-8">
            {links}
            <Link data-access="" to={user ? "/watchlist" : "/login"} className="lp-nav-link">
              {user ? t("landing.cta.open") : t("landing.footer.login")}
            </Link>
            <a href={REPOSITORY} className="lp-nav-link underline underline-offset-4">{t("landing.footer.source")}</a>
          </nav>
        </div>
        <p className="lp-wrap flex flex-wrap justify-between gap-3 pb-10 text-xs text-[var(--lp-faint)]">
          <span suppressHydrationWarning>{t("landing.footer.copyright", { year: new Date().getFullYear() })}</span>
          <span>{build ? t("landing.footer.build", { version: build }) : t("landing.footer.development")}</span>
        </p>
      </footer>
    </div>
  );
}

function LocaleSwitch() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div role="group" aria-label={t("nav.language")} className="lp-switch">
      {(["id", "en"] as const).map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-label={t(`landing.nav.${option}Name`)}
          onClick={() => setLocale(option)}
          aria-pressed={locale === option}
        >
          {t(`landing.nav.${option}`)}
        </button>
      ))}
    </div>
  );
}
