// The pages of the Drawings module. Each prompt adds its pages under its own
// line, and sets their paths to true in src/shared/enggPages.js.
import { lazy } from "react";
import {
  approvalFlag,
  approvalsPath,
  drawingView,
  enggFlag,
  filePath,
  homeView,
  movementFlag,
  queryCreate,
  queryFlag,
  queryView,
  registerFlag,
  settingsPath,
  siteFlag,
  submittalFlag,
  submittalsPath,
  submittalView,
  transmittalFlag,
  transmittalView,
  usesFlag,
  usesPath,
  usesView,
} from "../../../shared/engg.js";
import {
  drawingPath,
  registerPath,
  sitePath,
} from "../../../shared/enggRegister.js";
import {
  copyPath,
  queriesPath,
  queryPath,
  raisePath,
  transmittalPath,
  transmittalsPath,
} from "../../../shared/enggMovement.js";
// The list and one record are the same page.
const Transmittals = lazy(() => import("./Transmittals")),
  Queries = lazy(() => import("./Queries"));
/** @type {{path:string,label:string,permission:string,flag:string,icon:string,Page:any}[]} */
export const enggPages = [
  // ERP-081
  {
    path: settingsPath,
    label: "Drawings settings",
    permission: homeView,
    flag: enggFlag,
    icon: "files",
    Page: lazy(() => import("./Settings")),
  },
  // ERP-082
  // ERP-083
  {
    path: registerPath,
    label: "Drawing register",
    permission: drawingView,
    flag: registerFlag,
    icon: "files",
    Page: lazy(() => import("./Register")),
  },
  {
    path: drawingPath,
    label: "Drawing",
    permission: drawingView,
    flag: registerFlag,
    icon: "files",
    Page: lazy(() => import("./Drawing")),
  },
  {
    path: sitePath,
    label: "Current drawings for my site",
    permission: drawingView,
    flag: siteFlag,
    icon: "files",
    Page: lazy(() => import("./SiteDrawings")),
  },
  // ERP-084
  {
    path: usesPath,
    label: "Drawing use log",
    permission: usesView,
    flag: usesFlag,
    icon: "files",
    Page: lazy(() => import("./UseLog")),
  },
  {
    path: filePath,
    label: "Drawing file",
    permission: drawingView,
    flag: usesFlag,
    icon: "files",
    Page: lazy(() => import("./File")),
  },
  // ERP-085
  {
    path: transmittalsPath,
    label: "Transmittals and copies",
    permission: transmittalView,
    flag: transmittalFlag,
    icon: "files",
    Page: Transmittals,
  },
  {
    path: transmittalPath,
    label: "Transmittal",
    permission: transmittalView,
    flag: transmittalFlag,
    icon: "files",
    Page: Transmittals,
  },
  {
    path: copyPath,
    label: "Controlled copy",
    permission: transmittalView,
    flag: movementFlag,
    icon: "files",
    Page: lazy(() => import("./Copy")),
  },
  {
    path: queriesPath,
    label: "Technical queries (TQ)",
    permission: queryView,
    flag: queryFlag,
    icon: "files",
    Page: Queries,
  },
  {
    path: queryPath,
    label: "Technical query (TQ)",
    permission: queryView,
    flag: queryFlag,
    icon: "files",
    Page: Queries,
  },
  {
    path: raisePath,
    label: "Raise a technical query",
    permission: queryCreate,
    flag: queryFlag,
    icon: "files",
    Page: lazy(() => import("./RaiseQuery")),
  },
  // ERP-086
  {
    path: submittalsPath,
    label: "Design submittals",
    permission: submittalView,
    flag: submittalFlag,
    icon: "files",
    Page: lazy(() => import("./DesignSubmittals")),
  },
  // ERP-087
  {
    path: approvalsPath,
    label: "Drawings approvals",
    permission: drawingView,
    flag: approvalFlag,
    icon: "files",
    Page: lazy(() => import("./Approvals")),
  },
  // ERP-088
];
