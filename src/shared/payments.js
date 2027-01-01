// Payments and the limits on cash: the page, the rights and the words, once for
// the server and the browser. No limit, band or rate stands here.
export const paymentsPath = "/finance/payment-runs",
  paymentsFlag = "ff.fin.p2325",
  // The project ledger has a right fin.payment.view that quantity surveyors
  // hold too. Who is paid, and how much, is for Accounts only.
  payView = "fin.payrun.view",
  payCreate = "fin.payrun.create",
  payRelease = "fin.payrun.release",
  cashView = "fin.cashpay.view",
  cashCreate = "fin.cashpay.create";
export const runType = "FIN_PAYMENT",
  lineType = "FIN_PAYMENT_LINE",
  exceptionType = "FIN_CASH_EXCEPTION";
export const releasedEvent = "fin.payment.released",
  returnedEvent = "fin.payment.returned",
  supplierAdvanceEvent = "proc.advance.paid",
  subAdvanceEvent = "ctr.post.advance_paid";
export const paymentTabs = [
  ["", "Payment runs"],
  ["open", "To pay"],
  ["cash", "Cash payments"],
  ["limits", "Limits"],
];
export const runStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  APPROVED: "Approved, to release",
  RELEASED: "Released",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export const runTones = {
  DRAFT: undefined,
  SUBMITTED: "wait",
  RETURNED: "bad",
  APPROVED: "wait",
  RELEASED: "good",
  REJECTED: "bad",
  WITHDRAWN: undefined,
};
// The order in which money goes out.
export const priorities = {
  STATUTORY: "Statutory",
  MSME: "MSME",
  CRITICAL: "Critical",
  DUE: "By due date",
};
export const priorityOrder = Object.keys(priorities);
export const holdLabels = {
  MATCH: "Held: match",
  PO: "Held: PO not ready",
  COMPLIANCE: "Held: compliance",
  BANK: "Held: bank change",
  ACCOUNT: "Held: no checked bank account",
  DISPUTE: "Held: dispute",
  RETENTION: "Held: retention",
  APPROVAL: "Waiting for approval",
};
// Why a payable that may be paid is not in the run.
export const leftWords = {
  APPROVAL: "Not approved yet",
  LIMIT: "Above the cash limit, for the next run",
  LATER: "Not due yet",
  ACCOUNT: "The bank account of ours is for other projects",
  NOTHING: "Nothing left to pay",
  GST: "Only GST is left, and it is not in GSTR-2B",
};
export const payModes = { BANK: "Bank file", CHEQUE: "Cheques" };
export const lineStates = {
  OPEN: "In proposal",
  PAID: "Paid",
  RETURNED: "Returned by the bank",
  DROPPED: "Taken out",
};
// The dated limits of payments, by their code in the master.
export const limitCodes = {
  CASH_PAYMENT: {
    label: "Cash to one person in a day",
    law: "Income-tax Act, section 40A(3)",
    figure: "Cash payment limit",
  },
  CASH_TRANSPORT: {
    label: "Cash to one person in a day for hire of goods carriages",
    law: "Income-tax Act, section 40A(3A)",
  },
  CASH_RECEIPT: {
    label: "Cash receipt from one person",
    law: "Income-tax Act, section 269ST",
    figure: "Cash receipt limit",
  },
  BAND_CFO: { label: "The CFO approves a payment run above" },
  BAND_DIR: { label: "A Director approves a payment run above" },
};
export const limitKind = "PAY_LIMIT",
  caseKind = "CASH_CASE";
export const cashKinds = {
  IMPREST: "Imprest voucher",
  WAGES: "Wages in cash",
  PETTY: "Petty bill",
  ADVANCE: "Advance in cash",
  TRANSPORT: "Hire of a goods carriage",
  STORE: "Cash purchase of Stores",
  MACHINE: "Service bill of a machine",
};
// What a person enters by hand. The other kinds come from their own paper.
export const cashByHand = ["IMPREST", "WAGES", "PETTY", "ADVANCE", "TRANSPORT"];
export const receiptKinds = {
  SCRAP: "Sale of scrap",
  HIRE_OUT: "Hire-out",
  STAFF: "Recovery from staff",
};
export const cashStates = {
  ALLOWED: "Within the limit",
  BLOCKED: "Blocked",
  ASKED: "Exception asked",
  EXCEPTION: "Exception approved",
  BANK: "To be paid by bank",
  CANCELLED: "Cancelled",
};
export const cashTones = {
  ALLOWED: "good",
  BLOCKED: "bad",
  ASKED: "wait",
  EXCEPTION: "wait",
  BANK: undefined,
  CANCELLED: undefined,
};
export const blockedWords =
    "Cash above the limit to one person in a day: the expense may not be allowed",
  splitWords = "Split: more than one entry to one person in a day passes the limit",
  receiptWords = "Cash receipt at or above the limit of the law is refused";
// The columns of the bank file. A bank with a template of its own gets one when
// its columns are known.
export const bankColumns = [
  "Payment reference",
  "Payee",
  "IFSC",
  "Account number",
  "Amount",
  "Payment date",
  "Remark",
];
export const lastFour = (v) => "XXXX " + v;
