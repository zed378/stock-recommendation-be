import { useI18n } from "@/i18n/context";
import { SectionIllustration } from "./SectionIllustration";

const STEPS = ["discover", "screen", "analyze", "interpret", "weigh", "monitor"] as const;
export function WorkflowSection() {
  const { t } = useI18n();
  return <section id="workflow" className="lp-section lp-workflow" aria-labelledby="lp-workflow-title"><div className="lp-wrap">
    <div className="lp-section-heading"><div><p className="lp-kicker">{t("landing.revamp.workflow.kicker")}</p><h2 id="lp-workflow-title" className="lp-display">{t("landing.revamp.workflow.title")}</h2></div><p>{t("landing.revamp.workflow.lead")}</p></div>
    <SectionIllustration scene="workflow" /><ol className="lp-workflow-list">{STEPS.map((step, i) => <li key={step}><span className="lp-mono lp-step-number" aria-hidden="true">0{i + 1}</span><h3 className="lp-display">{t(`landing.revamp.workflow.${step}.title`)}</h3><p>{t(`landing.revamp.workflow.${step}.body`)}</p></li>)}</ol>
  </div></section>;
}
