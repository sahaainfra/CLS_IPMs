// The pages of Quality. Each prompt adds its pages under its own line, and sets
// their paths to true in src/shared/qaPages.js.
import { lazy } from "react";
import {
  qaFlag,
  settingsEdit,
  settingsPath,
  testFlag,
  testView,
} from "../../../shared/qa.js";
import { testsPath } from "../../../shared/qaTests.js";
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
  // ERP-104
  // ERP-105
  // ERP-106
  // ERP-107
  // ERP-108
  {
    path: testsPath,
    label: "Tests",
    permission: testView,
    flag: testFlag,
    icon: "quality",
    Page: lazy(() => import("./QaTests")),
  },
  // ERP-109
  // ERP-110
  // ERP-111
  // ERP-112
  // ERP-113
];
