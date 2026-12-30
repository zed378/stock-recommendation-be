import { useRef } from "react";
import { useI18n, type MessageKey } from "@/i18n/context";
import { DecisionStack } from "@/landing/DecisionStack";
import { useStackMotion } from "@/landing/useStackMotion";

const LAYERS = ["data", "measurement", "analysis", "check", "calibration"] as const;
const OPTIONAL = ["forecast", "debate"] as const;

function DecisionStackAtRest({ active }: { active?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  useStackMotion(ref, zone, { rest: 0.85 });
  return (
    <div ref={zone} className="absolute inset-0">
      <DecisionStack ref={ref} active={active} placement="below-heading" />
    </div>
  );
}

export function Layers({ layer }: { layer: number }) {
  const { t } = useI18n();
  return (
    <section
      id="lapisan"
      aria-labelledby="lp-layers-title"
      className="border-t border-[var(--lp-line)]"
    >
      <div className="mx-auto grid max-w-[88rem] gap-10 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:gap-12 lg:py-28">
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-24">
            <h2
              id="lp-layers-title"
              className="lp-display max-w-md text-[clamp(2rem,4.2vw,3.6rem)] leading-[1.02]"
            >
              {t("landing.layers.title")}
            </h2>
            <div className="mx-auto mt-28 hidden w-full max-w-[30rem] lg:block">
              <div className="relative aspect-[6/5]">
                <DecisionStackAtRest active={layer} />
              </div>
            </div>
          </div>
          {/* Below lg the steps are read sequentially, so the stack appears once at rest with explicit top clearance. */}
          <div className="relative mx-auto mt-12 aspect-[6/5] w-full max-w-[22rem] lg:hidden">
            <DecisionStackAtRest />
          </div>
        </div>

        <div className="lg:col-span-7 lg:pt-2">
          <ol>
            {LAYERS.map((key, i) => (
              <li
                key={key}
                data-step={i}
                className="lp-row grid gap-3 py-8 sm:grid-cols-[4rem_1fr] lg:min-h-[28vh] lg:py-10"
              >
                <span className="lp-display text-3xl text-[var(--lp-accent)]" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3 className="lp-display text-[1.7rem] leading-tight">
                    {t(`landing.layer.${key}.name` as MessageKey)}
                  </h3>
                  <p className="mt-3 max-w-xl leading-relaxed text-[var(--lp-muted)]">
                    {t(`landing.layer.${key}.body` as MessageKey)}
                  </p>
                  {key === "data" && (
                    <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--lp-faint)]">
                      {t("landing.layer.data.delay")}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-10 border-t border-[var(--lp-line)] pt-8">
            <h3 className="text-sm font-semibold text-[var(--lp-accent)]">
              {t("landing.layers.optionalTitle")}
            </h3>
            <dl className="mt-5 grid gap-6 sm:grid-cols-2">
              {OPTIONAL.map((key) => (
                <div key={key} className="border-t border-[var(--lp-line)] pt-4">
                  <dt className="font-semibold text-[var(--lp-text)]">
                    {t(`landing.layers.optional.${key}.name` as MessageKey)}
                  </dt>
                  <dd className="mt-2 text-sm leading-relaxed text-[var(--lp-muted)]">
                    {t(`landing.layers.optional.${key}.body` as MessageKey)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
