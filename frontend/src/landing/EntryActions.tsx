import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import type { Registration } from "./useRegistrationStatus";

export type Access = Registration | "signedIn";

export function RegistrationNote({ status }: { status: Access }) {
  const { t } = useI18n();
  return (
    <p role="status" aria-busy={status === "pending"} className="min-h-6 text-sm">
      {status !== "open" && status !== "signedIn" && t("landing.cta.closed")}
      {status === "unavailable" && <> {t("landing.cta.unavailable")}</>}
      {status === "pending" && <span className="sr-only"> {t("landing.cta.checking")}</span>}
    </p>
  );
}

export function EntryActions({ access }: { access: Access }) {
  const { t } = useI18n();
  const sample = <a href="#kartu">{t("landing.cta.seeCard")}</a>;
  const closed = access !== "signedIn" && access !== "open";
  return (
    <div data-access="" className="mt-6 lg:mt-8">
      <div className="lp-actions mb-2">
        {closed ? sample : access === "signedIn"
          ? <Link to="/watchlist">{t("landing.cta.open")}</Link>
          : <Link to="/login?mode=signup">{t("landing.cta.create")}</Link>}
        {closed ? <Link to="/login">{t("landing.cta.signInShort")}</Link> : sample}
      </div>
      <RegistrationNote status={access} />
    </div>
  );
}
