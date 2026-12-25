import { lazy } from "react";
import {
  ctrFlag,
  openingPath,
  optionsPath,
  subHomeView,
  workOrderView,
} from "../../../shared/subcontracts.js";
export const ctrPages = [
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
