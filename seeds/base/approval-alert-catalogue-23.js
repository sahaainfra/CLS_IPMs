import { alerts10 } from "./approval-alert-catalogue-10.js";
import { shutAlerts } from "./approval-alert-catalogue-shut.js";
// The papers whose final approval is told to the group chats, and the groups. The
// server writes what a company does not have yet when it starts; after that the
// company changes its rows on the settings page. ERP-199 adds the papers of every
// module that are not here; until then they are listed there as Not routed.
// P is the group of the project of the paper, the other words are departments. A
// minus in front of a group hides the amount there.
const row = (docType, title, department, groups, more = {}) => ({
  docType,
  title,
  department,
  groups: groups.map((g) => ({
    group: g.replace("-", ""),
    showAmount: !g.startsWith("-"),
  })),
  sensitivity: "NORMAL",
  mode: "INSTANT",
  finalAct: "APPROVED",
  ...more,
});
const hourly = { mode: "HOURLY" },
  evening = { mode: "EVENING" },
  personal = { sensitivity: "PERSONAL", step: 5 },
  step = (n, rows) => rows.map((r) => ({ step: n, ...r }));
const own = [
  ...step(15, [
    row("PROC_INDENT", "Purchase request", "PURCHASE", ["P", "PURCHASE"]),
    row("PROC_COMPARISON", "Comparison of quotes", "PURCHASE", ["PURCHASE"]),
    row("PROC_RELEASE", "Purchase order", "PURCHASE", ["P", "PURCHASE", "STORES"]),
    row("PROC_ORDER", "Purchase order", "PURCHASE", ["P", "PURCHASE", "STORES"]),
    row("PROC_ORDER_REV", "Changed purchase order", "PURCHASE", ["P", "PURCHASE", "STORES"]),
  ]),
  ...step(16, [
    row("INV_GRN", "Goods receipt", "STORES", ["STORES", "PURCHASE"], hourly),
    row("INV_GRN_EXCEPTION", "Goods receipt with a difference", "STORES", ["P", "STORES", "PURCHASE"]),
    row("INV_ISSUE", "Issue slip", "STORES", ["STORES"], hourly),
    row("INV_TRANSFER", "Stock transfer", "STORES", ["STORES"]),
    row("INV_RECON", "Stock reconciliation", "STORES", ["P", "STORES"]),
  ]),
  ...step(17, [
    row("CTR_WO", "Work order", "SUBCONTRACTS", ["P", "SUBCONTRACTS"]),
    row("CTR_WO_RELEASE", "Work order", "SUBCONTRACTS", ["P", "SUBCONTRACTS"]),
    row("CTR_JMS", "Joint measurement", "SUBCONTRACTS", ["SUBCONTRACTS"], hourly),
    row("CTR_SUB_BILL", "Subcontractor bill", "SUBCONTRACTS", ["P", "SUBCONTRACTS", "ACCOUNTS"]),
    row("CTR_ADVANCE", "Subcontractor advance", "SUBCONTRACTS", ["SUBCONTRACTS", "ACCOUNTS"]),
    row("CTR_RET_RELEASE", "Retention release", "SUBCONTRACTS", ["SUBCONTRACTS", "ACCOUNTS"]),
    row("CTR_DEBIT_NOTE", "Debit note", "SUBCONTRACTS", ["SUBCONTRACTS", "ACCOUNTS"]),
  ]),
  ...step(18, [
    row("ENGG_DRAWING_IFC", "Drawing for construction", "DRAWINGS", ["P", "DRAWINGS", "SITE"]),
    row("ENGG_RFI_CLOSE", "Technical query answered", "DRAWINGS", ["P", "DRAWINGS"]),
  ]),
  ...step(19, [
    row("SITE_DAILY_LABOUR", "Daily labour", "SITE", ["-P"], evening),
    row("SITE_DAILY_MEASURES", "Work done of the day", "SITE", ["-P"], evening),
    row("SITE_DPR", "Daily progress report", "SITE", ["P"], evening),
  ]),
  ...step(20, [
    row("QA_INSPECTION_REQUEST", "Inspection request", "QUALITY", ["P", "QUALITY"], hourly),
    row("QA_POUR_CARD", "Pour card", "QUALITY", ["P", "QUALITY", "SITE"]),
    row("QA_CUBE_TEST", "Cube test", "QUALITY", ["QUALITY"], hourly),
    row("QA_NCR_CLOSURE", "NCR", "QUALITY", ["P", "QUALITY"]),
  ]),
  ...step(21, [
    row("HSE_PERMIT", "Work permit", "SAFETY", ["P", "SAFETY"]),
    row("HSE_INCIDENT_CLOSURE", "Incident", "SAFETY", ["SAFETY", "MANAGEMENT"]),
    row("HSE_PENALTY", "Safety penalty", "SAFETY", ["HR_PAYROLL", "MANAGEMENT"], { sensitivity: "PERSONAL" }),
  ]),
  ...step(22, [
    row("BILL_MB", "Measurement for the client", "BILLING", ["P", "BILLING"]),
    row("CLIENT_BILL", "Client bill", "BILLING", ["P", "BILLING", "ACCOUNTS"]),
    row("BILL_CERTIFICATION", "Client certificate", "BILLING", ["P", "BILLING", "ACCOUNTS"]),
  ]),
  ...step(12, [
    row("BUD_BUDGET", "Budget", "BILLING", ["P", "MANAGEMENT"]),
    row("BUD_CHANGE", "Budget change", "BILLING", ["P", "MANAGEMENT"]),
    row("BUD_CONTINGENCY", "Use of contingency", "BILLING", ["P", "MANAGEMENT"]),
  ]),
  ...step(7, [
    row("PLANT_SERVICE_BILL", "Repair or service bill", "PLANT", ["PLANT", "ACCOUNTS"]),
  ]),
  ...step(23, [
    row("FIN_AP_BILL", "Supplier bill", "ACCOUNTS", ["ACCOUNTS"]),
    row("FIN_AP_DIRECT", "Supplier bill", "ACCOUNTS", ["ACCOUNTS"]),
    row("FIN_VOUCHER", "Manual voucher", "ACCOUNTS", ["ACCOUNTS"], { sensitivity: "CONFIDENTIAL" }),
    // The last act is the release: the money goes out then.
    row("FIN_PAYMENT", "Payment run", "ACCOUNTS", ["-P", "ACCOUNTS", "MANAGEMENT"], { finalAct: "RELEASED" }),
    row("FIN_CASH_EXCEPTION", "Cash above the limit", "ACCOUNTS", ["ACCOUNTS", "MANAGEMENT"]),
  ]),
  ...["PAY_RUNS", "PAY_RUN", "HR_PAYROLL"].map((t) =>
    row(t, "Salary run", "HR_PAYROLL", ["HR_PAYROLL", "MANAGEMENT"], personal),
  ),
  ...["PAY_WAGE_RUNS", "WAGE_RUN"].map((t) =>
    row(t, "Wage run", "HR_PAYROLL", ["HR_PAYROLL", "MANAGEMENT"], personal),
  ),
  row("PAY_FNF", "Final settlement", "HR_PAYROLL", ["HR_PAYROLL", "MANAGEMENT"], personal),
];
const titles = {
  SOR_EDITION: "Edition of a rate schedule",
  OWN_RATE: "Own rate",
  OH_PROFIT_PROFILE: "Overhead and profit profile",
  TENDER_COSTING: "Cost of a tender",
  TENDER_REQUIREMENTS: "Requirements of a tender",
  TDR_TENDER: "Tender",
  TDR_BID_DECISION: "Decision to bid",
  TDR_SUBMISSION: "Tender submission",
  TDR_EMD: "Tender deposit or fee",
  TDR_AWARD: "Award",
  BD_CREDENTIAL: "Credential",
  BD_LEAD: "Lead",
  BD_OPPORTUNITY: "Opportunity",
  BD_DIRECT_AWARD: "Direct award",
  BD_OPTION: "Option of tenders",
  SHUT_TRANSFER: "Shuttering transfer",
  SHUT_LOSS: "Lost shuttering",
  SHUT_HIRE_BILL: "Hire bill of shuttering",
};
// The older lists name groups of tenders. They are part of Estimation here.
const groupOf = {
  TENDERS: "ESTIMATION",
  TENDER_TEAM: "ESTIMATION",
  DIRECTORS: "MANAGEMENT",
  PROJECT: "P",
};
const older = (rows, department, n) =>
  step(
    n,
    rows.map((r) =>
      row(r.docType, titles[r.docType], department, [
        ...new Set(r.groups.map((g) => groupOf[g] ?? g)),
      ]),
    ),
  );
export const alertCatalogue = [
  ...own,
  ...older(alerts10, "ESTIMATION", 10),
  ...older(shutAlerts, "STORES", 16),
];
