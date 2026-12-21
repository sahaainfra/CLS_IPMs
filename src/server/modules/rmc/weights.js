import { materials } from "../../../shared/rmcPages.js";

export const toleranceCode = "rmc.consumption.tolerance_pct";
export function tolerance(s, project) {
  const value = s.one(
    "SELECT setting_value FROM core_parameters WHERE company_id=? AND project_id=? AND code=? AND state='Live' AND deleted_at IS NULL",
    s.c,
    project,
    toleranceCode,
  )?.setting_value;
  return validLimit(value) ? Number(value) : 2;
}
export function validLimit(value) {
  return (
    typeof value === "string" &&
    /^\d{1,3}(\.\d{1,3})?$/.test(value) &&
    Number(value) <= 100
  );
}
export function needs(mix, qty) {
  return Object.fromEntries(
    Object.keys(materials)
      .filter((k) => mix[k] != null)
      .map((k) => [k, Math.round((mix[k] * qty) / 1000)]),
  );
}
export function compare(theoreticalMilli, actualMilli, limit) {
  const differenceMilli =
    theoreticalMilli == null || actualMilli == null
      ? null
      : actualMilli - theoreticalMilli;
  const percent =
    theoreticalMilli && differenceMilli != null
      ? Math.round((differenceMilli * 100000) / theoreticalMilli) / 1000
      : null;
  // Compare before rounding, including the zero-target case.
  const state =
    differenceMilli == null
      ? "Missing weight"
      : Math.abs(differenceMilli) * 100000 >
          Math.round(limit * 1000) * theoreticalMilli
        ? "Over limit"
        : "In limit";
  return { theoreticalMilli, actualMilli, differenceMilli, percent, state };
}
export function weights(r, mix) {
  const actual = JSON.parse(r.actual_json || "{}");
  const target = mix ? needs(mix, r.quantity_milli) : {};
  return { actual, target };
}
export function overLimit(r, mix, limit) {
  const { actual, target } = weights(r, mix);
  if (!mix || !r.actual_json)
    return Math.abs(r.cement_variance_milli) > Math.round(limit * 1000);
  return Object.keys(materials).some(
    (k) => compare(target[k], actual[k], limit).state === "Over limit",
  );
}
