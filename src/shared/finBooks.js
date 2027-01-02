// The books of Accounts, the ledger and the manual vouchers: the words and the
// lists, once for the server and the browser.
export const booksPath = "/finance/books";
export const ledgerPath = "/finance/ledger";
export const vouchersPath = "/finance/journals";
export const booksFlag = "ff.fin.p2320";
export const ledgerView = "fin.ledger.view";
export const vouchersView = "fin.journal.view";
export const vouchersCreate = "fin.journal.create";
export const voucherType = "FIN_VOUCHER";
export const voucherEntity = "fin_voucher";
export const attachOption = "fin.opt.manual_jv_attach_from";
export const cfoOption = "fin.journal.cfo_limit";
export const books = {
  day: "Day book",
  cash: "Cash book",
  bank: "Bank book",
  journal: "Journal register",
  sales: "Sales register",
  purchase: "Purchase register",
};
export const ledgerTabs = [
  ["", "Ledger"],
  ["trial", "Trial balance"],
];
export const voucherTabs = [
  ["", "Vouchers"],
  ["reasons", "By reason and person"],
];
// The types of a voucher. Each page of Accounts writes its own series; a paper
// that came from a module by its rule is a journal (JV) and its type is read
// from the paper.
export const voucherTypes = {
  JV: "Journal",
  PV: "Payment voucher",
  RV: "Receipt voucher",
  CV: "Contra",
  DN: "Debit note",
  CN: "Credit note",
  SI: "Sales",
  PI: "Purchase",
  PAY: "Payroll",
  DEP: "Depreciation",
  REV: "Revenue recognition",
  OP: "Opening",
};
/** @type {Record<string,string>} */
export const paperTypes = {
  FIN_AP_BILL: "PI",
  FIN_AP_DIRECT: "PI",
  FIN_AP_DEBIT_NOTE: "DN",
  CTR_DEBIT_NOTE: "DN",
  BILL_TAX_INVOICE: "SI",
  BILL_CREDIT_NOTE: "CN",
  BILL_DEBIT_NOTE: "DN",
  PAYMENT: "PV",
  RECEIPT: "RV",
};
/** @param {{voucher_type:string,source_type:string,module:string}} j */
export const typeOfVoucher = (j) =>
  j.voucher_type !== "JV" && Object.hasOwn(voucherTypes, j.voucher_type)
    ? j.voucher_type
    : (paperTypes[j.source_type] ?? (j.module === "pay" ? "PAY" : "JV"));
// A control account holds the total of a register that a module keeps. Only the
// module writes there, so the register and the account stay equal.
/** @type {Record<string,string>} */
export const controlAccounts = {
  130001: "Stores",
  130002: "Stores",
  130004: "Stores",
  130005: "Stores",
  140001: "Client billing",
  140002: "Client billing",
  140004: "Client billing",
  140005: "Client billing",
  240001: "Client billing",
  240014: "Client billing",
  150001: "Payments and receipts",
  150002: "Payments and receipts",
  150004: "Payments and receipts",
  220001: "Payments and receipts",
  160001: "Supplier bills",
  230001: "Supplier bills",
  230002: "Supplier bills",
  230004: "Supplier bills",
  230006: "Supplier bills",
  160002: "Subcontracts",
  230003: "Subcontracts",
  230005: "Subcontracts",
  230007: "Subcontracts",
  230008: "Subcontracts",
  160003: "Payroll",
  240002: "Payroll",
  240003: "Payroll",
  240004: "Payroll",
  240005: "Payroll",
  240006: "Payroll",
  240015: "Payroll",
  240016: "Payroll",
  160011: "Accounts",
};
export const cashAccounts = ["150001", "150004"];
export const bankLedgers = ["150002", "220001"];
export const manualReasons = {
  ACCRUAL: "Accrual",
  PROVISION: "Provision",
  RECLASS: "Reclassification",
  CORRECTION: "Correction of an error",
  OPENING: "Opening balance",
  OTHER: "Other reason",
};
/** The reasons whose entry may be taken back on a later day. */
export const takenBack = ["ACCRUAL", "PROVISION"];
export const voucherStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export const creditWords = {
  CREDIT: "GST credit",
  PART: "GST credit for a part",
  BLOCKED: "No GST credit",
  REVERSE: "Reverse charge",
  NONE: "No GST",
};
// The reports of these pages in the download log, with their right.
export const bookReportKeys = {
  "fin-book": ledgerView,
  "fin-ledger": ledgerView,
  "fin-trial-balance": ledgerView,
  "fin-manual-vouchers": vouchersView,
};
/** The first day of the financial year of a day. */
export const yearStart = (day) => {
  const y = Number(day.slice(0, 4));
  return (day.slice(5) < "04-01" ? y - 1 : y) + "-04-01";
};
/** Debit is above zero. The word of the side stands behind the amount. */
export const sideOf = (paise) => (paise > 0 ? "Dr" : paise < 0 ? "Cr" : "");
