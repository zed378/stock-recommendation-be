import { Component, lazy, Suspense, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/context";
import { SectionIllustration } from "./SectionIllustration";

const DemoRecommendation = lazy(() => import("../demo/DemoRecommendation").then(module => ({ default: module.DemoRecommendation })));

class DemoBoundary extends Component<{ children: ReactNode; message: string; reloadLabel: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    return this.state.failed ? <div role="alert" className="lp-preview-loading">
      <p>{this.props.message}</p>
      <button className="lp-button" type="button" onClick={() => window.location.reload()}>{this.props.reloadLabel}</button>
    </div> : this.props.children;
  }
}

export function ProductPreview() {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  const loading = <div className="lp-preview-loading" role="status"><p>{t("landing.revamp.illustrative")}</p><p className="lp-display">{t("landing.revamp.preview.loading")}</p></div>;
  return (
    <section id="platform" className="lp-light lp-section lp-preview-section" aria-labelledby="lp-preview-title"><div className="lp-wrap">
      <div className="lp-section-heading"><div><p className="lp-kicker">{t("landing.revamp.preview.kicker")}</p><h2 id="lp-preview-title" className="lp-display">{t("landing.revamp.preview.title")}</h2></div><p>{t("landing.revamp.preview.lead")}</p></div>
      <div className="lp-preview-reserved"><DemoBoundary message={t("landing.revamp.preview.failed")} reloadLabel={t("trader.routeError.reload")}><Suspense fallback={loading}>{ready ? <DemoRecommendation /> : <div className="lp-preview-cover"><div><p className="lp-kicker">{t("landing.revamp.illustrative")}</p><p className="lp-display">{t("landing.revamp.preview.cover")}</p><p>{t("landing.revamp.preview.coverBody")}</p><SectionIllustration scene="preview" /><button className="lp-button" type="button" data-testid="open-research-demo" onClick={() => setReady(true)}>{t("landing.revamp.preview.open")}<span aria-hidden="true">↗</span></button></div><dl><div><dt>{t("landing.revamp.preview.evidence")}</dt><dd>{t("landing.revamp.preview.evidenceBody")}</dd></div><div><dt>{t("landing.revamp.preview.analysis")}</dt><dd>{t("landing.revamp.preview.analysisBody")}</dd></div><div><dt>{t("landing.revamp.preview.context")}</dt><dd>{t("landing.revamp.preview.contextBody")}</dd></div></dl></div>}</Suspense></DemoBoundary></div>
    </div></section>
  );
}
