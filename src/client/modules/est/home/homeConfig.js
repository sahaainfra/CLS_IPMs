export const value = (_, n) => n.toLocaleString("en-IN");
export function rowToItem({ permission, ...row }, t = (k) => k) {
  return {
    ...row,
    openPermission: permission,
    step: row.stepBar.at,
    label: t(row.label),
    meta: t(row.nextStep),
    date: new Date(row.due).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    }),
  };
}
export const homeConfig = {
  titleKey: "Estimates",
  subtitleKey:
    "Rate analysis from item, machine, plant and labour rates, client BOQ and estimates for tenders",
  tiles: [
    ["inProgress", "Estimates in progress", ""],
    ["unpriced", "Items not priced", "muted"],
    ["stale", "Rates out of date", "error"],
    ["waiting", "Waiting for approval", ""],
  ].map(([key, labelKey, tone]) => ({
    key,
    labelKey,
    shortKey: { inProgress: "In progress", stale: "Out of date", unpriced: "Unpriced", waiting: "Waiting" }[String(key)],
    tone,
    query: key,
    permission: "est.estimate.view",
    to: ["unpriced", "stale"].includes(key)
      ? "/est/estimate"
      : "/est/estimates",
  })),
  mainAction: {
    tile: "inProgress",
    to: "/est/estimate/new",
    labelKey: "New estimate",
    permission: "est.estimate.create",
  },
  value,
  rowToItem,
};
