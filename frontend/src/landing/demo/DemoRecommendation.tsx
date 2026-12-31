import { useId, useState } from "react";
import { useI18n } from "../../i18n/context";
import { demoData, type DemoAnalysisMode } from "../data/demoData";
import { ConfidenceBreakdown } from "./ConfidenceBreakdown";
import { DemoChart } from "./DemoChart";
import { EvidenceToggle } from "./EvidenceToggle";
import "./demo.css";

export function DemoRecommendation() {
  const { t, n, dateTime } = useI18n();
  const [mode, setMode] = useState<DemoAnalysisMode>("standard");
  const id = useId();
  return (
    <article className="pub-demo" aria-labelledby={`${id}-heading`}>
      <header className="pub-demo-header">
        <div>
          <span className="pub-demo-label">{t("landing.demo.illustrative")}</span>
          <h3 id={`${id}-heading`}><span className="pub-demo-symbol">{demoData.symbol}</span> <span>{t("landing.demo.issuer")}</span></h3>
          <p className="pub-demo-note">{t("landing.demo.fictional")}</p>
        </div>
        <dl className="pub-demo-summary">
          <div><dt>{t("landing.demo.recommendation")}</dt><dd>{t("landing.demo.watch")}</dd></div>
          <div><dt>{t("landing.demo.confidence.label")}</dt><dd className="pub-demo-score">{n(demoData.confidence)}<span>/100</span></dd></div>
        </dl>
      </header>
      <div className="pub-demo-body">
        <div className="pub-demo-research">
          <div className="pub-demo-toggle" role="group" aria-label={t("landing.demo.analysis.choose")}>
            {(["standard", "tradingAgents"] as const).map((value) => (
              <button key={value} type="button" aria-pressed={mode === value} aria-controls={`${id}-analysis`} onClick={() => setMode(value)}>
                {t(`landing.demo.analysis.${value}`)}
              </button>
            ))}
          </div>
          <section id={`${id}-analysis`} className="pub-demo-analysis" aria-live="polite" aria-atomic="true" aria-labelledby={`${id}-analysis-heading`}>
            <h4 id={`${id}-analysis-heading`}>{t(`landing.demo.analysis.${mode}.title`)}</h4>
            <p>{t(`landing.demo.analysis.${mode}.body`)}</p>
            <p className="pub-demo-note">{t(`landing.demo.analysis.${mode}.status`)}</p>
          </section>
          <DemoChart />
        </div>
        <div className="pub-demo-detail">
          <EvidenceToggle />
          <ConfidenceBreakdown />
        </div>
      </div>
      <footer className="pub-demo-footer">
        <p>{t("landing.demo.source")}</p>
        <p>{t("landing.demo.timestamp")} <time dateTime={demoData.timestamp}>{dateTime(demoData.timestamp)}</time></p>
      </footer>
    </article>
  );
}
