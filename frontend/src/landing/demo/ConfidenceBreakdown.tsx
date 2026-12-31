import { useId } from "react";
import { useI18n } from "../../i18n/context";
import { demoData } from "../data/demoData";
import "./demo.css";

export function ConfidenceBreakdown() {
  const { t, n } = useI18n();
  const id = useId();
  return (
    <section className="pub-demo-confidence" aria-labelledby={`${id}-heading`}>
      <div className="pub-demo-heading-row">
        <h4 id={`${id}-heading`}>{t("landing.demo.confidence.title")}</h4>
        <span className="pub-demo-label">{t("landing.demo.illustrative")}</span>
      </div>
      <p className="pub-demo-note">{t("landing.demo.confidence.weights")}</p>
      <dl className="pub-demo-weights">
        {demoData.weights.map(({ key, weight }) => (
          <div key={key}>
            <dt>{t(`landing.demo.confidence.${key}`)}</dt>
            <dd>
              {n(weight)}%
              <span className="pub-demo-weight-bar" aria-hidden="true"><span style={{ width: `${weight}%` }} /></span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="pub-demo-note">{t("landing.demo.confidence.meaning")}</p>
    </section>
  );
}
