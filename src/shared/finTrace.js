// The words and the lists of the chain of papers, once for the server and the
// browser.
export const tracePath = "/finance/trace";
export const traceFlag = "ff.fin.p2319";
export const traceView = "fin.trace.view";
// The heading of a step in the chain.
export const stepLabels = {
  ORDER: "Order",
  RECEIPT: "Goods receipt",
  INVOICE: "Supplier invoice",
  ACCOUNTS_BILL: "Bill in Accounts",
  MEASURE: "Measurement",
  BILL: "Bill",
  CERTIFICATE: "Certificate",
  TAX_INVOICE: "Tax invoice",
  COLLECTION: "Client receipt",
  PAYMENT: "Payment",
  BANK: "Bank",
  REASON: "Reason",
  DEBIT_NOTE: "Debit note",
  ISSUE: "Issue",
  RECOVERY: "Recovery",
  RUN: "Salary",
  AGREEMENT: "Agreement",
};
export const paperStates = {
  DONE: "Done",
  OPEN: "Open",
  WAITING: "Waiting for approval",
  DRAFT: "Draft",
  STOPPED: "Cancelled",
  NOT_YET: "Not yet",
  NONE: "No paper",
  HIDDEN: "Not shown to you",
};
export const postedStates = {
  POSTED: "Posted",
  FAILED: "Not posted: failed",
  WAITING: "Posts within a minute",
  MEMO: "Noted, no journal",
  NONE: "Not in the books",
};
// What the edit log of the books covers, with the tables behind each word.
export const auditObjects = {
  journals: "Journals",
  accounts: "Accounts and cost codes",
  rules: "Posting rules",
  taxes: "Tax masters",
  banks: "Bank accounts",
  partners: "Bank and GST details of partners",
  periods: "Financial years",
  settings: "Accounts settings",
};
/** The address of the chain of a paper. */
export const traceTo = (type, id) =>
  tracePath + "/" + type + "/" + encodeURIComponent(id);
// The pages that open one paper by its id. Under their heading stands the money
// line of the paper.
export const paperPages = {
  "/proc/orders": "PROC_ORDER",
  "/inv/grn": "INV_GRN",
  "/inv/issues": "INV_ISSUE",
  "/inv/returns": "INV_RETURN",
  "/inv/transfers": "INV_TRANSFER",
  "/inv/adjustments": "INV_ADJUST",
  "/inv/value-reductions": "INV_VALUE_REDUCTION",
  "/inv/reconciliations": "INV_RECON",
  "/ctr/work-orders": "CTR_WO",
  "/ctr/measurements": "CTR_JMS",
  "/ctr/sub-bills": "CTR_SUB_BILL",
  "/ctr/debit-notes": "CTR_DEBIT_NOTE",
  "/ctr/material-recons": "CTR_MAT_RECON",
  "/ctr/advances": "CTR_ADVANCE",
  "/ctr/retention": "CTR_RET_RELEASE",
  "/bill/mb-entries": "BILL_MB",
  "/bill/client-bills": "BILL_CLIENT_BILL",
  "/payroll/runs": "PAY_RUNS",
  "/payroll/wage-runs": "PAY_WAGE_RUNS",
  "/payroll/posting": "PAY_POSTING",
  "/payroll/fnf": "PAY_FNF",
  "/payroll/contractor-wages": "PAY_CONTRACTOR_WAGES",
  "/payroll/compliance": "PAY_COMPLIANCE",
  "/payroll/registers": "PAY_REGISTERS",
  "/plant/service-bills": "PLANT_SERVICE_BILL",
  "/plant/hire-bill": "PLANT_ACTION",
  "/plant/hire-agreements": "PLANT_HIRE_AGREEMENT",
  "/shut/moves": "SHUT_MOVE",
  "/qa/ncrs": "QA_NCR",
  "/hse/observations": "HSE_OBSERVATION",
  "/hse/penalties": "HSE_CLIENT_PENALTY",
  "/hse/incidents": "HSE_INCIDENT",
  "/site/labour": "SITE_DAILY_LABOUR",
  "/site/measure": "SITE_DAILY_MEASURES",
};
