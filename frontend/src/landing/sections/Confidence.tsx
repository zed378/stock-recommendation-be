import { useI18n } from "@/i18n/context";

export function Confidence() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="lp-confidence-title" className="lp-paper">
      <div className="lp-wrap pb-14 pt-8 lg:pb-24 lg:pt-16">
        <div className="lp-columns grid gap-4 border-t border-[var(--lp-paper-line)] pt-8 lg:grid-cols-12 lg:gap-10 lg:pt-12">
          <div className="lg:col-span-5">
            <h2 id="lp-confidence-title" className="lp-display">
              {t("landing.confidence.title")}
            </h2>
            <p className="mt-4 max-w-md leading-relaxed">{t("landing.confidence.meaning")}</p>
          </div>
          <dl className="lg:col-span-7">
            {(["coverage", "agreement", "balance"] as const).map(key => (
              <div key={key} className="lp-definition grid gap-x-4 gap-y-1 border-b border-[var(--lp-paper-line)] py-4">
                <dt className="font-semibold">{t(`landing.confidence.${key}.name`)}</dt>
                <dd className="lp-muted">{t(`landing.confidence.${key}.body`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
