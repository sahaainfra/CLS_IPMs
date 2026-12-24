import { lazy } from "react";
import {
  openingFlag,
  openingPath,
  openingRight,
} from "../../../shared/procurement.js";
export const procPages = [
  {
    path: openingPath,
    label: "Orders placed before the ERP",
    permission: openingRight,
    flag: openingFlag,
    icon: "folder",
    Page: lazy(() => import("./OpeningOrders")),
  },
];
