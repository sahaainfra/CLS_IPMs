// The pages of BIM. This file and src/shared/bimPaths.js are all that the first
// load of the app knows of BIM: no 3D code is imported here, now or later.
import { lazy } from "react";
import {
  bimFlag as flag,
  bimSettings,
  modelsPath,
  modelView,
  settingsPath,
} from "../../../shared/bimPaths.js";
/** @type {{path:string,label:string,permission:string,flag:string,icon:string,Page:any}[]} */
export const bimPages = [
  {
    path: modelsPath,
    label: "BIM models",
    permission: modelView,
    flag,
    icon: "folder",
    Page: lazy(() => import("./Models")),
  },
  {
    path: settingsPath,
    label: "BIM settings",
    permission: bimSettings,
    flag,
    icon: "settings",
    Page: lazy(() => import("./Settings")),
  },
];
