// The pages of Site work. Each prompt adds its pages under its own line, and sets
// their paths to true in src/shared/sitePages.js.
import { lazy } from "react";
import { settingsEdit, settingsPath, siteFlag } from "../../../shared/site.js";
/** @type {{path:string,label:string,permission:string,flag:string,icon:string,Page:any}[]} */
export const siteModulePages = [
  // ERP-090
  {
    path: settingsPath,
    label: "Site options",
    permission: settingsEdit,
    flag: siteFlag,
    icon: "settings",
    Page: lazy(() => import("./SiteOptions")),
  },
  // ERP-091
  // ERP-092
  // ERP-093
  // ERP-094
  // ERP-095
  // ERP-096
  // ERP-097
  // ERP-098
  // ERP-099
];
