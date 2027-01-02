// The pages of Site work. Each prompt adds its pages under its own line, and sets
// their paths to true in src/shared/sitePages.js.
import { lazy } from "react";
import {
  approvalFlag,
  deskFlag,
  deskView,
  dprFlag,
  hindranceFlag,
  hindranceView,
  labourFlag,
  labourView,
  measureFlag,
  measureView,
  requisitionFlag,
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
import { approvalsPath } from "../../../shared/siteApprovals.js";
import { dprCreate, dprPath, dprView } from "../../../shared/siteDpr.js";
import { requestsPath } from "../../../shared/siteRequisitions.js";
import { hindrancePath } from "../../../shared/siteHindrance.js";
import { labourPath } from "../../../shared/siteLabour.js";
import { measurePath } from "../../../shared/siteMeasure.js";
import {
  productivityFlag,
  productivityPath,
  productivityView,
} from "../../../shared/siteProductivity.js";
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
  {
    path: requestsPath,
    label: "Requisitions from site",
    permission: deskView,
    flag: requisitionFlag,
    icon: "work",
    Page: lazy(() =>
      import("./WorkDesk").then((m) => ({ default: m.RequestsDesk })),
    ),
  },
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
  {
    path: dprPath,
    label: "Daily progress report",
    permission: dprView,
    flag: dprFlag,
    icon: "reports",
    Page: lazy(() => import("./Dprs")),
  },
  // The older "Site diary (DPR)" of the menu opens the same register.
  {
    path: "/site",
    label: "Site diary (DPR)",
    permission: dprCreate,
    flag: dprFlag,
    icon: "reports",
    Page: lazy(() => import("./Dprs")),
  },
  // ERP-098
  {
    path: approvalsPath,
    label: "Site work approvals",
    permission: deskView,
    flag: approvalFlag,
    icon: "work",
    Page: lazy(() => import("./Approvals")),
  },
  // ERP-394
  {
    path: productivityPath,
    label: "Productivity",
    permission: productivityView,
    flag: productivityFlag,
    icon: "site",
    Page: lazy(() => import("./Productivity")),
  },
  // ERP-099
];
