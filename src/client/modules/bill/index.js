// The pages of Client billing. Each prompt adds its pages under its own line,
// and sets their paths to true in src/shared/billPages.js.
import { lazy } from "react";
import {
  billFlag,
  billPrepare,
  billsPath,
  certificationRecord,
  deductionFlag,
  deductionsPath,
  homeView,
  measureFlag,
  measurePath,
  measureView,
  settingsEdit,
  settingsFlag,
  settingsPath,
  trackerPath,
} from "../../../shared/bill.js";
import { certFlag, certNewPath, certsPath, receiptsPath } from "../../../shared/billCert.js";
import { invoiceFlag, invoicesPath, invoiceView } from "../../../shared/billInvoice.js";
import { checkPath } from "../../../shared/billBook.js";
import { billNewPath, billSheetPath } from "../../../shared/billRa.js";
import { homeFlag, homePath, qsFlag, qsPath, qsView } from "../../../shared/billHome.js";
import { termsFlag, termsPath } from "../../../shared/billTermPaths.js";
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
  {
    path: homePath,
    label: "Client billing dashboard",
    permission: homeView,
    flag: homeFlag,
    icon: "home",
    Page: lazy(() => import("./home/ClientBillingHomePage")),
  },
  {
    path: qsPath,
    label: "QS dashboard",
    permission: qsView,
    flag: qsFlag,
    icon: "home",
    Page: lazy(() => import("./home/QsDashboardPage")),
  },
  // ERP-132
  {
    path: termsPath,
    label: "Contract billing terms",
    permission: homeView,
    flag: termsFlag,
    icon: "files",
    Page: lazy(() => import("./Terms")),
  },
  // ERP-133
  {
    path: measurePath,
    label: "Client measurement book",
    permission: measureView,
    flag: measureFlag,
    icon: "files",
    Page: lazy(() => import("./Book")),
  },
  {
    path: checkPath,
    label: "Client check",
    permission: measureView,
    flag: measureFlag,
    icon: "files",
    Page: lazy(() => import("./ClientCheck")),
  },
  // ERP-134
  {
    path: billsPath,
    label: "Bills (RA and stage)",
    permission: homeView,
    flag: billFlag,
    icon: "files",
    Page: lazy(() => import("./Bills")),
  },
  {
    path: billNewPath,
    label: "New bill",
    permission: billPrepare,
    flag: billFlag,
    icon: "files",
    Page: lazy(() => import("./BillNew")),
  },
  {
    path: billSheetPath,
    label: "Bill checklist",
    permission: homeView,
    flag: billFlag,
    icon: "files",
    Page: lazy(() => import("./BillChecklist")),
  },
  // ERP-135
  {
    path: deductionsPath,
    label: "Deductions and advances",
    permission: homeView,
    flag: deductionFlag,
    icon: "files",
    Page: lazy(() => import("./Deductions")),
  },
  // ERP-136
  // ERP-137
  // ERP-138
  {
    path: trackerPath,
    label: "Certification and payments",
    permission: homeView,
    flag: certFlag,
    icon: "files",
    Page: lazy(() => import("./Tracker")),
  },
  {
    path: certsPath,
    label: "Certifications",
    permission: homeView,
    flag: certFlag,
    icon: "files",
    Page: lazy(() => import("./Certifications")),
  },
  {
    path: certNewPath,
    label: "Record certification",
    permission: certificationRecord,
    flag: certFlag,
    icon: "files",
    Page: lazy(() => import("./CertificationNew")),
  },
  {
    path: receiptsPath,
    label: "Money received",
    permission: homeView,
    flag: certFlag,
    icon: "files",
    Page: lazy(() => import("./Receipts")),
  },
  // ERP-139
  {
    path: invoicesPath,
    label: "Tax invoices",
    permission: invoiceView,
    flag: invoiceFlag,
    icon: "files",
    Page: lazy(() => import("./TaxInvoices")),
  },
  // ERP-140
  // ERP-141
  // ERP-142
  // ERP-143
  // ERP-144
  // ERP-145
];
