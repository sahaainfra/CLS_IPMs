import { planningPages } from "../../../shared/planning";
import { lazy } from "react";
const Page = lazy(() => import("./home/PlanHomePage"));
export const planPages = [
  "home",
  "schedule",
  "weekly",
  "material",
  "milestones",
  "approvals",
].map((name) => ({
  path: "/plan/" + name,
  label: "Planning " + name,
  permission: "plan.schedule.view",
  flag: "ff.plan.p1301",
  icon: "erp.group.projects",
  Page,
}));
const Register = lazy(() => import("./Pages"));
planPages.push(
  ...planningPages.map(([name, label, permission, flag]) => ({
    path: "/plan/" + name,
    label,
    permission,
    flag,
    icon: "erp.group.projects",
    Page: Register,
  })),
);
