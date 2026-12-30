import { useI18n } from "@/i18n/context";
import { RegistrationActions } from "@/landing/sections/Hero";
import type { RegistrationState } from "@/landing/useRegistrationStatus";

export function Closing({ registrationState }: { registrationState: RegistrationState }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="lp-closing-title" className="border-t border-[var(--lp-line)]">
      <div className="mx-auto max-w-[88rem] px-5 py-16 sm:px-8 lg:py-24">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6">
            <h2
              id="lp-closing-title"
              className="lp-display text-[clamp(2rem,4.4vw,3.8rem)] leading-[1.02] text-[var(--lp-text)]"
            >
              {t("landing.closing.title")}
            </h2>
          </div>
          <div className="lg:col-span-6 lg:justify-self-end">
            <RegistrationActions state={registrationState} />
          </div>
        </div>
      </div>
    </section>
  );
}
