import { hr } from "../index.js";
export const value = (_key, n) => n.toLocaleString("en-IN");
export function rowToItem({ permission, ...row }, t = (s) => s) {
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
  };
}
export const homeConfig = {
  titleKey: "Staff and HR",
  subtitleKey: "Staff details, workers, ID proofs, attendance and leave",
  value,
  rowToItem,
  mainAction: {
    tile: "staffAndWorkers",
    labelKey: "Add staff",
    to: hr[5].path,
    permission: hr[5].permission,
  },
  tiles: [
    ["staffAndWorkers", "Staff and workers", 2, "", ""],
    ["presentToday", "Present today", 23, "good", "Present"],
    ["missingProofs", "ID proofs missing", 37, "error", "Missing ID"],
    [
      "withoutDesignation",
      "Without designation",
      3,
      "error",
      "Without designation",
    ],
  ].map(([key, labelKey, i, tone, query]) => ({
    key,
    labelKey,
    phoneLabel: {"staffAndWorkers": "Headcount", "missingProofs": "Missing ID"}[key],
    tone,
    query,
    to: hr[i].path,
    permission: hr[i].permission,
  })),
};
