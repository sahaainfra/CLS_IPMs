import { lazy } from "react";
const Page = lazy(() => import("./home/PlanHomePage"));
export const planPages = [
  "home",
  "schedule",
  "weekly",
  "material",
  "lookahead",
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
