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
  guaranteeFlag,
  homeView,
  measureFlag,
  measurePath,
  measureView,
  settingsEdit,
  settingsFlag,
  settingsPath,
  variationFlag,
  trackerPath,
} from "../../../shared/bill.js";
import { certFlag, certNewPath, certsPath, receiptsPath } from "../../../shared/billCert.js";
import { invoiceFlag, invoicesPath, invoiceView } from "../../../shared/billInvoice.js";
import { checkPath } from "../../../shared/billBook.js";
import { guaranteesPath } from "../../../shared/billGuarantees.js";
import { billNewPath, billSheetPath } from "../../../shared/billRa.js";
import { boqFlag, boqPath } from "../../../shared/billBoq.js";
import { stageFlag, stageMasterPath } from "../../../shared/billStages.js";
import { deviationFlag, deviationsPath, extrasPath, instructionsPath } from "../../../shared/billDeviation.js";
import { homeFlag, homePath, qsFlag, qsPath, qsView } from "../../../shared/billHome.js";
import { consumptionPath, pricePath } from "../../../shared/billPrice.js";
import { termsFlag, termsPath } from "../../../shared/billTermPaths.js";
import { typesFlag, typesPath } from "../../../shared/billTypes.js";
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
  {
    path: pricePath,
    label: "Price variation and consumption",
    permission: homeView,
    flag: variationFlag,
    icon: "files",
    Page: lazy(() => import("./PriceVariation")),
  },
  {
    path: consumptionPath,
    label: "Material consumption",
    permission: homeView,
    flag: variationFlag,
    icon: "files",
    Page: lazy(() => import("./Consumption")),
  },
  // ERP-137
  {
    path: deviationsPath,
    label: "Deviations and extra items",
    permission: homeView,
    flag: deviationFlag,
    icon: "files",
    Page: lazy(() => import("./Deviations")),
  },
  {
    path: extrasPath,
    label: "Extra items",
    permission: homeView,
    flag: deviationFlag,
    icon: "files",
    Page: lazy(() => import("./ExtraItems")),
  },
  {
    path: instructionsPath,
    label: "Client instructions",
    permission: measureView,
    flag: deviationFlag,
    icon: "files",
    Page: lazy(() => import("./Instructions")),
  },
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
  {
    path: guaranteesPath,
    label: "Guarantees and retention",
    permission: homeView,
    flag: guaranteeFlag,
    icon: "files",
    Page: lazy(() => import("./Guarantees")),
  },
  // ERP-141
  // ERP-142
  // ERP-143
  // ERP-144
  // ERP-145
  // ERP-146
  {
    path: typesPath,
    label: "Billing type",
    permission: homeView,
    flag: typesFlag,
    icon: "files",
    Page: lazy(() => import("./Types")),
  },
  // ERP-147
  {
    path: boqPath,
    label: "BOQ billing",
    permission: homeView,
    flag: boqFlag,
    icon: "files",
    Page: lazy(() => import("./types/boq/Boq")),
  },
  // ERP-148
  {
    path: stageMasterPath,
    label: "Stage master",
    permission: homeView,
    flag: stageFlag,
    icon: "files",
    Page: lazy(() => import("./types/stage/StageMaster")),
  },
];
