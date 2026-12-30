import { useRef } from "react";
import { useI18n } from "@/i18n/context";
import { DecisionStack } from "../DecisionStack";
import { useStackMotion } from "../useStackMotion";
import { EntryActions, type Access } from "../EntryActions";

export function Hero({ access }: { access: Access }) {
  const { t } = useI18n();
  const hero = useRef<HTMLElement>(null);
  const heroStack = useRef<HTMLDivElement>(null);
  useStackMotion(heroStack, hero);

  return (
    <section ref={hero} aria-labelledby="lp-hero-title" className="relative overflow-hidden">
      <div className="lp-wrap lp-columns grid gap-6 pb-12 pt-10 lg:grid-cols-12 lg:gap-4 lg:pb-24 lg:pt-20">
        <div className="lp-intro min-w-0 lg:col-span-7 lg:self-center lg:pr-12">
          <h1 id="lp-hero-title" className="lp-display">
            {`${t("landing.hero.titleA")} `}
            <em className="text-[var(--lp-accent)]">{t("landing.hero.titleEm")}</em>
            {t("landing.hero.titleB")}
          </h1>
          <p className="lp-muted mt-6 max-w-[34rem] text-base leading-relaxed sm:text-lg">
            {t("landing.hero.lead")}
          </p>
          <EntryActions access={access} />
          <p className="mt-3 text-sm text-[var(--lp-faint)]">{t("landing.hero.note")}</p>
        </div>

        <figure className="mx-auto w-full max-w-[34rem] lg:col-span-5 lg:self-center">
          <DecisionStack ref={heroStack} placement="hero" />
          <figcaption className="mt-2 text-center text-xs leading-relaxed text-[var(--lp-faint)]">
            {t("landing.hero.figure")}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
