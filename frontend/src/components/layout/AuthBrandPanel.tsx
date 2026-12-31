import { useI18n } from "@/i18n/context";
import { Logo } from "@/components/ui/Logo";

export function AuthBrandPanel() {
  const { t } = useI18n();
  return (
    <aside className="auth-brand" aria-label={t("auth.about")}>
      <Logo />
      <div className="auth-brand-story">
        <h2>{t("auth.brandHeadline")}</h2>
        <p className="auth-brand-lede">{t("login.lede")}</p>
        <div className="auth-evidence">
          <div className="auth-evidence-header"><span>{t("auth.illustrative")}</span><span>DEMO-A</span></div>
          <p className="auth-evidence-title">{t("auth.previewTitle")}</p>
          <dl>
            <div><dt>{t("auth.supporting")}</dt><dd>{t("auth.supportingExample")}</dd></div>
            <div><dt>{t("auth.conflicting")}</dt><dd>{t("auth.conflictingExample")}</dd></div>
          </dl>
          <p className="auth-evidence-caption">{t("auth.previewCaption")}</p>
        </div>
      </div>
      <p className="auth-brand-constraint">{t("login.constraint")}</p>
    </aside>
  );
}
