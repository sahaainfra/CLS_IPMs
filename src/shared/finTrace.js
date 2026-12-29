// The words and the lists of the chain of papers, once for the server and the
// browser.
export const tracePath = "/finance/trace";
export const traceFlag = "ff.fin.p2319";
export const traceView = "fin.trace.view";
// The heading of a step in the chain.
export const stepLabels = {
  ORDER: "Order",
  RECEIPT: "Goods received",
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
