import { useEffect } from "react";
import { preload } from "react-dom";
import { useAuth } from "@/auth/context";
import { useI18n } from "@/i18n/context";
import { useRegistrationStatus } from "@/landing/useRegistrationStatus";
import { useLandingReveal } from "@/landing/useLandingReveal";
import { LandingHeader } from "@/landing/components/LandingHeader";
import { Hero } from "@/landing/components/Hero";
import { ProductPreview } from "@/landing/components/ProductPreview";
import { ResearchSection } from "@/landing/components/ResearchSection";
import { WorkflowSection } from "@/landing/components/WorkflowSection";
import { IntelligenceSection } from "@/landing/components/IntelligenceSection";
import { PortfolioSection } from "@/landing/components/PortfolioSection";
import { EvidenceSection } from "@/landing/components/EvidenceSection";
import { LimitsSection } from "@/landing/components/LimitsSection";
import { ClosingSection } from "@/landing/components/ClosingSection";
import { LandingFooter } from "@/landing/components/LandingFooter";

const FONTS: string[] = import.meta.env.LANDING_FONTS ?? [
  "/fonts/newsreader-display.woff2", "/fonts/inter-latin.woff2",
];

export function Landing({ build = document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content }: { build?: string }) {
  const { user, loading } = useAuth();
  const registration = useRegistrationStatus(!user && !loading);
  const access = user ? "signedIn" : registration;
  const { t } = useI18n();
  const root = useLandingReveal();
  for (const href of FONTS) preload(href, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });

  // Restore the public title after the outgoing workspace clears its unread count.
  useEffect(() => {
    document.title = t("landing.meta.title");
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = t("landing.meta.description");
    return () => { document.title = t("app.shortName"); };
  }, [t]);

  return (
    <div ref={root} className="lp public-page" data-checking={loading}>
      <a href="#main-content" className="lp-skip">{t("landing.skipToMain")}</a>
      <LandingHeader access={access} />
      <main id="main-content" tabIndex={-1}>
        <Hero access={access} />
        <ProductPreview />
        <ResearchSection signedIn={Boolean(user)} />
        <WorkflowSection />
        <IntelligenceSection />
        <PortfolioSection signedIn={Boolean(user)} />
        <EvidenceSection />
        <LimitsSection />
        <ClosingSection access={access} />
      </main>
      <LandingFooter signedIn={Boolean(user)} build={build} />
    </div>
  );
}
