import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";

const WORKSPACES = [
  { to: "/dashboard", key: "dashboard" },
  { to: "/watchlist", key: "watchlist" },
  { to: "/picks", key: "picks" },
  { to: "/market-overview", key: "marketOverview" },
  { to: "/portfolio", key: "portfolio" },
  { to: "/monitoring", key: "monitoring" },
] as const;

export function Features({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n();
  return (
    <section id="ruang" aria-labelledby="lp-spaces-title">
      <div className="lp-wrap lp-columns grid gap-8 py-14 lg:grid-cols-12 lg:gap-10 lg:py-24">
        <div className="lg:col-span-4">
          <h2 id="lp-spaces-title" className="lp-display">
            {t("landing.spaces.title")}
          </h2>
          {!signedIn && <p className="lp-muted mt-4 max-w-sm leading-relaxed">{t("landing.spaces.lead")}</p>}
        </div>
        <ul className="lg:col-span-8">
          {WORKSPACES.map(({ key, to }) => {
            const task = (
              <>
                <span className="lp-index-name lp-display">{t(`landing.spaces.${key}.desc`)}</span>
                <span className="lp-muted">{t(`landing.spaces.${key}.name`)}</span>
              </>
            );
            return (
              <li key={key} className="lp-row">
                {signedIn ? <Link to={to} className="lp-index-link">{task}</Link> : <div className="lp-index-link">{task}</div>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
