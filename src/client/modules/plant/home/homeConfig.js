import { metrics, listPath, plantView } from "../../../../shared/plant.js";
export const value = (_key, n) => n.toLocaleString("en-IN");
export function rowToItem({ permission, ...row }, t = (k) => k) {
  return {
    ...row,
    openPermission: permission,
    label: t(row.label),
    step: row.stepBar.at,
    date: new Date(row.due).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    }),
  };
}
export const homeConfig = {
  titleKey: "Machinery",
  subtitleKey:
    "Own and hired machines, shift logs, diesel, documents and machine rates",
  mainAction: {
    labelKey: "Log a shift",
    to: "/plant/log-entry",
    tile: "workingToday",
    permission: "plant.log.create",
  },
  value,
  rowToItem,
  tiles: Object.entries(metrics).map(([key, labelKey]) => ({
    key,
    labelKey,
    shortKey: {
      machinesOnSite: "On site",
      workingToday: "Working",
      documentsDue: "Papers due",
    }[key],
    icon: {
      machinesOnSite: "erp.cx.excavator",
      workingToday: "erp.cx.backhoe",
      documentsDue: "FileText",
      dieselOverLimit: "Fuel",
    }[key],
    to: listPath(key),
    query: key,
    permission: plantView,
    tone:
      key === "workingToday" ? "good" : key === "machinesOnSite" ? "" : "error",
  })),
};
