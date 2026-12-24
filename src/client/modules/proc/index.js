import { lazy } from "react";
import {
  homePath,
  homeView,
  openingFlag,
  openingPath,
  openingRight,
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
    path: openingPath,
    label: "Orders placed before the ERP",
    permission: openingRight,
    flag: openingFlag,
    icon: "folder",
    Page: lazy(() => import("./OpeningOrders")),
  },
];
