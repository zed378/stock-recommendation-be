import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { SectionIllustration } from "./SectionIllustration";

export function PortfolioSection({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n();
  return <section id="portfolio" className="lp-paper lp-section" aria-labelledby="lp-portfolio-title"><div className="lp-wrap lp-editorial-grid">
    <div className="lp-section-intro"><p className="lp-kicker">{t("landing.revamp.portfolio.kicker")}</p><h2 id="lp-portfolio-title" className="lp-display">{t("landing.revamp.portfolio.title")}</h2><p>{t("landing.revamp.portfolio.lead")}</p>{signedIn && <Link className="lp-text-link" to="/portfolio">{t("landing.revamp.portfolio.open")}<span aria-hidden="true">↗</span></Link>}<SectionIllustration scene="portfolio" /></div>
    <div className="lp-portfolio-ledger"><p className="lp-ledger-caption">{t("landing.revamp.portfolio.caption")}</p><dl>{(["holdings", "exposure", "correlation", "risk"] as const).map(item => <div key={item}><dt>{t(`landing.revamp.portfolio.${item}.title`)}</dt><dd>{t(`landing.revamp.portfolio.${item}.body`)}</dd></div>)}</dl><p className="lp-ledger-note">{t("landing.revamp.portfolio.note")}</p></div>
  </div></section>;
}
