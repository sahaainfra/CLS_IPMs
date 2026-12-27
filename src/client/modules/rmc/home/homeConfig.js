import { metrics, pathFor, rmcView } from "../../../../shared/rmc.js";
export const value = (key, n) =>
  n.toLocaleString("en-IN", { maximumFractionDigits: 3 }) +
  (key === "concrete" ? " m³" : "");
export function rowToItem({ permission, ...row }, t = (k) => k) {
  return {
    ...row,
    openPermission: permission,
    step: row.stepBar.at,
    label: t(row.label),
    date: new Date(row.due).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    }),
    meta: row.reference + " · " + t(row.state),
  };
}
export const homeConfig = {
  titleKey: "Plant",
  dateLabel: "Production date",
  subtitleKey:
    "Batching plant control: site concrete requests, batches, transit mixers, delivery, materials, power and staff",
  tiles: Object.entries(metrics).map(([key, m]) => ({
    ...m,
    key,
    labelKey: m.label,
    shortKey: {
      concrete: "Concrete",
      waiting: "Waiting",
      mixers: "Mixers out",
      overLimit: "Over limit",
    }[key],
    to: key==='waiting'?'/rmc/control':pathFor(key),
    query: key,
    permission: rmcView,
  })),
  value,
  rowToItem,
};
