import { useId } from "react";
import { useI18n } from "@/i18n/context";
import {
  formatCompactCount,
  type MarketTotals,
  type SessionCompleteness,
} from "./format";
import { ViewMeta } from "./ViewMeta";

export function TotalsCard({
  sessionDate,
  completeness,
  totals,
  className = "",
}: {
  sessionDate: string | null;
  completeness: SessionCompleteness;
  totals: MarketTotals;
  className?: string;
}) {
  const { t, n, money, locale } = useI18n();
  const titleId = useId();
  const formattedVolume = formatCompactCount(totals.total_volume, locale, n);

  return (
    <section
      aria-labelledby={titleId}
      className={`rounded-lg border border-line bg-raised p-4 ${className}`}
    >
      <h2 id={titleId} className="mb-3 text-sm font-medium text-ink">
        {t("market.totals.title")}
      </h2>

      <div className="space-y-4">
        <div>
          <p className="text-xs text-faint">{t("market.totals.value")}</p>
          <p className="mt-1 mb-2 font-mono text-xl font-semibold tnum text-ink">
            {totals.total_value !== null ? (
              money(totals.total_value)
            ) : (
              <span className="font-sans text-sm font-normal text-muted">
                {totals.value_coverage.excluded > 0
                  ? t("market.missing.withExcluded", {
                      count: totals.value_coverage.excluded,
                    })
                  : t("market.missing.noEligibleRows")}
              </span>
            )}
          </p>
          <ViewMeta
            sessionDate={sessionDate}
            completeness={completeness}
            coverage={totals.value_coverage}
          />
        </div>

        <div>
          <p className="text-xs text-faint">{t("market.totals.volume")}</p>
          <p className="mt-1 mb-2 font-mono text-xl font-semibold tnum text-ink">
            {formattedVolume !== null ? (
              formattedVolume
            ) : (
              <span className="font-sans text-sm font-normal text-muted">
                {totals.volume_coverage.excluded > 0
                  ? t("market.missing.withExcluded", {
                      count: totals.volume_coverage.excluded,
                    })
                  : t("market.missing.noEligibleRows")}
              </span>
            )}
          </p>
          <ViewMeta
            sessionDate={sessionDate}
            completeness={completeness}
            coverage={totals.volume_coverage}
          />
        </div>
      </div>
    </section>
  );
}
