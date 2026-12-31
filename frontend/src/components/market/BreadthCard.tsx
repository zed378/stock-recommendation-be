import { useId } from "react";
import { useI18n } from "@/i18n/context";
import {
  formatExclusionReasons,
  type MarketBreadth,
  type SessionCompleteness,
} from "./format";
import { ViewMeta } from "./ViewMeta";

export function BreadthCard({
  sessionDate,
  completeness,
  breadth,
  className = "",
}: {
  sessionDate: string | null;
  completeness: SessionCompleteness;
  breadth: MarketBreadth;
  className?: string;
}) {
  const { t, n } = useI18n();
  const titleId = useId();
  const hasCounts =
    breadth.advancers !== null &&
    breadth.decliners !== null &&
    breadth.unchanged !== null;

  const adv = breadth.advancers ?? 0;
  const dec = breadth.decliners ?? 0;
  const unc = breadth.unchanged ?? 0;
  const totalCovered = adv + dec + unc;

  const reasons = formatExclusionReasons(breadth.coverage.excluded_reasons, t);

  return (
    <section
      aria-labelledby={titleId}
      className={`rounded-lg border border-line bg-raised p-4 ${className}`}
    >
      <h2 id={titleId} className="mb-2 text-sm font-medium text-ink">
        {t("market.breadth.title")}
      </h2>
      <ViewMeta
        sessionDate={sessionDate}
        completeness={completeness}
        coverage={breadth.coverage}
      />

      {!hasCounts ? (
        <div className="space-y-1 py-4">
          <p className="text-sm text-muted">{t("market.missing.noEligibleRows")}</p>
          {reasons.length > 0 && (
            <p className="text-xs text-faint">
              {reasons
                .map((item) =>
                  t("market.reason.item", { label: item.label, count: item.count }),
                )
                .join(", ")}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-line bg-surface px-3 py-2.5">
              <dt className="text-xs font-medium text-rise">
                {t("market.breadth.advancers")} (+)
              </dt>
              <dd className="mt-1 font-mono text-2xl font-semibold tnum text-ink">
                {n(adv, 0)}
              </dd>
              <dd className="mt-0.5 text-xs tnum text-faint">
                {breadth.advancers_pct !== null
                  ? t("market.breadth.shareLabel", { pct: n(breadth.advancers_pct, 2) })
                  : t("market.missing.unavailable")}
              </dd>
            </div>

            <div className="rounded-md border border-line bg-surface px-3 py-2.5">
              <dt className="text-xs font-medium text-fall">
                {t("market.breadth.decliners")} (-)
              </dt>
              <dd className="mt-1 font-mono text-2xl font-semibold tnum text-ink">
                {n(dec, 0)}
              </dd>
              <dd className="mt-0.5 text-xs tnum text-faint">
                {breadth.decliners_pct !== null
                  ? t("market.breadth.shareLabel", { pct: n(breadth.decliners_pct, 2) })
                  : t("market.missing.unavailable")}
              </dd>
            </div>

            <div className="rounded-md border border-line bg-surface px-3 py-2.5">
              <dt className="text-xs font-medium text-muted">
                {t("market.breadth.unchanged")} (=)
              </dt>
              <dd className="mt-1 font-mono text-2xl font-semibold tnum text-ink">
                {n(unc, 0)}
              </dd>
              <dd className="mt-0.5 text-xs tnum text-faint">
                {breadth.unchanged_pct !== null
                  ? t("market.breadth.shareLabel", { pct: n(breadth.unchanged_pct, 2) })
                  : t("market.missing.unavailable")}
              </dd>
            </div>
          </dl>

          {totalCovered > 0 && (
            <div>
              <div
                role="img"
                aria-label={`${t("market.breadth.barLabel")}: ${t("market.sectors.breadthSummary", { adv: n(adv, 0), dec: n(dec, 0), unc: n(unc, 0) })}`}
                className="flex h-3 w-full overflow-hidden rounded border border-line bg-surface"
              >
                {adv > 0 && <div className="h-full bg-rise" style={{ flexGrow: adv }} />}
                {unc > 0 && <div className="h-full bg-faint" style={{ flexGrow: unc }} />}
                {dec > 0 && <div className="h-full bg-fall" style={{ flexGrow: dec }} />}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="inline-block size-2.5 rounded-sm bg-rise" />
                  {t("market.breadth.advancers")}: {n(adv, 0)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="inline-block size-2.5 rounded-sm bg-faint" />
                  {t("market.breadth.unchanged")}: {n(unc, 0)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="inline-block size-2.5 rounded-sm bg-fall" />
                  {t("market.breadth.decliners")}: {n(dec, 0)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
