import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { BrandWordmark } from "@/components/Brand";

export function Logo({ className = "", tone = "reverse" }: { className?: string; tone?: "primary" | "reverse" }) {
  const { t } = useI18n();
  return (
    <Link to="/" className={`pub-logo ${className}`} aria-label={t("auth.home")}>
      <BrandWordmark tone={tone} />
    </Link>
  );
}
