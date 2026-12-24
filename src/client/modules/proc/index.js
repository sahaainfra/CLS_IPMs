import { lazy } from "react";
import {
  homePath,
  homeView,
  openingFlag,
  openingPath,
  openingRight,
  indentFlag,
  plansPath,
  planView,
} from "../../../shared/procurement.js";
export const procPages = [
  {
    path: homePath,
    label: "Procurement",
    permission: homeView,
    flag: openingFlag,
    icon: "folder",
    Page: lazy(() => import("./ProcHomePage")),
  },
  {
    path: plansPath,
    label: "Purchase plan",
    permission: planView,
    flag: indentFlag,
    icon: "folder",
    Page: lazy(() => import("./PurchasePlans")),
  },
  {
    path: openingPath,
    label: "Orders placed before the ERP",
    permission: openingRight,
    flag: openingFlag,
    icon: "folder",
    Page: lazy(() => import("./OpeningOrders")),
  },
];
