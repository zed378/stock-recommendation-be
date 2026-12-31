import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { SectionIllustration } from "./SectionIllustration";

const AREAS = ["market", "screen", "technical", "fundamental", "news", "watchlist", "monitor"] as const;
export function ResearchSection({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n();
  return <section id="research" className="lp-light lp-section lp-research" aria-labelledby="lp-research-title"><div className="lp-wrap lp-editorial-grid">
    <div className="lp-section-intro"><p className="lp-kicker">{t("landing.revamp.research.kicker")}</p><h2 id="lp-research-title" className="lp-display">{t("landing.revamp.research.title")}</h2><p>{t("landing.revamp.research.lead")}</p>{signedIn && <Link className="lp-text-link" to="/market-overview">{t("landing.revamp.research.open")}<span aria-hidden="true">↗</span></Link>}<SectionIllustration scene="research" /></div>
    <dl className="lp-research-list">{AREAS.map((area, i) => <div key={area}><dt><span className="lp-mono" aria-hidden="true">0{i + 1}</span>{t(`landing.revamp.research.${area}.title`)}</dt><dd>{t(`landing.revamp.research.${area}.body`)}</dd></div>)}</dl>
  </div></section>;
}
