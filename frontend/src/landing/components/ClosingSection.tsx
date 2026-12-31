import { useI18n } from "@/i18n/context";
import { SectionIllustration } from "./SectionIllustration";
import { EntryActions, type Access } from "../EntryActions";

export function ClosingSection({ access }: { access: Access }) {
  const { t } = useI18n();
  return <section className="lp-section lp-closing" aria-labelledby="lp-closing-title"><div className="lp-wrap lp-closing-grid"><div><p className="lp-kicker">{t("landing.revamp.closing.kicker")}</p><h2 id="lp-closing-title" className="lp-display">{t("landing.revamp.closing.title")}</h2><p>{t("landing.revamp.closing.body")}</p><SectionIllustration scene="closing" /></div><EntryActions access={access} /></div></section>;
}
