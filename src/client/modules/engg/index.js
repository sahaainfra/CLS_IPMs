// The pages of the Drawings module. Each prompt adds its pages under its own
// line, and sets their paths to true in src/shared/enggPages.js.
import { lazy } from "react";
import {
  drawingView,
  enggFlag,
  homeView,
  registerFlag,
  settingsPath,
  siteFlag,
} from "../../../shared/engg.js";
import {
  drawingPath,
  registerPath,
  sitePath,
} from "../../../shared/enggRegister.js";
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
  // ERP-085
  // ERP-086
  // ERP-087
  // ERP-088
];
