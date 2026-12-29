// The pages of Safety. Each prompt adds its pages under its own line, and sets
// their paths to true in src/shared/hsePages.js.
import { lazy } from "react";
import { hseFlag, settingsEdit, settingsPath } from "../../../shared/hse.js";
/** @type {{path:string,label:string,permission:string,flag:string,icon:string,Page:any}[]} */
export const hseModulePages = [
  // ERP-115
  {
    path: settingsPath,
    label: "Safety options",
    permission: settingsEdit,
    flag: hseFlag,
    icon: "settings",
    Page: lazy(() => import("./HseOptions")),
  },
  // ERP-116
  // ERP-117
  // ERP-118
  // ERP-119
  // ERP-120
  // ERP-121
  // ERP-122
  // ERP-123
  // ERP-124
  // ERP-125
  // ERP-126
  // ERP-127
  // ERP-128
];
