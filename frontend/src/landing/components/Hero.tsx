import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import type { Access } from "../EntryActions";

export function Hero({ access }: { access: Access }) {
  const { t } = useI18n();
  return (
    <section className="lp-hero" aria-labelledby="lp-hero-title"><div className="lp-wrap lp-hero-grid">
      <div className="lp-hero-copy"><p className="lp-eyebrow">{t("landing.revamp.hero.eyebrow")}</p>
        <h1 id="lp-hero-title" className="lp-display"><span>{t("landing.revamp.hero.titleA")}</span><span>{t("landing.revamp.hero.titleB")}</span></h1>
        <p className="lp-hero-lead">{t("landing.revamp.hero.lead")}</p>
        <div className="lp-actions" data-access=""><a className="lp-button" href="#platform">{t("landing.revamp.hero.explore")}<span aria-hidden="true">↓</span></a>
          <Link className="lp-text-link" to={access === "signedIn" ? "/watchlist" : "/login"}>{t(access === "signedIn" ? "landing.cta.open" : "landing.cta.signInShort")}</Link>
        </div>
      </div>
      <figure className="lp-hero-note" aria-labelledby="lp-note-title">
        <figcaption className="lp-note-cap"><span>{t("landing.revamp.hero.note")}</span><span>{t("landing.revamp.illustrative")}</span></figcaption>
        <div className="lp-note-heading"><div><p className="lp-mono">DEMO-A</p><h2 id="lp-note-title" className="lp-display">{t("landing.revamp.hero.issuer")}</h2></div><span className="lp-note-stance">{t("landing.stance.watchlist")}</span></div>
        <p className="lp-note-summary">{t("landing.revamp.hero.summary")}</p>
        <dl className="lp-note-evidence">
          <div><dt><span aria-hidden="true">+</span>{t("landing.card.factor.support")}</dt><dd>{t("landing.revamp.hero.support")}</dd></div>
          <div><dt><span aria-hidden="true">−</span>{t("landing.card.factor.against")}</dt><dd>{t("landing.revamp.hero.against")}</dd></div>
          <div><dt><span aria-hidden="true">↳</span>{t("landing.confidence.coverage.name")}</dt><dd>{t("landing.revamp.hero.coverage")}</dd></div>
        </dl><p className="lp-note-footer">{t("landing.revamp.hero.sampleNote")}</p>
      </figure>
    </div><div className="lp-wrap lp-hero-foot"><span>{t("landing.revamp.hero.market")}</span><span>{t("landing.revamp.hero.boundary")}</span><span className="lp-mono">01 / 08</span></div></section>
  );
}
