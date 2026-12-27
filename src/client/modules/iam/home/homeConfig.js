import { iam } from "../index.js";

export function value(key, n) {
  return n.toLocaleString("en-IN") + (key === "twoStepPercent" ? "%" : "");
}
export function rowToItem({ permission, ...row }, t = (s) => s) {
  return {
    ...row,
    openPermission: permission,
    step: row.stepBar.at,
    label: t(row.label),
    date: new Date(row.due).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      timeZone: "Asia/Kolkata",
    }),
  };
}
export const homeConfig = {
  titleKey: "Users and access",
  subtitleKey: "Who can see and do what",
  value,
  rowToItem,
  tiles: [
    ["users", "Users", 5, "", ""],
    ["accessRequests", "Access requests", 7, "", "Requests"],
    ["unused", "Unused for 60 days", 5, "error", "Unused"],
    ["twoStepPercent", "Two-step sign-in on", 5, "", "MFA on"],
  ].map(([key, labelKey, i, tone, query]) => ({
    key,
    labelKey,
    phoneLabel: (key === "unused" || key === "twoStepPercent") ? "iam phone " + key : undefined,
    tone,
    query,
    to: iam[i].path,
    permission: iam[i].permission,
  })),
};
