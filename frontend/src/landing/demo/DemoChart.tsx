import { useId } from "react";
import { useI18n } from "../../i18n/context";
import { demoData } from "../data/demoData";
import "./demo.css";

function line(values: readonly number[], start: number, end: number): string {
  return values.map((value, index) => {
    const x = start + index * (end - start) / (values.length - 1);
    const y = 180 - (value - 96) * 10;
    return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
}

export function DemoChart() {
  const { t } = useI18n();
  const id = useId();
  return (
    <figure className="pub-demo-chart" aria-labelledby={`${id}-heading`}>
      <figcaption className="pub-demo-heading-row">
        <span id={`${id}-heading`}>{t("landing.demo.chart.title")}</span>
        <span className="pub-demo-label">{t("landing.demo.illustrative")}</span>
      </figcaption>
      <svg viewBox="0 0 560 208" role="img" aria-labelledby={`${id}-title ${id}-description`}>
        <title id={`${id}-title`}>{t("landing.demo.chart.title")}</title>
        <desc id={`${id}-description`}>{t("landing.demo.chart.description")}</desc>
        <g className="pub-demo-chart-grid" aria-hidden="true">
          {[40, 100, 160].map((y) => <line key={y} x1="16" y1={y} x2="544" y2={y} />)}
        </g>
        <line className="pub-demo-chart-boundary" x1="348" y1="16" x2="348" y2="192" aria-hidden="true" />
        <path className="pub-demo-chart-history" data-series="historical" d={line(demoData.historical, 16, 348)} />
        <path className="pub-demo-chart-projection" data-series="projected" d={line(demoData.projected, 348, 544)} strokeDasharray="7 6" />
      </svg>
      <div className="pub-demo-chart-legend">
        <span><span className="pub-demo-line-sample" aria-hidden="true" />{t("landing.demo.chart.historical")}</span>
        <span><span className="pub-demo-line-sample is-projected" aria-hidden="true" />{t("landing.demo.chart.projected")}</span>
      </div>
      <p className="pub-demo-note">{t("landing.demo.chart.note")}</p>
    </figure>
  );
}
