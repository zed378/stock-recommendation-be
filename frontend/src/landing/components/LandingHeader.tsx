import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { useI18n } from "@/i18n/context";
import type { Access } from "../EntryActions";
import { LANDING_NAV } from "../data/navigation";
import { BrandMark } from "@/components/Brand";

export function LandingHeader({ access }: { access: Access }) {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState("");
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const update = () => {
      const section = LANDING_NAV.map(({ id }) => document.getElementById(id))
        .findLast(el => el && el.getBoundingClientRect().top <= window.innerHeight * 0.35);
      setActive(section?.id ?? "");
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { window.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setMenuOpen(false); menu.current?.focus(); }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuOpen]);
  const links = LANDING_NAV.map(({ id, label }) => (
    <a key={id} href={`#${id}`} className="lp-nav-link" aria-current={active === id ? "location" : undefined}
      onClick={() => setMenuOpen(false)}>{t(label)}</a>
  ));
  return (
    <header className="lp-header" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false); }}>
      <div className="lp-wrap lp-bar">
        <a href="#main-content" className="lp-brand" aria-label={t("app.shortName")} onClick={() => setMenuOpen(false)}>
          <BrandMark /><span>{t("app.shortName")}</span>
        </a>
        <nav className="lp-desktop-nav" aria-label={t("landing.nav.label")}>{links}</nav>
        <LanguageSwitcher className="lp-switch" />
        {access !== "signedIn" && <Link className="lp-header-login" to="/login">{t("landing.cta.signInShort")}</Link>}
        {access === "signedIn"
          ? <Link className="lp-button lp-header-cta" to="/watchlist">{t("landing.cta.open")}</Link>
          : access === "open"
            ? <Link className="lp-button lp-header-cta" to="/register">{t("landing.cta.create")}</Link>
            : <a className="lp-button lp-header-cta" href="#platform">{t("landing.revamp.nav.preview")}</a>}
        <button ref={menu} className="lp-menu-button" type="button" aria-expanded={menuOpen} aria-controls="lp-menu"
          aria-label={menuOpen ? t("landing.nav.closeMenu") : t("landing.nav.menu")} onClick={() => setMenuOpen(open => !open)}>
          <span aria-hidden="true" className="lp-menu-lines"><span /><span /></span>
        </button>
      </div>
      <nav id="lp-menu" className="lp-wrap lp-mobile-nav" hidden={!menuOpen} aria-label={t("landing.revamp.nav.mobile")}>
        {links}<a className="lp-nav-link" href="#limits" onClick={() => setMenuOpen(false)}>{t("landing.nav.limits")}</a>
        {access === "open" && <Link className="lp-nav-link" to="/register">{t("landing.cta.create")}</Link>}
        {access === "signedIn" && <Link className="lp-nav-link" to="/watchlist">{t("landing.cta.open")}</Link>}
      </nav>
    </header>
  );
}
