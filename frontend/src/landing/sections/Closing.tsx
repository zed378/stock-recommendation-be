import { useI18n } from "@/i18n/context";
import { EntryActions, type Access } from "../EntryActions";

export function Closing({ access }: { access: Access }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="lp-closing" className="lp-wrap pb-14 lg:pb-24">
      <div className="border-t border-[var(--lp-line)] pt-10 lg:pt-14">
        <h2 id="lp-closing" className="lp-display lp-major">
          {t("landing.closing.title")}
        </h2>
        <EntryActions access={access} />
      </div>
    </section>
  );
}
