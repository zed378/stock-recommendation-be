import { useId, useState } from "react";
import { useI18n } from "../../i18n/context";
import { demoData, type DemoEvidenceSide } from "../data/demoData";
import "./demo.css";

export function EvidenceToggle() {
  const { t } = useI18n();
  const [side, setSide] = useState<DemoEvidenceSide>("support");
  const id = useId();
  return (
    <section className="pub-demo-evidence" aria-labelledby={`${id}-heading`}>
      <div className="pub-demo-heading-row">
        <h4 id={`${id}-heading`}>{t("landing.demo.evidence.title")}</h4>
        <span className="pub-demo-label">{t("landing.demo.illustrative")}</span>
      </div>
      <div className="pub-demo-toggle" role="group" aria-label={t("landing.demo.evidence.choose")}>
        {(["support", "conflict"] as const).map((value) => (
          <button key={value} type="button" aria-pressed={side === value} aria-controls={`${id}-content`} onClick={() => setSide(value)}>
            {t(`landing.demo.evidence.${value}`)}
          </button>
        ))}
      </div>
      <div id={`${id}-content`} className="pub-demo-evidence-content" aria-live="polite" aria-atomic="true">
        <ul>{demoData.evidence[side].map((key) => <li key={key}>{t(key)}</li>)}</ul>
      </div>
      <p className="pub-demo-note">{t("landing.demo.evidence.note")}</p>
    </section>
  );
}
