import { lazy } from "react";
import { coaView, setupPath } from "../../../shared/finance.js";
export const finPages = [
  {
    path: setupPath,
    label: "Finance set-up",
    permission: coaView,
    flag: "ff.mdm.p0605",
    icon: "erp.action.settings",
    Page: lazy(() => import("./setup/FinSetupHomePage")),
  },
];
