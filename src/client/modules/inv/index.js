import { lazy } from "react";
import {
  openingFlag,
  openingPath,
  openingRight,
} from "../../../shared/stores.js";
export const invPages = [
  {
    path: openingPath,
    label: "Stock before the ERP",
    permission: openingRight,
    flag: openingFlag,
    icon: "folder",
    Page: lazy(() => import("./OpeningStock")),
  },
];
