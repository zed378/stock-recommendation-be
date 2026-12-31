import { useI18n } from "@/i18n/context";
import { SectionIllustration } from "./SectionIllustration";

export function EvidenceSection() {
  const { t } = useI18n();
  return <section id="evidence" className="lp-section lp-evidence" aria-labelledby="lp-evidence-title"><div className="lp-wrap lp-editorial-grid">
    <div className="lp-section-intro"><p className="lp-kicker">{t("landing.revamp.evidence.kicker")}</p><h2 id="lp-evidence-title" className="lp-display">{t("landing.revamp.evidence.title")}</h2><p>{t("landing.revamp.evidence.lead")}</p><SectionIllustration scene="evidence" /></div>
    <div><dl className="lp-confidence-method">{(["coverage", "agreement", "balance"] as const).map((part, i) => <div key={part}><dt><span className="lp-mono">{i === 2 ? "20%" : "40%"}</span>{t(`landing.confidence.${part}.name`)}</dt><dd>{t(`landing.confidence.${part}.body`)}</dd></div>)}</dl><p className="lp-confidence-boundary">{t("landing.revamp.evidence.boundary")}</p><p className="lp-evidence-note">{t("landing.revamp.evidence.missing")}</p></div>
  </div></section>;
}
