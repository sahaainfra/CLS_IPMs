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
import {
  centresFlag,
  centresView,
  costCentresPath,
  overheadsPath,
  profitCentresPath,
} from "../../../shared/finCentres.js";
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
  ...[
    [costCentresPath, "Cost centres", lazy(() => import("./centres/CostCentres"))],
    [profitCentresPath, "Profit centres", lazy(() => import("./centres/ProfitCentres"))],
    [overheadsPath, "Head office cost", lazy(() => import("./centres/Overheads"))],
  ].map(([path, label, Page]) => ({
    path,
    label,
    permission: centresView,
    flag: centresFlag,
    icon: "folder",
    Page,
  })),
  {
    path: postingsPath,
    label: "Postings",
    permission: postingsView,
    flag: postingsFlag,
    icon: "folder",
    Page: lazy(() => import("./Postings")),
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
