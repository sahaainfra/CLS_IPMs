// Who makes, checks and approves each subcontract paper: names that the server
// and the pages share.
import {
  advanceType,
  certificateType,
  closeType,
  debitNoteType,
  materialType,
  measurementType,
  noDuesType,
  openingPath,
  openingType,
  releaseType,
  retentionType,
  subBillType,
  subRegType,
  workComparisonType,
  workOrderType,
} from "./subcontracts.js";
import { compliancePath, waiverType } from "./labour.js";
export const subApprovalFlag = "ff.ctr.p1716",
  subApprovalView = "ctr.approval.view",
  subApprovalsPath = "/ctr/sub-approvals",
  subRulesPath = "/ctr/approval-rules",
  subDayPath = "/ctr/my-day",
  changeType = "CTR_WO_CHANGE",
  firmChangeType = "CTR_SUB_CHANGE",
  // A step is late after a day. After two days the next person up is told.
  subLateHours = 24,
  subAboveHours = 48;
// Checks that are named by what they confirm.
const checks = [
  "PAN, GST and firm documents",
  "Bank account",
  "Labour licence, PF, ESI and insurance",
  "Final measurement",
  "Material",
  "Machines and tools",
  "Safety and camp",
  "Labour dues, PF and ESI",
  "No open NCR",
];
export const subStepKind = ({ role, label }) =>
  /^(ACCMGR|CFO)$/.test(role)
    ? "FINANCE"
    : /check/i.test(label) || checks.includes(label)
      ? "CHECK"
      : "APPROVE";
// Every kind of paper: its number, who makes it, its record, its page, and
// what waits until the last step has said yes.
export const subPapers = {
  [subRegType]: {
    prefix: "SCR",
    title: "Subcontractor registration",
    maker: "Procurement In-charge",
    entity: "ctr_subcontractor_requests",
    path: "/ctr/subcontractors",
    stops: "Not chosen for any work",
  },
  [workComparisonType]: {
    prefix: "CS",
    title: "Work comparison",
    maker: "Procurement In-charge",
    entity: "proc_comparisons",
    path: "/ctr/work-rfqs",
    stops: "No work order is made from it",
  },
  [workOrderType]: {
    prefix: "WO",
    title: "Work order",
    maker: "Procurement In-charge or Quantity Surveyor",
    entity: "ctr_work_orders",
    path: "/ctr/work-orders",
    stops: "Not issued and not measured",
  },
  [releaseType]: {
    prefix: "WO",
    title: "Work order within its comparison",
    maker: "Procurement In-charge or Quantity Surveyor",
    entity: "ctr_work_orders",
    path: "/ctr/work-orders",
    stops: "Not issued and not measured",
  },
  [changeType]: {
    prefix: "WO",
    title: "Change of a work order",
    maker: "Procurement In-charge or Quantity Surveyor",
    entity: "ctr_wo_revisions",
    path: "/ctr/work-orders",
    stops: "The change does not count",
  },
  [openingType]: {
    prefix: "WOP",
    title: "Work order placed before the ERP",
    maker: "Procurement Manager",
    entity: "ctr_work_orders",
    path: openingPath,
    stops: "Not measured and not billed",
  },
  [measurementType]: {
    prefix: "JMS",
    title: "Measurement sheet",
    maker: "Site Engineer",
    entity: "ctr_measurements",
    path: "/ctr/measurements",
    stops: "Not billed",
  },
  [subBillType]: {
    prefix: "SRA",
    title: "RA bill",
    maker: "Quantity Surveyor",
    entity: "ctr_bills",
    path: "/ctr/sub-bills",
    stops: "Not payable",
  },
  [advanceType]: {
    prefix: "SAD",
    title: "Subcontract advance",
    maker: "Quantity Surveyor or Procurement In-charge",
    entity: "ctr_advances",
    path: "/ctr/advances",
    stops: "Not payable",
  },
  [debitNoteType]: {
    prefix: "SDN",
    title: "Debit note",
    maker: "The person who saw it",
    entity: "ctr_debit_notes",
    path: "/ctr/debit-notes",
    stops: "Not taken from a bill",
  },
  [materialType]: {
    prefix: "SMR",
    title: "Material reconciliation",
    maker: "Storekeeper or Quantity Surveyor",
    entity: "ctr_material_accounts",
    path: "/ctr/material-recons",
    stops: "Nothing is recovered",
  },
  [retentionType]: {
    prefix: "RTR",
    title: "Retention release",
    maker: "Quantity Surveyor",
    entity: "ctr_retention_releases",
    path: "/ctr/retention",
    stops: "Not payable",
  },
  [noDuesType]: {
    prefix: "NDC",
    title: "No dues",
    maker: "Quantity Surveyor",
    entity: "ctr_closures",
    path: "/ctr/no-dues",
    stops: "No final bill and no release",
  },
  [closeType]: {
    prefix: "",
    title: "Closing of the work order",
    maker: "Quantity Surveyor",
    entity: "ctr_closures",
    path: "/ctr/closing",
    stops: "The work order stays open",
  },
  [certificateType]: {
    prefix: "SCC",
    title: "Completion certificate",
    maker: "Quantity Surveyor",
    entity: "ctr_closures",
    path: "/ctr/completion-certificates",
    stops: "Not given to the subcontractor",
  },
  [waiverType]: {
    prefix: "",
    title: "Payment waiver",
    maker: "Project Manager or Finance",
    entity: "ctr_pay_waivers",
    path: compliancePath,
    stops: "The payment stays on hold",
  },
};
