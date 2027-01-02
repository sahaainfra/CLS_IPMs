// The pages of Quality. Each prompt adds its pages under its own line, and sets
// their paths to true in src/shared/qaPages.js.
import { lazy } from "react";
import {
  additionFlag,
  approvalFlag,
  cardsPath,
  cardView,
  holdsPath,
  homeView,
  pourFlag,
  inspectCreate,
  inspectFlag,
  ncrFlag,
  ncrsPath,
  ncrView,
  checklistFlag,
  contractFlag,
  itpView,
  portalFlag,
  portalView,
  qaFlag,
  reportView,
  requestCreate,
  requestFlag,
  requestView,
  settingsEdit,
  settingsPath,
  testFlag,
  testView,
} from "../../../shared/qa.js";
import { approvalsPath } from "../../../shared/qaApprovals.js";
import { auditsPath, curingPath, elementsPath, lookaheadPath } from "../../../shared/qaAdditions.js";
import { checklistsPath, templateView } from "../../../shared/qaChecklists.js";
import { contractRulesPath, externalPath, externalView, methodsPath, tpqaPath } from "../../../shared/qaContract.js";
import { testsPath } from "../../../shared/qaTests.js";
/** @type {{path:string,label:string,permission:string,flag:string,icon:string,Page:any}[]} */
export const qaModulePages = [
  // ERP-101
  {
    path: settingsPath,
    label: "Quality options",
    permission: settingsEdit,
    flag: qaFlag,
    icon: "settings",
    Page: lazy(() => import("./QaOptions")),
  },
  // ERP-102
  // ERP-103
  {
    path: "/qa/inspection-requests",
    label: "Requests for inspection (RFI)",
    permission: requestView,
    flag: requestFlag,
    icon: "work",
    Page: lazy(() => import("./Requests")),
  },
  {
    path: "/qa/inspection-requests/new",
    label: "Raise RFI",
    permission: requestCreate,
    flag: requestFlag,
    icon: "work",
    Page: lazy(() => import("./RequestForm")),
  },
  // ERP-104
  {
    path: "/qa/inspection-requests/inspect",
    label: "Inspect",
    permission: inspectCreate,
    flag: inspectFlag,
    icon: "work",
    Page: lazy(() => import("./Inspect")),
  },
  // ERP-105
  {
    path: cardsPath,
    label: "Hold points and pour cards",
    permission: cardView,
    flag: pourFlag,
    icon: "work",
    Page: lazy(() => import("./PourCards")),
  },
  {
    path: holdsPath,
    label: "Hold points",
    permission: cardView,
    flag: pourFlag,
    icon: "work",
    Page: lazy(() => import("./HoldPoints")),
  },
  // ERP-106
  {
    path: "/qa/portal",
    label: "QC portal",
    permission: portalView,
    flag: portalFlag,
    icon: "work",
    Page: lazy(() => import("./Portal")),
  },
  // ERP-107
  {
    path: ncrsPath,
    label: "NCR register",
    permission: ncrView,
    flag: ncrFlag,
    icon: "work",
    Page: lazy(() => import("./Ncrs")),
  },
  // ERP-108
  {
    path: testsPath,
    label: "Tests",
    permission: testView,
    flag: testFlag,
    icon: "quality",
    Page: lazy(() => import("./QaTests")),
  },
  // ERP-109
  {
    path: externalPath,
    label: "External lab samples",
    permission: externalView,
    flag: contractFlag,
    icon: "work",
    Page: lazy(() => import("./ExternalSamples")),
  },
  {
    path: tpqaPath,
    label: "Third-party quality (TPQA)",
    permission: externalView,
    flag: contractFlag,
    icon: "work",
    Page: lazy(() => import("./Tpqa")),
  },
  {
    path: contractRulesPath,
    label: "Contract quality rules",
    permission: externalView,
    flag: contractFlag,
    icon: "work",
    Page: lazy(() => import("./ContractRules")),
  },
  {
    path: methodsPath,
    label: "Method statements",
    permission: itpView,
    flag: contractFlag,
    icon: "work",
    Page: lazy(() => import("./MethodStatements")),
  },
  // ERP-110
  {
    path: checklistsPath,
    label: "Checklists and tests",
    permission: templateView,
    flag: checklistFlag,
    icon: "work",
    Page: lazy(() => import("./Checklists")),
  },
  // ERP-111
  {
    path: curingPath,
    label: "Curing",
    permission: cardView,
    flag: additionFlag,
    icon: "work",
    Page: lazy(() => import("./Curing")),
  },
  {
    path: lookaheadPath,
    label: "Inspections of the coming days",
    permission: reportView,
    flag: additionFlag,
    icon: "work",
    Page: lazy(() => import("./Lookahead")),
  },
  {
    path: elementsPath,
    label: "Element quality files",
    permission: reportView,
    flag: additionFlag,
    icon: "work",
    Page: lazy(() => import("./ElementFiles")),
  },
  {
    path: auditsPath,
    label: "Quality audits",
    permission: reportView,
    flag: additionFlag,
    icon: "work",
    Page: lazy(() => import("./Audits")),
  },
  // ERP-112
  {
    path: approvalsPath,
    label: "Quality approvals",
    permission: homeView,
    flag: approvalFlag,
    icon: "work",
    Page: lazy(() => import("./Approvals")),
  },
  // ERP-113
];
