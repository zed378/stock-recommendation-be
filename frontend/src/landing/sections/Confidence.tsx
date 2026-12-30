import { useI18n, type MessageKey } from "@/i18n/context";

const COMPONENTS = ["coverage", "agreement", "balance"] as const;

export function Confidence() {
  const { t } = useI18n();
  return (
    <section id="keyakinan" aria-labelledby="lp-confidence-title">
      <div className="mx-auto max-w-[88rem] px-5 py-16 sm:px-8 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
          <div className="lp-reveal lg:col-span-6">
            <h2
              id="lp-confidence-title"
              className="lp-display text-[clamp(1.9rem,3.8vw,3.1rem)] leading-[1.05]"
            >
              {t("landing.confidence.title")}
            </h2>
          </div>
          <div className="lp-reveal lg:col-span-6">
            <p className="text-[1.05rem] font-medium leading-relaxed text-[var(--lp-text)]">
              {t("landing.confidence.note")}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--lp-muted)]">
              {t("landing.confidence.cap")}
            </p>
          </div>
        </div>

        <dl className="mt-12 grid gap-8 sm:grid-cols-3">
          {COMPONENTS.map((key) => (
            <div key={key} className="lp-reveal border-t border-[var(--lp-line)] pt-5">
              <dt className="lp-display text-[1.55rem] leading-tight text-[var(--lp-text)]">
                {t(`landing.confidence.${key}.name` as MessageKey)}
              </dt>
              <dd className="mt-2 text-[0.95rem] leading-relaxed text-[var(--lp-muted)]">
                {t(`landing.confidence.${key}.body` as MessageKey)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
