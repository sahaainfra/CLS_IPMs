import { lazy } from "react";
import { coaView, setupPath } from "../../../shared/finance.js";
import { accountPath, financePages } from "../../../shared/financePages.js";
const Master = lazy(() => import("./MasterPage"));
const [accounts] = financePages;
export const finPages = [
  {
    path: setupPath,
    label: "Finance set-up",
    permission: coaView,
    flag: "ff.mdm.p0605",
    icon: "settings",
    Page: lazy(() => import("./setup/FinSetupHomePage")),
  },
  ...financePages.map((page) => ({ ...page, icon: "folder", Page: Master })),
  {
    ...accounts,
    path: accountPath,
    label: "Account",
    icon: "folder",
    Page: Master,
  },
];
