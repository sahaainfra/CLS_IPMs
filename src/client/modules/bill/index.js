// The pages of Client billing. Each prompt adds its pages under its own line,
// and sets their paths to true in src/shared/billPages.js.
import { lazy } from "react";
import { settingsEdit, settingsFlag, settingsPath } from "../../../shared/bill.js";
/** @type {{path:string,label:string,permission:string,flag:string,icon:string,Page:any}[]} */
export const billPages = [
  // ERP-130
  {
    path: settingsPath,
    label: "Billing settings",
    permission: settingsEdit,
    flag: settingsFlag,
    icon: "settings",
    Page: lazy(() => import("./Settings")),
  },
  // ERP-131
  // ERP-132
  // ERP-133
  // ERP-134
  // ERP-135
  // ERP-136
  // ERP-137
  // ERP-138
  // ERP-139
  // ERP-140
  // ERP-141
  // ERP-142
  // ERP-143
  // ERP-144
  // ERP-145
];
