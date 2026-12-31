import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { REPOSITORY } from "../content/status";
import { LANDING_NAV } from "../data/navigation";

export function LandingFooter({ signedIn, build }: { signedIn: boolean; build?: string }) {
  const { t } = useI18n();
  return <footer className="lp-footer"><div className="lp-wrap"><div className="lp-footer-grid"><div><a href="#main-content" className="lp-brand" aria-label={t("app.shortName")}><img src="/logo-symbol.svg" alt="" width="28" height="28" /><span>{t("app.shortName")}</span></a><p className="lp-footer-position">{t("landing.revamp.footer.position")}</p><p className="lp-legal">{t("disclaimer.long")}</p></div><nav aria-label={t("landing.footer.label")}>{LANDING_NAV.map(({ id, label }) => <a key={id} className="lp-nav-link" href={`#${id}`}>{t(label)}</a>)}<a className="lp-nav-link" href="#limits">{t("landing.nav.limits")}</a><Link className="lp-nav-link" to={signedIn ? "/watchlist" : "/login"}>{t(signedIn ? "landing.cta.open" : "landing.footer.login")}</Link><a className="lp-nav-link" href={REPOSITORY}>{t("landing.footer.source")}</a></nav></div><div className="lp-footer-base"><span suppressHydrationWarning>{t("landing.footer.copyright", { year: new Date().getFullYear() })}</span><span>{build ? t("landing.footer.build", { version: build }) : t("landing.footer.development")}</span></div></div></footer>;
}
