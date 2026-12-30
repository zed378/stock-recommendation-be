import type { RefObject } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { DecisionStack } from "@/landing/DecisionStack";
import type { RegistrationState } from "@/landing/useRegistrationStatus";

export const ACTION_CLASS =
  "min-h-11 items-center justify-center rounded-[3px] px-6 text-[0.9375rem] font-medium transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]";

const SECONDARY_LINK_CLASS =
  "inline-flex min-h-11 items-center text-[0.9375rem] text-[var(--lp-text)] underline decoration-[var(--lp-faint)] underline-offset-4 transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:decoration-[var(--lp-accent)] active:text-[var(--lp-accent)]";

export function RegistrationActions({
  state,
  className = "",
}: {
  state: RegistrationState;
  className?: string;
}) {
  const { t } = useI18n();

  if (state === "signedIn") {
    return (
      <div className={className}>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <Link
            to="/watchlist"
            className={`${ACTION_CLASS} inline-flex bg-[var(--lp-accent-fill)] text-[var(--lp-ink)] hover:bg-[var(--lp-accent)]`}
          >
            {t("landing.cta.open")}
          </Link>
          <a href="#kartu" className={SECONDARY_LINK_CLASS}>
            {t("landing.cta.seeCard")}
          </a>
        </div>
        {/* Reserves the closed-notice line so switching state never shifts vertical layout. */}
        <p className="mt-3 min-h-5 text-sm leading-5 text-[var(--lp-faint)]" aria-hidden="true" />
      </div>
    );
  }

  if (state === "open") {
    return (
      <div className={className}>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <Link
            to="/login?mode=signup"
            className={`${ACTION_CLASS} inline-flex bg-[var(--lp-accent-fill)] text-[var(--lp-ink)] hover:bg-[var(--lp-accent)]`}
          >
            {t("landing.cta.createAccount")}
          </Link>
          <a href="#kartu" className={SECONDARY_LINK_CLASS}>
            {t("landing.cta.seeCard")}
          </a>
        </div>
        <p className="mt-3 min-h-5 text-sm leading-5 text-[var(--lp-faint)]" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        <a
          href="#kartu"
          className={`${ACTION_CLASS} inline-flex bg-[var(--lp-accent-fill)] text-[var(--lp-ink)] hover:bg-[var(--lp-accent)]`}
        >
          {t("landing.cta.seeCard")}
        </a>
        <Link to="/login" className={SECONDARY_LINK_CLASS}>
          {t("landing.cta.signIn")}
        </Link>
      </div>
      <p className="mt-3 min-h-5 text-sm leading-5 text-[var(--lp-faint)]">
        {t("landing.cta.registrationClosed")}
      </p>
    </div>
  );
}

export function Hero({
  heroRef,
  stackRef,
  registrationState,
}: {
  heroRef: RefObject<HTMLElement | null>;
  stackRef: RefObject<HTMLDivElement | null>;
  registrationState: RegistrationState;
}) {
  const { t } = useI18n();
  return (
    <section ref={heroRef} aria-labelledby="lp-hero-title" className="relative overflow-x-clip">
      <div className="mx-auto grid max-w-[88rem] gap-12 px-5 pb-16 pt-12 sm:px-8 lg:grid-cols-12 lg:gap-4 lg:pb-28 lg:pt-24">
        <div className="min-w-0 lg:col-span-7 lg:self-center lg:pr-12">
          <h1
            id="lp-hero-title"
            className="lp-display text-[clamp(2rem,calc((100vw-40px)/8.1),2.75rem)] leading-[1.05] text-[var(--lp-text)] md:text-[clamp(2.75rem,5vw,4.3rem)]"
          >
            {t("landing.hero.titleA")}{" "}
            <em className="text-[var(--lp-accent)]">{t("landing.hero.titleEm")}</em>
            {t("landing.hero.titleB")}
          </h1>
          <p className="mt-8 max-w-[34rem] text-lg leading-7 text-[var(--lp-muted)]">
            {t("landing.hero.lead")}
          </p>
          <RegistrationActions state={registrationState} className="mt-10" />
          <p className="mt-4 text-sm text-[var(--lp-faint)]">{t("landing.hero.note")}</p>
        </div>

        <figure className="relative pt-10 sm:pt-8 lg:col-span-5 lg:-mr-10 lg:self-center lg:pt-0">
          <div className="mx-auto w-full max-w-[30rem] lg:max-w-none">
            <div className="relative aspect-[5/4]">
              <DecisionStack ref={stackRef} />
            </div>
          </div>
          <figcaption className="mt-2 max-w-[22rem] text-xs leading-relaxed text-[var(--lp-faint)] lg:-mt-4 lg:ml-auto lg:mr-14">
            {t("landing.hero.figure")}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
