import { filters, pageFor } from "../../../../shared/mdmPages.js";
export const value = (_key, n) => n.toLocaleString("en-IN");
export function rowToItem({ permission, ...r }, t = (k) => k) {
  return {
    ...r,
    openPermission: permission,
    label: t(r.label),
    step: r.stepBar.at,
    date: new Date(r.due).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    }),
  };
}
export const homeConfig = {
  titleKey: "Item Master",
  subtitleKey: "Item codes, categories, units, suppliers and rates",
  value,
  rowToItem,
  mainAction: {
    tile: "inUse",
    to: "/admin/items/new",
    labelKey: "New item",
    permission: "mdm.record.view",
  },
  tiles: Object.entries(filters).map(([key, [page, labelKey]]) => ({
    key,
    labelKey,
    shortKey: { requests: "Requests", duplicates: "Duplicates" }[String(key)],
    to: pageFor(page).path,
    query: key,
    permission: pageFor(page).permission,
    tone: ["duplicates", "missingTax"].includes(key) ? "error" : "",
  })),
};
