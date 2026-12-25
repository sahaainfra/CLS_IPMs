import { lazy } from "react";
import {
  grnFlag,
  grnView,
  holdPath,
  homePath,
  openingFlag,
  openingPath,
  openingRight,
  receiptsPath,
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
    path: receiptsPath,
    label: "Goods received",
    permission: grnView,
    flag: grnFlag,
    icon: "folder",
    Page: lazy(() => import("./Receipts")),
  },
  {
    path: holdPath,
    label: "Hold until test report",
    permission: grnView,
    flag: grnFlag,
    icon: "folder",
    Page: lazy(() => import("./QualityHold")),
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
