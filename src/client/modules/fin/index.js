import { lazy } from "react";
import { coaView, setupPath } from "../../../shared/finance.js";
import {
  accountPath,
  financePages,
  wbsMappingPath,
} from "../../../shared/financePages.js";
import { setupReportsPath } from "../../../shared/financeReports.js";
const Master = lazy(() => import("./MasterPage"));
const WbsMapping = lazy(() => import("./WbsMapping"));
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
  ...financePages.map((page) => ({
    ...page,
    icon: "folder",
    Page: page.path === wbsMappingPath ? WbsMapping : Master,
  })),
  {
    ...accounts,
    path: accountPath,
    label: "Account",
    icon: "folder",
    Page: Master,
  },
  {
    ...accounts,
    path: setupReportsPath,
    label: "Finance set-up reports",
    icon: "folder",
    Page: lazy(() => import("./SetupReports")),
  },
];
