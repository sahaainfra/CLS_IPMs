// The alerts of final approvals in the group chats of the app: names, rights and
// words that the server and the browser share.
export const alertsFlag = "ff.fin.p2357";
export const approvalView = "ntf.approval.view";
export const alertsAdmin = "ntf.approval.admin";
export const approvalPath = "/approvals";
export const alertsPath = "/settings/approval-alerts";
export const chatPath = "/collab/messages";
/** The address of the approval of one paper. */
export const approvalTo = (docType, docId) =>
  approvalPath + "/" + encodeURIComponent(docType) + "/" + encodeURIComponent(docId);
// One chat group for each department. `roles` are in the group as long as they hold
// the role; `heads` change the alerts of their own department.
export const departments = {
  ACCOUNTS: { label: "Accounts", roles: ["CFO", "ACCMGR", "ACC", "FINEX", "SACC"], heads: ["CFO", "ACCMGR"] },
  PURCHASE: { label: "Purchase", roles: ["PROCMGR", "PROCIC"], heads: ["PROCMGR"] },
  STORES: { label: "Stores", roles: ["SK"], heads: [] },
  SUBCONTRACTS: { label: "Subcontracts", roles: ["COMMGR", "QS"], heads: ["COMMGR"] },
  DRAWINGS: { label: "Engineering and Drawings", roles: ["DOCCTRL", "DESIGN", "BIMCO"], heads: [] },
  SITE: { label: "Site", roles: ["PM", "CM", "SE", "SUPERVISOR"], heads: [] },
  QUALITY: { label: "Quality", roles: ["QCMGR", "QCE", "LABTECH"], heads: ["QCMGR"] },
  SAFETY: { label: "Safety", roles: ["HSEMGR", "HSEE"], heads: ["HSEMGR"] },
  PLANT: { label: "Plant and Machinery", roles: ["PLANTMGR", "PMSUP", "BPIC"], heads: ["PLANTMGR"] },
  HR_PAYROLL: { label: "HR and Payroll", roles: ["HRMGR", "PAY"], heads: ["HRMGR"] },
  BILLING: { label: "Billing and QS", roles: ["BILLMGR", "PCMGR", "PCE", "QS"], heads: ["BILLMGR"] },
  ESTIMATION: { label: "Estimation", roles: ["ESTMGR", "EST", "TDRMGR", "TDREX"], heads: ["ESTMGR"] },
  MANAGEMENT: { label: "Management", roles: ["DIR", "MD", "CFO"], heads: ["DIR"] },
};
export const departmentCodes = Object.keys(departments);
// Papers on one person and papers of the owners go to these groups alone.
export const closedGroups = ["ACCOUNTS", "HR_PAYROLL", "MANAGEMENT"];
export const classes = {
  NORMAL: "Normal",
  PERSONAL: "Personal",
  CONFIDENTIAL: "Confidential",
};
export const modes = {
  INSTANT: "At once",
  HOURLY: "Every hour",
  EVENING: "In the evening",
};
export const muteModes = { ON: "On", BELOW: "Muted below an amount", OFF: "Off" };
export const acts = {
  APPROVED: "Approved",
  RELEASED: "Released",
  REJECTED: "Rejected",
};
export const postStates = {
  QUEUED: "Waiting",
  POSTED: "Posted",
  FAILED: "Failed",
  MUTED: "Muted by everybody",
};
export const systemSender = "CLS Infra ERP · Approvals";
// The two reports, with their right.
export const logReport = "approval-alerts-log";
export const unroutedReport = "approval-not-routed";
export const alertReportKeys = {
  [logReport]: alertsAdmin,
  [unroutedReport]: alertsAdmin,
};
