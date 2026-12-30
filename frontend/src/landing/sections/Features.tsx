import { Link } from "react-router-dom";
import { useI18n, type MessageKey } from "@/i18n/context";

const WORKSPACES = [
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
      <div className="mx-auto grid max-w-[88rem] gap-12 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:gap-10 lg:py-28">
        <div className="lg:col-span-4">
          <h2
            id="lp-spaces-title"
            className="lp-display text-[clamp(2rem,4.2vw,3.6rem)] leading-[1.02]"
          >
            {t("landing.spaces.title")}
          </h2>
          <p className="mt-6 max-w-sm leading-relaxed text-[var(--lp-muted)]">
            {t("landing.spaces.lead")}
          </p>
        </div>

        <ul className="lg:col-span-8">
          {WORKSPACES.map((item, i) => (
            <li key={item.key} className="lp-row">
              {signedIn ? (
                <Link
                  to={item.to}
                  className="lp-index-link grid sm:grid-cols-[3rem_minmax(0,1fr)_minmax(0,1.3fr)]"
                >
                  <span className="text-sm text-[var(--lp-faint)]">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="lp-index-name lp-display text-[1.65rem] leading-tight">
                    {t(`landing.spaces.${item.key}.name` as MessageKey)}
                  </span>
                  <span className="text-[0.95rem] leading-relaxed text-[var(--lp-muted)]">
                    {t(`landing.spaces.${item.key}.desc` as MessageKey)}
                  </span>
                </Link>
              ) : (
                <div className="grid items-baseline gap-x-6 gap-y-2 py-5 sm:grid-cols-[3rem_minmax(0,1fr)_minmax(0,1.3fr)]">
                  <span className="text-sm text-[var(--lp-faint)]">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="lp-display text-[1.65rem] leading-tight text-[var(--lp-text)]">
                    {t(`landing.spaces.${item.key}.name` as MessageKey)}
                  </span>
                  <span className="text-[0.95rem] leading-relaxed text-[var(--lp-muted)]">
                    {t(`landing.spaces.${item.key}.desc` as MessageKey)}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
