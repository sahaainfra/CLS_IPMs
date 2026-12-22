import { cash } from "../../../../shared/rupees.js";
export const currency = (n) => (n == null ? "—" : cash(n));
export const value = (key, n) =>
  n == null
    ? "—"
    : key === "waiting"
      ? n.toLocaleString("en-IN")
      : "₹" + (n / 1e9).toFixed(2) + " Cr";
export const marginWord = (warning) =>
  warning ? "Below target" : "Above target";
export function rowToItem(row, t = (k) => k) {
  const amount = row.difference ?? row.amountPaise;
  return {
    ...row,
    step: row.stepBar.at,
    label: t(row.label),
    date: row.due
      ? new Date(row.due).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        })
      : "—",
    title: t(row.title),
    meta: [
      row.reference,
      row.pct != null
        ? row.pct.toFixed(2) + " %"
        : amount != null
          ? (row.difference > 0 ? "+" : "") + currency(amount)
          : "",
      row.originalPaise ? "of " + currency(row.originalPaise) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
export const homeConfig = {
  titleKey: "Budget",
  subtitleKey: "Cost, sale value and margin of each project",
  actions: [
    ["Make budget from baseline", "/bud/generate", "canCreate"],
    ["Budget change", "/bud/change", "canChange"],
  ],
  tiles: [
    ["gst", "Sale value with GST"],
    ["cost", "Cost budget"],
    ["margin", "Margin"],
    ["waiting", "Waiting for approval"],
  ].map(([key, labelKey]) => ({ key, labelKey })),
  chips: ["All", "Waiting", "Below target", "Over budget"],
  value,
  formatMetric: value,
  rowToItem,
};
