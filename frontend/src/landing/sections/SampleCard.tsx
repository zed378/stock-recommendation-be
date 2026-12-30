import { useState } from "react";
import { useI18n, type MessageKey } from "@/i18n/context";

// The six annotated parts of the decision card, matching RecommendationResponse.
const PARTS = ["stance", "confidence", "factors", "scenarios", "levels", "trace"] as const;
type Part = (typeof PARTS)[number];

const STANCES: ReadonlyArray<MessageKey> = [
  "landing.stance.strongBuy",
  "landing.stance.buy",
  "landing.stance.watchlist",
  "landing.stance.hold",
  "landing.stance.reduce",
  "landing.stance.sell",
];

function FieldLabel({ n, text }: { n?: number; text: string }) {
  return (
    <span className="flex items-center gap-2 text-sm font-medium">
      {n !== undefined && <span className="lp-index text-[var(--lp-paper-accent)]">{n}</span>}
      {text}
    </span>
  );
}

function MobileRule({ text }: { text: string }) {
  return (
    <p className="lp-muted mt-3 border-t border-[var(--lp-paper-line)] pt-3 text-sm leading-relaxed lg:hidden">
      {text}
    </p>
  );
}

export function SampleCard() {
  const { t } = useI18n();
  const [selected, setSelected] = useState<Part | null>(null);
  const [hovered, setHovered] = useState<Part | null>(null);
  const active = hovered ?? selected;

  const lit = (...names: Part[]) => (active !== null && names.includes(active) ? "true" : "false");

  return (
    <section id="kartu" aria-labelledby="lp-card-title" className="lp-paper">
      <div className="mx-auto grid max-w-[88rem] gap-12 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:gap-10 lg:py-28">
        <div className="lp-reveal lg:col-span-5">
          <h2
            id="lp-card-title"
            className="lp-display text-[clamp(2rem,4.2vw,3.6rem)] leading-[1.02]"
          >
            {t("landing.card.title")}
          </h2>
          <p className="lp-muted mt-6 max-w-md leading-relaxed">
            {t("landing.card.lead")}{" "}
            <span className="hidden lg:inline">{t("landing.card.leadInteractive")}</span>
          </p>

          <ol className="mt-10 hidden border-t border-[var(--lp-paper-line)] lg:block">
            {PARTS.map((name, i) => {
              const isSelected = selected === name;
              return (
                <li key={name} className="border-b border-[var(--lp-paper-line)]">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelected((prev) => (prev === name ? null : name))}
                    onMouseEnter={() => setHovered(name)}
                    onMouseLeave={() => setHovered(null)}
                    className={`-mx-2 grid min-h-11 w-full grid-cols-[2rem_1fr] gap-x-3 rounded-[3px] px-2 py-4 text-left transition-colors ${
                      isSelected
                        ? "bg-[var(--lp-paper-raised)] shadow-[inset_0_0_0_1px_var(--lp-paper-accent)]"
                        : "hover:bg-[var(--lp-paper-raised)]/60 active:bg-[var(--lp-paper-raised)]"
                    }`}
                  >
                    <span className="lp-index mt-0.5 text-[var(--lp-paper-accent)]">{i + 1}</span>
                    <span>
                      <span className="block font-medium">
                        {t(`landing.part.${name}.name` as MessageKey)}
                      </span>
                      <span className="lp-muted mt-1 block text-[0.9375rem] leading-relaxed">
                        {t(`landing.part.${name}.rule` as MessageKey)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <p className="sr-only" aria-live="polite">
            {selected
              ? t("landing.card.selectedHint", {
                  name: t(`landing.part.${selected}.name` as MessageKey),
                })
              : ""}
          </p>
        </div>

        <figure className="lp-reveal lg:col-span-7">
          <div data-sample-card className="grid gap-3">
            <div className="lp-field flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <span className="lp-display text-2xl">{t("landing.card.sampleIssuer")}</span>
              {/* Permanent functional label so the sample cannot be mistaken for a real recommendation. */}
              <span className="rounded-[3px] border border-[var(--lp-paper-accent)] px-2 py-1 text-xs font-semibold tracking-wide text-[var(--lp-paper-accent)]">
                {t("landing.card.sampleBadge")}
              </span>
            </div>

            <div className="lp-field p-5" data-active={lit("stance")}>
              <FieldLabel n={1} text={t("landing.part.stance.name")} />
              <div className="mt-4 flex flex-wrap gap-2">
                {STANCES.map((key) => {
                  const isSample = key === "landing.stance.watchlist";
                  return (
                    <span
                      key={key}
                      aria-current={isSample ? "true" : undefined}
                      className={`rounded-[3px] border px-3 py-1.5 text-sm ${
                        isSample
                          ? "border-[var(--lp-paper-text)] bg-[var(--lp-paper)] font-semibold text-[var(--lp-paper-text)]"
                          : "border-[var(--lp-paper-line)] text-[var(--lp-paper-muted)]"
                      }`}
                    >
                      {t(key)}
                    </span>
                  );
                })}
              </div>
              <p className="lp-muted mt-3 text-sm">{t("landing.card.stanceNote")}</p>
              <MobileRule text={t("landing.part.stance.rule")} />
            </div>

            <div className="lp-field p-5" data-active={lit("confidence")}>
              <FieldLabel n={2} text={t("landing.part.confidence.name")} />
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <span className="text-sm font-medium">{t("landing.card.calibrated")}</span>
                  <p className="lp-muted mt-1 text-sm leading-relaxed">
                    {t("landing.card.sample.evidence")}
                  </p>
                </div>
                <div>
                  <span className="text-sm font-medium">{t("landing.card.reported")}</span>
                  <p className="lp-muted mt-1 text-sm leading-relaxed">
                    {t("landing.card.sample.reported")}
                  </p>
                </div>
              </div>
              <MobileRule text={t("landing.part.confidence.rule")} />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="lp-field p-4 xl:p-5" data-active={lit("factors")}>
                <FieldLabel n={3} text={t("landing.card.factor.support")} />
                <p className="lp-muted mt-3 text-sm leading-relaxed">{t("landing.card.sample.for")}</p>
              </div>
              <div className="lp-field p-4 xl:p-5" data-active={lit("factors")}>
                <FieldLabel text={t("landing.card.factor.against")} />
                <p className="lp-muted mt-3 text-sm leading-relaxed">{t("landing.card.sample.against")}</p>
              </div>
              <div className="lp-field p-4 xl:p-5" data-active={lit("factors")}>
                <FieldLabel text={t("landing.card.factor.risk")} />
                <p className="lp-muted mt-3 text-sm leading-relaxed">{t("landing.card.sample.risk")}</p>
                <MobileRule text={t("landing.part.factors.rule")} />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="lp-field p-5" data-active={lit("scenarios")}>
                <FieldLabel n={4} text={t("landing.card.scenario.up")} />
                <p className="lp-muted mt-3 text-sm leading-relaxed">{t("landing.card.sample.up")}</p>
              </div>
              <div className="lp-field p-5" data-active={lit("scenarios")}>
                <FieldLabel text={t("landing.card.scenario.down")} />
                <p className="lp-muted mt-3 text-sm leading-relaxed">{t("landing.card.sample.down")}</p>
                <MobileRule text={t("landing.part.scenarios.rule")} />
              </div>
            </div>

            <div className="lp-field p-5" data-active={lit("levels")}>
              <FieldLabel n={5} text={t("landing.part.levels.name")} />
              <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
                <div>
                  <dt className="text-sm font-medium">{t("landing.card.level.support")}</dt>
                  <dd className="lp-muted mt-1 text-sm">{t("landing.card.sample.levelMeasured")}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium">{t("landing.card.level.resistance")}</dt>
                  <dd className="lp-muted mt-1 text-sm">{t("landing.card.sample.levelMeasured")}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium">{t("landing.card.level.target")}</dt>
                  <dd className="lp-muted mt-1 text-sm">{t("landing.card.sample.levelNeutral")}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium">{t("landing.card.level.stop")}</dt>
                  <dd className="lp-muted mt-1 text-sm">{t("landing.card.sample.levelNeutral")}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium">{t("landing.card.sample.horizonLabel")}</dt>
                  <dd className="lp-muted mt-1 text-sm">{t("landing.card.sample.horizonValue")}</dd>
                </div>
              </dl>
              <MobileRule text={t("landing.part.levels.rule")} />
            </div>

            <div className="lp-field px-5 py-4" data-active={lit("trace")}>
              <div className="flex flex-wrap items-center gap-3">
                <FieldLabel n={6} text={t("landing.part.trace.name")} />
                <span className="lp-muted text-sm">{t("landing.card.traceFields")}</span>
              </div>
              <MobileRule text={t("landing.part.trace.rule")} />
            </div>
          </div>
          <figcaption className="lp-muted mt-4 text-sm">{t("landing.card.caption")}</figcaption>
        </figure>
      </div>
    </section>
  );
}
