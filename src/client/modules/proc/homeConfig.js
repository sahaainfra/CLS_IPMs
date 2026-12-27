import { homePath, indentsPath } from "../../../shared/procurement.js";
import { cash } from "../../../shared/rupees.js";
import { fullDate } from "../fin/words.js";
export const value = (key, n) =>
  n == null ? "—" : key === "spend" ? cash(n) : n.toLocaleString("en-IN");
export const rowToItem = (row, t = (k) => k) => ({
  ...row,
  label: t(row.label),
  title: t(row.title),
  meta: [
    row.reference,
    // A late delivery already names the vendor who owes it.
    row.vendor === row.owner ? "" : row.vendor,
    row.amountPaise == null ? "" : cash(row.amountPaise),
  ]
    .filter(Boolean)
    .join(" · "),
  date: fullDate(row.due ?? row.since),
  step: row.stepBar.at,
});
export const homeConfig = {
  titleKey: "Procurement",
  subtitleKey:
    "What the budget stopped, what waits, what is late and what to order",
  chips: ["All", "Blocked", "Waiting with me", "Waiting", "Sent back", "Late"],
  value,
  formatMetric: value,
  rowToItem,
  dateTitle: (row) => (row.due ? "Due" : "Since"),
  mainAction: {
    labelKey: "Raise an indent",
    to: indentsPath + "?q=new",
    permission: "proc.indent.create",
    tile: "indents",
  },
  tiles: [
    ["indents", "Indents blocked or waiting", "Blocked"],
    ["blocked", "Blocked by budget", "Blocked"],
    ["comparisons", "Comparative statements waiting", "Waiting"],
    ["orders", "Orders waiting approval", "Waiting"],
    ["spend", "Approved orders this month"],
    ["due", "Deliveries due in 14 days"],
    ["late", "Late deliveries", "Late"],
    ["orderBy", "Order by this week"],
  ].map(([key, labelKey, chip = "All"]) => ({
    key,
    labelKey,
    phoneLabel: {"indents": "Open indents", "blocked": "Budget hold", "comparisons": "Pending CS", "orders": "PO approval", "spend": "POs this mo.", "due": "Due in 14d", "orderBy": "Buy this wk"}[key],
    chip,
    to: homePath,
  })),
};
