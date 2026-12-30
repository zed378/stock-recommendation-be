import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/context";
import { DecisionStack } from "../DecisionStack";

const LAYERS = ["data", "indicators", "analysis", "check", "calibration"] as const;

export function Layers() {
  const { t } = useI18n();
  const list = useRef<HTMLOListElement>(null);
  const [layer, setLayer] = useState(0);

  useEffect(() => {
    if (!list.current || typeof IntersectionObserver === "undefined") return;
    const steps = list.current.querySelectorAll<HTMLElement>("[data-step]");
    let watch: IntersectionObserver;
    const observe = () => {
      watch?.disconnect();
      const inset = Math.floor(window.innerHeight * 0.47);
      watch = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) setLayer(Number((entry.target as HTMLElement).dataset.step));
        }
      }, { rootMargin: `-${inset}px 0px` });
      steps.forEach(node => watch.observe(node));
    };
    observe();
    window.addEventListener("resize", observe);
    return () => {
      window.removeEventListener("resize", observe);
      watch.disconnect();
    };
  }, []);

  return (
    <section id="lapisan" aria-labelledby="lp-layers-title">
      <div className="lp-wrap lp-columns grid gap-8 py-14 lg:grid-cols-12 lg:gap-10 lg:py-24">
        <div className="lg:col-span-5">
          <div className="lp-figure lg:sticky lg:top-24">
            <h2 id="lp-layers-title" className="lp-display max-w-md">
              {t("landing.layers.title")}
            </h2>
            <DecisionStack placement="below-heading" active={layer} />
          </div>
        </div>
        <div className="lg:col-span-7">
          <ol ref={list}>
            {LAYERS.map((key, i) => (
              <li key={key} data-step={i} aria-current={layer === i ? "step" : undefined} className="lp-row lp-step">
                <span className="lp-display" aria-hidden="true">{i + 1}</span>
                <h3 className="lp-display">{t(`landing.layer.${key}.name`)}</h3>
                <p className="lp-muted max-w-xl leading-relaxed">{t(`landing.layer.${key}.body`)}</p>
              </li>
            ))}
          </ol>
          <aside className="lp-optional mt-8 max-w-xl">
            <h3 className="font-semibold">{t("landing.layers.optional")}</h3>
            <p className="lp-muted mt-2">{t("landing.layers.forecast")}</p>
            <p className="lp-muted mt-2">{t("landing.layers.debate")}</p>
          </aside>
        </div>
      </div>
    </section>
  );
}
