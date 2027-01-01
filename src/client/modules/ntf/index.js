import { lazy } from "react";
import { alertsAdmin, alertsFlag, alertsPath, approvalPath, approvalView } from "../../../shared/approvalAlerts.js";
export const ntfPages = [
  {
    path: approvalPath,
    label: "Approval",
    permission: approvalView,
    flag: alertsFlag,
    icon: "folder",
    Page: lazy(() => import("./Approval")),
  },
  {
    path: alertsPath,
    label: "Approval alerts",
    permission: alertsAdmin,
    flag: alertsFlag,
    icon: "settings",
    Page: lazy(() => import("./AlertSettings")),
  },
];
