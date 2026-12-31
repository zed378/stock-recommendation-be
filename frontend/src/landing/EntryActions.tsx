import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import type { Registration } from "./useRegistrationStatus";

export type Access = Registration | "signedIn";

export function RegistrationNote({ status }: { status: Access }) {
  const { t } = useI18n();
  if (status === "open" || status === "signedIn") return null;
  return (
    <p role="status" aria-busy={status === "pending"} className="lp-registration-note">
      {t(status === "pending" ? "landing.cta.checking" : "landing.cta.closed")}
      {status === "unavailable" && <> {t("landing.cta.unavailable")}</>}
    </p>
  );
}

export function EntryActions({ access }: { access: Access }) {
  const { t } = useI18n();
  return (
    <div data-access="">
      <div className="lp-actions">
        <Link className="lp-button" to={access === "signedIn" ? "/watchlist" : "/login"}>
          {t(access === "signedIn" ? "landing.cta.open" : "landing.revamp.closing.access")}<span aria-hidden="true">↗</span>
        </Link>
        {access === "open" && <Link className="lp-text-link" to="/register">{t("landing.cta.create")}</Link>}
      </div>
      <RegistrationNote status={access} />
    </div>
  );
}
