import { useI18n } from "@/i18n/context";
import { SectionIllustration } from "./SectionIllustration";
import { REPOSITORY } from "../content/status";

export function LimitsSection() {
  const { t } = useI18n();
  return <section id="limits" className="lp-light lp-section" aria-labelledby="lp-limits-title"><div className="lp-wrap lp-editorial-grid">
    <div className="lp-section-intro"><p className="lp-kicker">{t("landing.revamp.limits.kicker")}</p><h2 id="lp-limits-title" className="lp-display">{t("landing.revamp.limits.title")}</h2><p>{t("landing.revamp.limits.lead")}</p><a className="lp-text-link" href={`${REPOSITORY}/blob/main/tests/test_architecture_constraints.py`}>{t("landing.limits.proof")}<span aria-hidden="true">↗</span></a><SectionIllustration scene="limits" /></div>
    <dl className="lp-limits-list">{(["decisions", "data", "coverage", "ai"] as const).map(item => <div key={item}><dt>{t(`landing.revamp.limits.${item}.title`)}</dt><dd>{t(`landing.revamp.limits.${item}.body`)}</dd></div>)}</dl>
  </div></section>;
}
