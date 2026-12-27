import { setupPath } from "../../../../shared/finance.js";
import { fullDate } from "../words.js";
export const value = (_key, n) =>
  n == null ? "—" : typeof n === "number" ? n.toLocaleString("en-IN") : n;
export const rowToItem = (row, t = (k) => k) => ({
  ...row,
  label: t(row.label),
  title: t(row.title),
  meta: [row.reference, row.remark].filter(Boolean).join(" · "),
  date: fullDate(row.due ?? row.updatedAt),
  // A change request is read here. A budget opens on its own page.
  openPermission: row.kind === "change" ? "none" : undefined,
  step: row.stepBar.at,
});
export const homeConfig = {
  titleKey: "Finance set-up",
  subtitleKey:
    "Accounts, cost codes, tax, banks and terms before any money is posted",
  chips: ["All", "Waiting", "Sent back", "Withdrawn"],
  value,
  rowToItem,
  dateTitle: (row) => (row.due ? "Due" : "Date"),
  // Each entry shows when its page is open to the person.
  proposals: [
    ["Propose account", "/finance/chart-of-accounts", "fin.coa.edit"],
    ["Propose cost code", "/finance/cost-codes", "fin.costcode.edit"],
    ["Propose category mapping", "/finance/category-mapping", "fin.coa.edit"],
    ["Map budget to cost codes", "/finance/wbs-cost-codes", "bud.budget.amend"],
  ].map(([labelKey, path, permission]) => ({
    labelKey,
    path,
    permission,
    query: { q: "new" },
  })),
  tiles: [
    ["accounts", "Accounts", "/finance/chart-of-accounts"],
    ["costCodes", "Cost codes", "/finance/cost-codes"],
    ["waiting", "Waiting for approval"],
    ["openYear", "Open year"],
  ].map(([key, labelKey, to = setupPath]) => ({
    key,
    labelKey,
    to,
    phoneLabel: key === "waiting" ? "Pending" : undefined,
    chip: key === "waiting" ? "Waiting" : "All",
  })),
};
