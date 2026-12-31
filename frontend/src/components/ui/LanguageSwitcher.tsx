import { useI18n } from "@/i18n/context";

export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div role="group" aria-label={t("nav.language")} className={`pub-language-switch ${className}`}>
      {(["id", "en"] as const).map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => setLocale(option)}
          aria-label={t(option === "id" ? "auth.language.id" : "auth.language.en")}
          aria-pressed={locale === option}
          lang={option}
        >
          {option === "id" ? "Id" : "En"}
        </button>
      ))}
    </div>
  );
}
