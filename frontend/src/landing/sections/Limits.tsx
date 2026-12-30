import { useI18n } from "@/i18n/context";
import { REPOSITORY, TRADER_STATUS } from "../content/status";

const EXCLUDED = ["engine", "broker", "endpoint", "table", "button"] as const;

export function Limits() {
  const { t } = useI18n();
  return (
    <section id="batas" aria-labelledby="lp-limits-title" className="lp-paper">
      <div className="lp-wrap py-14 lg:py-24">
        <h2 id="lp-limits-title" className="lp-display lp-major lp-reveal max-w-4xl">
          {`${t("landing.limits.titleA")} `}<em>{t("landing.limits.titleEm")}</em>
          {t("landing.limits.titleB")}
        </h2>
        <div className="lp-columns mt-8 grid gap-8 lg:mt-12 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-7">
            <p className="lp-muted max-w-xl leading-relaxed">{t("landing.limits.lead")}</p>
            <ul className="mt-6">
              {EXCLUDED.map((key) => (
                <li key={key} className="lp-row flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4">
                  <span className="lp-display text-2xl">{t(`landing.limits.item.${key}`)}</span>
                  <span className="lp-muted text-sm">{t("landing.limits.none")}</span>
                </li>
              ))}
            </ul>
            <a href={`${REPOSITORY}/blob/HEAD/tests/test_architecture_constraints.py`}
              className="mt-4 inline-flex min-h-11 items-center text-[var(--lp-paper-accent)] underline underline-offset-4">
              {t("landing.limits.proof")}
            </a>
          </div>
          <div className="lg:col-span-4 lg:col-start-9">
            <h3 className="font-semibold">{t(TRADER_STATUS.title)}</h3>
            <p className="lp-muted mt-3 leading-relaxed">
              {t(TRADER_STATUS.summary)} <time className="whitespace-nowrap" dateTime={TRADER_STATUS.lastChecked}>{TRADER_STATUS.lastChecked}</time>.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
