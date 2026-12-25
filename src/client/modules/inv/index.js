import { lazy } from "react";
import {
  homePath,
  openingFlag,
  openingPath,
  openingRight,
  storesHome,
} from "../../../shared/stores.js";
export const invPages = [
  {
    path: homePath,
    label: "Stores",
    permission: storesHome,
    flag: openingFlag,
    icon: "folder",
    Page: lazy(() => import("./InvHomePage")),
  },
  {
    path: openingPath,
    label: "Stock before the ERP",
    permission: openingRight,
    flag: openingFlag,
    icon: "folder",
    Page: lazy(() => import("./OpeningStock")),
  },
];
