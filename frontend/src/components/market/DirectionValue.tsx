import { useI18n } from "@/i18n/context";
import { directionText, type Direction } from "./format";

function directionTone(direction: Direction): string {
  if (direction === 1) return "text-rise";
  if (direction === -1) return "text-fall";
  return "text-muted";
}

export function DirectionValue({
  direction,
  value,
  missingLabel,
  className = "",
}: {
  direction: Direction | null;
  value: string | null;
  missingLabel: string;
  className?: string;
}) {
  const { t } = useI18n();
  if (value === null || direction === null) {
    return <span className={`text-xs text-faint ${className}`}>{missingLabel}</span>;
  }
  return (
    <span className={`inline-flex items-baseline gap-1.5 font-mono tnum ${directionTone(direction)} ${className}`}>
      <span className="font-sans text-xs font-medium">{directionText(direction, t)}</span>{" "}
      <span>{value}</span>
    </span>
  );
}

export function MissingValue({ reason, className = "" }: { reason: string; className?: string }) {
  return <span className={`text-xs text-faint ${className}`}>{reason}</span>;
}
