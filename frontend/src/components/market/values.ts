// Number(null) and Number("") both yield zero, which is a valid recorded volume.
export function isMarketValue(value: unknown): value is number | string {
  if (typeof value === "number") return Number.isFinite(value);
  return typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value));
}
