import { useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import type { Access } from "../EntryActions";

export function Hero({ access }: { access: Access }) {
  const { t } = useI18n();
  const [evidence, setEvidence] = useState("support");
  const factors = [
    ["support", "+", "landing.card.factor.support"],
    ["against", "−", "landing.card.factor.against"],
    ["coverage", "↳", "landing.confidence.coverage.name"],
  ] as const;
  return (
    <section className="lp-hero" aria-labelledby="lp-hero-title"><div className="lp-wrap lp-hero-grid">
      <div className="lp-hero-copy"><p className="lp-eyebrow">{t("landing.revamp.hero.eyebrow")}</p>
        <h1 id="lp-hero-title" className="lp-display"><span>{t("landing.revamp.hero.titleA")}</span><span>{t("landing.revamp.hero.titleB")}</span></h1>
        <p className="lp-hero-lead">{t("landing.revamp.hero.lead")}</p>
        <div className="lp-actions" data-access=""><a className="lp-button" href="#platform">{t("landing.revamp.hero.explore")}<span aria-hidden="true">↓</span></a>
          <Link className="lp-text-link" to={access === "signedIn" ? "/watchlist" : "/login"}>{t(access === "signedIn" ? "landing.cta.open" : "landing.cta.signInShort")}</Link>
        </div>
      </div>
        <figure className="lp-hero-note" aria-labelledby="lp-note-title" data-evidence={evidence}>
          <div className="lp-lens-stage">
            <svg className="lp-lens-art" viewBox="0 0 560 280" role="img" aria-label={t("landing.revamp.hero.illustration")}>
              <use href="/illustrations/research-lens.svg#scene" />
            </svg>
            <div className="lp-lens-labels lp-mono" aria-hidden="true"><span>{t("landing.revamp.hero.inputs")}</span><span>{t("landing.revamp.hero.note")}</span></div>
          </div>
          <figcaption className="lp-note-sheet">
          <div className="lp-note-cap"><span>{t("landing.revamp.hero.note")}</span><span>{t("landing.revamp.illustrative")}</span></div>
        <div className="lp-note-heading"><div><p className="lp-mono">DEMO-A</p><h2 id="lp-note-title" className="lp-display">{t("landing.revamp.hero.issuer")}</h2></div><span className="lp-note-stance">{t("landing.stance.watchlist")}</span></div>
        <p className="lp-note-summary">{t("landing.revamp.hero.summary")}</p>
          <p className="lp-note-hint">{t("landing.revamp.hero.interact")}</p>
          <dl className="lp-note-evidence">{factors.map(([id, sign, label]) => (
            <div key={id} data-selected={evidence === id}>
              <dt><button type="button" aria-pressed={evidence === id} aria-describedby={`lp-factor-${id}`} onClick={() => setEvidence(id)}><span aria-hidden="true">{sign}</span>{t(label)}<span className="lp-factor-arrow" aria-hidden="true">↗</span></button></dt>
              <dd id={`lp-factor-${id}`}>{t(`landing.revamp.hero.${id}`)}</dd>
            </div>
          ))}</dl><p className="lp-note-footer">{t("landing.revamp.hero.sampleNote")}</p>
          </figcaption>
      </figure>
    </div><div className="lp-wrap lp-hero-foot"><span>{t("landing.revamp.hero.market")}</span><span>{t("landing.revamp.hero.boundary")}</span><span className="lp-mono">01 / 08</span></div></section>
  );
}
