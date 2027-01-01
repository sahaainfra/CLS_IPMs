import { lazy } from "react";
import { coaView, setupPath } from "../../../shared/finance.js";
import {
  accountPath,
  financePages,
  wbsMappingPath,
} from "../../../shared/financePages.js";
import { setupReportsPath } from "../../../shared/financeReports.js";
import {
  settingsFlag,
  settingsPath,
  settingsRight,
} from "../../../shared/finOptionFields.js";
import {
  postingsFlag,
  postingsPath,
  postingsView,
} from "../../../shared/finPostings.js";
import { traceFlag, tracePath, traceView } from "../../../shared/finTrace.js";
import {
  apAnswer,
  payablesFlag,
  payablesPath,
} from "../../../shared/payables.js";
import {
  cashView,
  paymentsFlag,
  paymentsPath,
} from "../../../shared/payments.js";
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
  // The Accounts step (ERP-157 onwards)
  {
    path: payablesPath,
    label: "Supplier bills",
    permission: apAnswer,
    flag: payablesFlag,
    icon: "folder",
    Page: lazy(() => import("./Payables")),
  },
  {
    path: paymentsPath,
    label: "Payments",
    permission: cashView,
    flag: paymentsFlag,
    icon: "folder",
    Page: lazy(() => import("./Payments")),
  },
  {
    path: postingsPath,
    label: "Postings",
    permission: postingsView,
    flag: postingsFlag,
    icon: "folder",
    Page: lazy(() => import("./Postings")),
  },
  {
    path: tracePath,
    label: "Where this money went",
    permission: traceView,
    flag: traceFlag,
    icon: "folder",
    Page: lazy(() => import("./Trace")),
  },
  {
    path: settingsPath,
    label: "Accounts settings",
    permission: settingsRight,
    flag: settingsFlag,
    icon: "settings",
    Page: lazy(() => import("./AccountSettings")),
  },
];
