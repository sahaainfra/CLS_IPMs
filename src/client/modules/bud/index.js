import { lazy } from "react";

const Home = lazy(() => import("./home/BudHomePage")),
  Budget = lazy(() => import("./Budget"));
export const budPages = [
  ["/bud/home", "Budget home"],
  ["/bud/budgets", "Budget Versions", "bud.budget.view", "ff.bud.p1201"],
  ["/bud/budget", "Budget Workbench", "bud.budget.view", "ff.bud.p1201"],
  [
    "/bud/generate",
    "Generate Budget from Baseline",
    "bud.budget.create",
    "ff.bud.p1201",
  ],
  ["/bud/changes", "Budget Change Requests", "bud.change.view", "ff.bud.p1202"],
  ["/bud/change", "Budget Change Request", "bud.change.view", "ff.bud.p1202"],
  [
    "/bud/compare",
    "Budget Version Comparison",
    "bud.budget.view",
    "ff.bud.p1202",
  ],
  ["/bud/reports", "Budget reports", "bud.budget.view", "ff.bud.p1201"],
  [
    "/bud/ledger",
    "Budget vs Committed vs Actual",
    "bud.ledger.view",
    "ff.bud.p1203",
  ],
  [
    "/bud/check-settings",
    "Budget Check Settings",
    "bud.check.view",
    "ff.bud.p1203",
  ],
  [
    "/bud/dept-budgets",
    "Department Budget Workbench",
    "bud.dept_budget.view",
    "ff.bud.p1204",
  ],
  [
    "/bud/dept-budget",
    "Department Budget",
    "bud.dept_budget.view",
    "ff.bud.p1204",
  ],
  [
    "/bud/dept-report",
    "Department Budget vs Actual",
    "bud.dept_report.view",
    "ff.bud.p1204",
  ],
  ["/bud/alloc", "Overhead Allocation Rules", "bud.alloc.view", "ff.bud.p1204"],
].map(
  (
    [path, label, permission = "bud.budget.view", flag = "ff.bud.p1201"],
    i,
  ) => ({
    path,
    label,
    permission,
    flag,
    icon: "erp.group.projects",
    Page: i ? Budget : Home,
  }),
);
