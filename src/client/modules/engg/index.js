// The pages of the Drawings module. Each prompt adds its pages under its own
// line, and sets their paths to true in src/shared/enggPages.js.
import { lazy } from "react";
import {
  drawingView,
  enggFlag,
  filePath,
  homeView,
  settingsPath,
  usesFlag,
  usesPath,
  usesView,
} from "../../../shared/engg.js";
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
  // ERP-086
  // ERP-087
  // ERP-088
];
