import { lazy } from "react";
import {
  comparisonPath,
  ctrFlag,
  homeFlag,
  openingPath,
  optionsPath,
  subHomePath,
  subHomeView,
  workOrderView,
} from "../../../shared/subcontracts.js";
export const ctrPages = [
  {
    path: subHomePath,
    label: "Subcontracts dashboard",
    permission: subHomeView,
    flag: homeFlag,
    icon: "folder",
    Page: lazy(() => import("./SubHomePage")),
  },
  {
    path: comparisonPath,
    label: "Budget and work orders",
    permission: subHomeView,
    flag: homeFlag,
    icon: "folder",
    Page: lazy(() => import("./BudgetComparisonPage")),
  },
  {
    path: openingPath,
    label: "Work orders placed before the ERP",
    permission: workOrderView,
    flag: ctrFlag,
    icon: "folder",
    Page: lazy(() => import("./OpeningWorkOrders")),
  },
  {
    path: optionsPath,
    label: "Options and taxes",
    permission: subHomeView,
    flag: ctrFlag,
    icon: "folder",
    Page: lazy(() => import("./Options")),
  },
];
