import "./asset/workspace-research.css";
import type { components } from "@/api/schema";
import { useI18n, type MessageKey } from "@/i18n/context";

export type PriceMetadata = Pick<
  components["schemas"]["CandleResponse"],
  "data_source" | "latest_data_at" | "is_delayed"
>;

type Holding = Pick<components["schemas"]["HoldingResponse"], "input_method" | "updated_at">;
type Props = { label?: MessageKey } & (
  | { data?: PriceMetadata | null; holding?: never }
  | { holding: Holding; data?: never }
);

export function Freshness({ data, holding, label }: Props) {
  const { t, date, dateTime } = useI18n();
  const unknown = t("freshness.unknown");
  let source = typeof data?.data_source === "string" ? data.data_source.trim() : "";
  const summary = source === "idx_trading_summary";
  if (summary) source = t("freshness.summary");
  if (source === "composite") source = t("freshness.composite");
  if (holding?.input_method === "manual") source = t("portfolio.manualEntry");
  if (holding?.input_method === "import") source = t("portfolio.imported");

  const raw = holding ? holding.updated_at : data?.latest_data_at;
  const stamp = typeof raw === "string" ? raw.trim() : "";
  const day = stamp.slice(0, 10);
  // JavaScript normalises impossible dates such as 30 February into the next month.
  const calendarDay = new Date(day);
  const validDay = Number.isFinite(calendarDay.getTime()) && calendarDay.toISOString().slice(0, 10) === day;
  const valid = validDay && (stamp === day || (stamp[10] === "T" && Number.isFinite(Date.parse(stamp))));
  // IDX summaries use midnight UTC as a storage key. Keep the session date in every time zone.
  const session = summary || stamp === day;
  const timeLabel = holding ? "portfolio.holdingUpdated" : valid && session ? "freshness.session" : "freshness.time";

  return (
      <span className="ws-freshness mt-1 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 font-sans text-xs leading-relaxed text-muted wrap-anywhere">
      {label && <span className="font-medium text-ink">{t(label)}</span>}
      <span>{t("freshness.source", { source: source || unknown })}</span>
      <span>
        {t(timeLabel)}:{" "}
        {valid ? (
          <time dateTime={session ? day : stamp}>{session ? date(`${day}T00:00:00`) : dateTime(stamp)}</time>
        ) : unknown}
      </span>
      {!holding && (
        <span className={data?.is_delayed === true ? "font-medium text-watch" : undefined}>
          {data?.is_delayed === true ? t("monitoring.delayed")
            : data?.is_delayed === false ? t("freshness.noDelayReported") : t("freshness.delayUnknown")}
        </span>
      )}
    </span>
  );
}
