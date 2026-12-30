import { useState } from "react";
import { useI18n } from "@/i18n/context";

export function SampleCard() {
  const { t } = useI18n();
  const [selected, setSelected] = useState<string>();
  const parts = [
    { key: "stance", text: t("landing.stance.watchlist") },
    { key: "confidence", text: [t("landing.card.coverage"), t("landing.card.agreement"), t("landing.card.balance")].join(" ") },
    { key: "factors", items: [
      [t("landing.card.factor.support"), t("landing.card.support")],
      [t("landing.card.factor.against"), t("landing.card.against")],
      [t("landing.card.factor.risk"), t("landing.card.risk")],
    ] },
    { key: "scenarios", items: [
      [t("landing.card.scenario.up"), t("landing.card.up")],
      [t("landing.card.scenario.down"), t("landing.card.down")],
    ] },
    { key: "levels", text: t("landing.card.levels") },
    { key: "trace", text: t("landing.card.traceFields") },
  ] as const;
  const current = parts.find(part => part.key === selected);

  return (
    <section id="kartu" aria-labelledby="lp-card-title" className="lp-paper">
      <div className="lp-wrap pt-14 lg:pt-24">
        <div className="lp-columns grid gap-5 lg:grid-cols-12 lg:items-end lg:gap-10">
          <h2 id="lp-card-title" className="lp-display lg:col-span-7">
            {t("landing.card.title")}
          </h2>
          <p className="lp-muted max-w-md leading-relaxed lg:col-span-5">{t("landing.card.lead")}</p>
        </div>
        <article className="lp-sample mt-8 lg:mt-12" aria-labelledby="lp-issuer">
          <div className="lp-masthead">
            <p className="text-sm font-semibold text-[var(--lp-paper-accent)]">{t("landing.card.caption")}</p>
            <h3 id="lp-issuer" className="lp-display mt-2 text-3xl">{t("landing.card.issuer")}</h3>
          </div>
          <p className="lp-guide lp-muted text-sm">{t("landing.card.guide")}</p>
          <ol role="list">
            {parts.map(part => {
              const name = t(`landing.part.${part.key}.name`);
              const id = `lp-${part.key}`;
              const active = selected === part.key;
              return (
                <li key={part.key}>
                  <div id={id} role="group" aria-label={name} data-active={active} className="lp-field">
                    {"items" in part ? (
                      <dl className="lp-pair grid gap-4">
                        {part.items.map(([label, value]) => (
                          <div key={label} className="odd:last:col-span-full">
                            <dt className="text-sm font-semibold">{label}</dt>
                            <dd className="mt-1">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <>
                        <p className="text-sm font-semibold">{name}</p>
                        <p className={part.key === "stance" ? "lp-display mt-1 text-3xl" : "mt-1"}>{part.text}</p>
                      </>
                    )}
                  </div>
                  <button type="button" className="lp-annotation" aria-pressed={active} aria-controls={id}
                    aria-labelledby={`${id}-label`} aria-describedby={`${id}-rule`}
                    onClick={() => setSelected(active ? undefined : part.key)}>
                    <span aria-hidden="true" className="lp-index" />
                    <span>
                      <span id={`${id}-label`} className="lp-note-name block font-semibold">{name}</span>
                      <span id={`${id}-rule`} className="lp-muted mt-1 block">{t(`landing.part.${part.key}.rule`)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="sr-only" role="status">
            {current && t("landing.card.selected", {
              part: t(`landing.part.${current.key}.name`),
              detail: "text" in current ? current.text : current.items.map(([label, value]) => `${label}: ${value}`).join(" "),
            })}
          </p>
        </article>
      </div>
    </section>
  );
}
