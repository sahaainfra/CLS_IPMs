// The pages of Quality. Each prompt adds its pages under its own line, and sets
// their paths to true in src/shared/qaPages.js.
import { lazy } from "react";
import {
  qaFlag,
  requestCreate,
  requestFlag,
  requestView,
  settingsEdit,
  settingsPath,
} from "../../../shared/qa.js";
/** @type {{path:string,label:string,permission:string,flag:string,icon:string,Page:any}[]} */
export const qaModulePages = [
  // ERP-101
  {
    path: settingsPath,
    label: "Quality options",
    permission: settingsEdit,
    flag: qaFlag,
    icon: "settings",
    Page: lazy(() => import("./QaOptions")),
  },
  // ERP-102
  // ERP-103
  {
    path: "/qa/inspection-requests",
    label: "Requests for inspection (RFI)",
    permission: requestView,
    flag: requestFlag,
    icon: "work",
    Page: lazy(() => import("./Requests")),
  },
  {
    path: "/qa/inspection-requests/new",
    label: "Raise RFI",
    permission: requestCreate,
    flag: requestFlag,
    icon: "work",
    Page: lazy(() => import("./RequestForm")),
  },
  // ERP-104
  // ERP-105
  // ERP-106
  // ERP-107
  // ERP-108
  // ERP-109
  // ERP-110
  // ERP-111
  // ERP-112
  // ERP-113
];
