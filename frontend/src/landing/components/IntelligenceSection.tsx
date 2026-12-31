import { useI18n } from "@/i18n/context";
import { SectionIllustration } from "./SectionIllustration";

export function IntelligenceSection() {
  const { t } = useI18n();
  return <section id="intelligence" className="lp-light lp-section lp-intelligence" aria-labelledby="lp-intelligence-title"><div className="lp-wrap">
    <div className="lp-editorial-grid"><div className="lp-section-intro"><p className="lp-kicker">{t("landing.revamp.intelligence.kicker")}</p><h2 id="lp-intelligence-title" className="lp-display">{t("landing.revamp.intelligence.title")}</h2><p>{t("landing.revamp.intelligence.lead")}</p><SectionIllustration scene="intelligence" /></div>
      <div className="lp-analysis-modes">{(["standard", "debate"] as const).map(mode => <article key={mode}><h3 className="lp-display">{t(`landing.revamp.intelligence.${mode}.title`)}</h3><p>{t(`landing.revamp.intelligence.${mode}.body`)}</p></article>)}<p className="lp-calculation-note">{t("landing.revamp.intelligence.calculations")}</p></div>
    </div>
    <div className="lp-ai-context" aria-labelledby="lp-ai-title"><div><p className="lp-kicker">{t("landing.revamp.ai.kicker")}</p><h3 id="lp-ai-title" className="lp-display">{t("landing.revamp.ai.title")}</h3><p>{t("landing.revamp.ai.body")}</p></div><ul>{(["agreement", "missing", "forecast"] as const).map(item => <li key={item}><span aria-hidden="true">↳</span><div><h4>{t(`landing.revamp.ai.${item}.title`)}</h4><p>{t(`landing.revamp.ai.${item}.body`)}</p></div></li>)}</ul></div>
  </div></section>;
}
