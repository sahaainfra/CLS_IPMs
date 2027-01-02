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
  lettersPath,
  partiesFlag,
  partiesPath,
  partiesView,
  partyPage,
} from "../../../shared/finParties.js";
import {
  centresFlag,
  centresView,
  costCentresPath,
  overheadsPath,
  profitCentresPath,
} from "../../../shared/finCentres.js";
import {
  booksFlag,
  booksPath,
  ledgerPath,
  ledgerView,
  vouchersPath,
  vouchersView,
} from "../../../shared/finBooks.js";
import {
  payrollPlantFlag,
  payrollPlantPath,
} from "../../../shared/finPayrollPlant.js";
import {
  cashView,
  paymentsFlag,
  paymentsPath,
} from "../../../shared/payments.js";
import {
  protocolFlag,
  protocolPath,
  protocolView,
} from "../../../shared/finProtocol.js";
import { bcaFlag, bcaPath, bcaView } from "../../../shared/budgetActual.js";
import { guaranteesFlag, guaranteesPath, guaranteesView } from "../../../shared/finGuarantees.js";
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
    path: payrollPlantPath,
    label: "Payroll and plant in the books",
    permission: ledgerView,
    flag: payrollPlantFlag,
    icon: "folder",
    Page: lazy(() => import("./payrollPlant/PayrollPlant")),
  },
  {
    path: booksPath,
    label: "Books of account",
    permission: ledgerView,
    flag: booksFlag,
    icon: "folder",
    Page: lazy(() => import("./books/Books")),
  },
  {
    path: ledgerPath,
    label: "Ledger and trial balance",
    permission: ledgerView,
    flag: booksFlag,
    icon: "folder",
    Page: lazy(() => import("./books/Ledger")),
  },
  {
    path: vouchersPath,
    label: "Manual vouchers",
    permission: vouchersView,
    flag: booksFlag,
    icon: "folder",
    Page: lazy(() => import("./books/Vouchers")),
  },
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
    path: guaranteesPath,
    label: "Guarantees and EMD",
    permission: guaranteesView,
    flag: guaranteesFlag,
    icon: "folder",
    Page: lazy(() => import("./guarantees/Guarantees")),
  },
  {
    path: bcaPath,
    label: "Budget and actual",
    permission: bcaView,
    flag: bcaFlag,
    icon: "folder",
    Page: lazy(() => import("./budget/BudgetActual")),
  },
  {
    path: postingsPath,
    label: "Postings",
    permission: postingsView,
    flag: postingsFlag,
    icon: "folder",
    Page: lazy(() => import("./Postings")),
  },
  ...[
    [partiesPath, "Party ledgers", lazy(() => import("./parties/Parties"))],
    [partyPage, "Party", lazy(() => import("./parties/Party"))],
    [
      lettersPath,
      "Balance confirmations",
      lazy(() => import("./parties/BalanceLetters")),
    ],
  ].map(([path, label, Page]) => ({
    path,
    label,
    permission: partiesView,
    flag: partiesFlag,
    icon: "folder",
    Page,
  })),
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
  {
    path: protocolPath,
    label: "Accounts protocol",
    permission: protocolView,
    flag: protocolFlag,
    icon: "settings",
    Page: lazy(() => import("./Protocol")),
  },
];
