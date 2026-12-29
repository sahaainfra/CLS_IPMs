// The pages of the Drawings module. Each prompt adds its pages under its own
// line, and sets their paths to true in src/shared/enggPages.js.
import { lazy } from "react";
import { enggFlag, homeView, settingsPath } from "../../../shared/engg.js";
import {
  submittalFlag,
  submittalsPath,
  submittalView,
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
  // ERP-085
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
  // ERP-088
];
