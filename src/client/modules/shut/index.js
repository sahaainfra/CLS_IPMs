// The pages of Shuttering.
import { lazy } from "react";
import {
  hirePath,
  homePath,
  movesPath,
  registerPath,
  setsPath,
  settingsPath,
  shutFlag,
  shutView,
} from "../../../shared/shuttering.js";
const page = (path, label, Page, icon = "folder") => ({
  path,
  label,
  permission: shutView,
  flag: shutFlag,
  icon,
  Page,
});
/** @type {{path:string,label:string,permission:string,flag:string,icon:string,Page:any}[]} */
export const shutPages = [
  page(homePath, "Shuttering", lazy(() => import("./Home"))),
  page(registerPath, "Shuttering register", lazy(() => import("./Register"))),
  page(movesPath, "Shuttering movements", lazy(() => import("./Moves"))),
  page(setsPath, "Formwork sets", lazy(() => import("./Sets"))),
  page(hirePath, "Shuttering hire and cost", lazy(() => import("./Hire"))),
  page(
    settingsPath,
    "Shuttering settings",
    lazy(() => import("./Settings")),
    "settings",
  ),
];
