import { useI18n, type MessageKey } from "@/i18n/context";
import { TRADER_STATUS } from "@/landing/content/status";

const EXCLUDED = ["engine", "broker", "endpoint", "table", "vocabulary"] as const;
const ARCH_TESTS_URL =
  "https://github.com/zed378/stock-recommendation-be/blob/main/tests/test_architecture_constraints.py";

export function Limits() {
  const { locale, t } = useI18n();
  return (
    <section id="batas" aria-labelledby="lp-limits-title" className="lp-paper">
      <div className="mx-auto max-w-[88rem] px-5 py-20 sm:px-8 lg:py-28">
        <h2
          id="lp-limits-title"
          className="lp-display lp-reveal max-w-4xl text-[clamp(2.2rem,5.4vw,4.8rem)] leading-[1.04]"
        >
          {t("landing.limits.titleA")} <em>{t("landing.limits.titleEm")}</em>
          {t("landing.limits.titleB")}
        </h2>

        <div className="mt-14 grid gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="lp-reveal lg:col-span-7">
            <p className="lp-muted max-w-xl leading-relaxed">{t("landing.limits.lead")}</p>
            <p className="mt-3">
              <a
                href={ARCH_TESTS_URL}
                className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--lp-paper-accent)] underline underline-offset-4 transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[var(--lp-paper-text)] active:text-[var(--lp-paper-text)]"
              >
                {t("landing.limits.testsLink")}
              </a>
            </p>
            <ul className="mt-6">
              {EXCLUDED.map((key) => (
                <li
                  key={key}
                  className="lp-row flex items-baseline justify-between gap-6 py-4"
                >
                  <span className="lp-display text-[1.5rem] leading-tight">
                    {t(`landing.limits.item.${key}` as MessageKey)}
                  </span>
                  <span className="lp-muted shrink-0 text-sm">{t("landing.limits.none")}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lp-reveal lg:col-span-4 lg:col-start-9 lg:pt-3">
            <h3 className="font-medium">{t("landing.trader.title")}</h3>
            <p className="lp-muted mt-3 leading-relaxed">{TRADER_STATUS.summary[locale]}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
