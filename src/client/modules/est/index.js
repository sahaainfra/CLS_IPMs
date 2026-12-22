import { lazy } from "react";
const Records = lazy(() => import("./Records"));
export const estPages = [
  [
    "/est/home",
    "Estimates home",
    "est.estimate.view",
    lazy(() => import("./home/EstHomePage")),
  ],
  [
    "/est/rates",
    "Rates for analysis",
    "mdm.analyse.view",
    lazy(() => import("./Rates")),
  ],
  ["/est/estimates", "Estimates", "est.estimate.view", Records],
  ["/est/estimate", "Estimate", "est.estimate.view", Records],
  ["/est/estimate/new", "New estimate", "est.estimate.create", Records],
  ["/admin/rate-analyses", "Rate analysis", "mdm.analyse.view", Records],
].map(([path, label, permission, Page]) => ({
  path,
  label,
  permission,
  Page,
  icon: "erp.group.commercial",
  flag: "ff.est.p0901",
}));
import { pages } from "../../../shared/estPages";
const Pages = lazy(() => import("./Pages"));
estPages.push(
  ...pages.map(([path, label, permission, flag]) => ({
    path,
    label,
    permission,
    flag,
    icon: "erp.group.commercial",
    Page: Pages,
  })),
);
estPages.push({
  path: "/est/reports",
  label: "Estimate reports",
  permission: "est.estimate.view",
  flag: "ff.est.p0901",
  icon: "erp.group.commercial",
  Page: lazy(() => import("./EstimateReports")),
});
