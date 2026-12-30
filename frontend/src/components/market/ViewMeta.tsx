import { useI18n } from "@/i18n/context";
import {
  formatCompletenessLabel,
  formatExclusionReasons,
  formatSessionDate,
  type OverviewCoverage,
  type SessionCompleteness,
} from "./format";

export function ViewMeta({
  sessionDate,
  completeness,
  coverage,
}: {
  sessionDate: string | null;
  completeness: SessionCompleteness;
  coverage: OverviewCoverage;
}) {
  const { t, date } = useI18n();
  const reasons = formatExclusionReasons(coverage.excluded_reasons, t);
  const needsAttention =
    completeness.status === "incomplete_session" ||
    completeness.status === "insufficient_prior_sessions";

  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line pb-2.5 text-xs text-faint">
      <span>{formatSessionDate(sessionDate, date, t)}</span>
      <span
        className={`rounded border px-1.5 py-0.5 font-medium ${
          needsAttention ? "border-watch/40 text-watch" : "border-line text-muted"
        }`}
      >
        {formatCompletenessLabel(completeness.status, t)}
      </span>
      <span className="tnum">
        {t("market.meta.coverage", {
          covered: coverage.covered,
          total: coverage.total_rows,
        })}
      </span>
      <span className="tnum">
        {coverage.excluded === 0
          ? t("market.meta.excludedNone")
          : t("market.meta.excluded", { count: coverage.excluded })}
      </span>
      {reasons.length > 0 && (
        <span className="text-faint">
          {reasons
            .map((item) =>
              t("market.reason.item", { label: item.label, count: item.count }),
            )
            .join(", ")}
        </span>
      )}
    </div>
  );
}
