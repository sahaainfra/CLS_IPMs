export const catalog = [
  ["summary", "Budget summary"],
  ["wbs", "Budget by WBS"],
  ["resource", "Budget by resource"],
  ["lines", "Budget lines"],
  ["materials", "Material quantity budget"],
  ["labour", "Labour and machinery budget"],
  ["subcontract", "Subcontract budget by work package"],
  ["estimate", "Estimate to budget reconciliation"],
  ["portfolio", "Budget portfolio"],
  ["revisions", "Revision register"],
  ["changes", "Budget change register", "bud.change.view"],
  ["compare", "Revision compare"],
  ["revision-summary", "Revision summary"],
  ["contingency", "Contingency and reserve register", "bud.change.view"],
  ["phasing", "Budget phasing by month"],
  ["cash", "Cash flow plan", "bill.control_tower.view"],
  ["gst", "Sale value, GST and margin", "bill.control_tower.view"],
  ["ledger-wbs", "Budget vs committed vs actual by WBS", "bud.ledger.view"],
  [
    "ledger-cost_code",
    "Budget vs committed vs actual by cost code",
    "bud.ledger.view",
  ],
  [
    "ledger-vendor",
    "Budget vs committed vs actual by vendor",
    "bud.ledger.view",
  ],
  ["alerts", "Cost alerts register", "bud.check.view"],
  ["settings", "Budget check settings", "bud.check.view"],
  ["department", "Department budget vs actual", "bud.dept_report.view"],
  ["allocation", "Head-office overhead allocation", "bud.alloc.view"],
  ["months", "Department budget by month", "bud.dept_budget.view"],
  ["shares", "Head-office overhead share per project", "bud.alloc.view"],
].map(([key, title, right = "bud.budget.view"], i) => ({
  key,
  title,
  right,
  chain:
    i >= 22
      ? "hobudget"
      : ["cash", "gst", "portfolio"].includes(key)
        ? "projmoney"
        : "budget",
  part: i >= 22 ? 4 : i >= 17 ? 3 : i >= 9 && i <= 13 ? 2 : 1,
}));
export const budgetPermissions = Object.fromEntries(
  catalog.map((r) => ["bud-" + r.key, r.right]),
);
