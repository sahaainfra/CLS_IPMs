// The pages of Site work. Each prompt adds its pages under its own line, and sets
// their paths to true in src/shared/sitePages.js.
import { lazy } from "react";
import {
  deskFlag,
  deskView,
  hindranceFlag,
  hindranceView,
  labourFlag,
  labourView,
  measureFlag,
  measureView,
  settingsEdit,
  settingsPath,
  siteFlag,
} from "../../../shared/site.js";
import {
  deskPath,
  planningPath,
  quantitiesPath,
  quantityView,
} from "../../../shared/siteDesk.js";
import { hindrancePath } from "../../../shared/siteHindrance.js";
import { labourPath } from "../../../shared/siteLabour.js";
import { measurePath } from "../../../shared/siteMeasure.js";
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
  {
    path: deskPath,
    label: "My work desk",
    permission: deskView,
    flag: deskFlag,
    icon: "work",
    Page: lazy(() => import("./WorkDesk")),
  },
  {
    path: planningPath,
    label: "Daily planning",
    permission: deskView,
    flag: deskFlag,
    icon: "calendar",
    Page: lazy(() => import("./Planning")),
  },
  {
    path: quantitiesPath,
    label: "Element quantities",
    permission: quantityView,
    flag: deskFlag,
    icon: "site",
    Page: lazy(() => import("./Quantities")),
  },
  // ERP-093
  // ERP-094
  {
    path: labourPath,
    label: "Daily labour",
    permission: labourView,
    flag: labourFlag,
    icon: "site",
    Page: lazy(() => import("./Labour")),
  },
  // ERP-095
  {
    path: measurePath,
    label: "Daily measurement",
    permission: measureView,
    flag: measureFlag,
    icon: "site",
    Page: lazy(() => import("./DailyMeasure")),
  },
  // ERP-096
  {
    path: hindrancePath,
    label: "Hindrances",
    permission: hindranceView,
    flag: hindranceFlag,
    icon: "site",
    Page: lazy(() => import("./Hindrances")),
  },
  // ERP-097
  // ERP-098
  // ERP-099
];
