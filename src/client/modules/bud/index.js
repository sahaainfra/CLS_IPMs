import { lazy } from "react";
import { budgetLabels } from "../../../shared/i18n/locales/en/bud";
const Home = lazy(() => import("./home/BudHomePage")),
  Budget = lazy(() => import("./Budget"));
export const budPages = [
  ["/bud/home", "Budget home"],
  ["/bud/budgets", "Budgets"],
  ["/bud/generate", budgetLabels.make, "bud.budget.create"],
  ["/bud/change", budgetLabels.change, "bud.change.create"],
].map(([path, label, permission = "bud.budget.view"], i) => ({
  path,
  label,
  permission,
  icon: "erp.group.projects",
  flag: "ff.bud.p1201",
  Page: i ? Budget : Home,
}));
