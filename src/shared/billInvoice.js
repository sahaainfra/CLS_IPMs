// The GST tax invoice to the client and the notes on it (ERP-139): the words that the
// server and the page share. No rate stands here: it comes with the bill.
export const invoiceFlag = "ff.bill.p2219",
  invoiceView = "bill.invoice.view",
  invoiceCreate = "bill.invoice.create",
  invoiceApprove = "bill.invoice.approve",
  invoiceType = "BILL_TAX_INVOICE",
  invoicesPath = "/bill/tax-invoices";
export const docKinds = { INVOICE: "Tax invoice", CREDIT: "Credit note", DEBIT: "Debit note" };
export const invoiceFormats = { INVOICE: "CLS/BIL/F-30", CREDIT: "CLS/BIL/F-31", DEBIT: "CLS/BIL/F-32" };
// The names of the notes in the books.
export const notePapers = { CREDIT: "BILL_CREDIT_NOTE", DEBIT: "BILL_DEBIT_NOTE" };
export const invoiceStates = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  RETURNED: "Returned",
  APPROVED: "Issued",
  CANCELLED: "Dropped",
};
export const noteReasons = {
  CERTIFICATION: "The client certified another amount",
  REVISION: "The bill was revised",
  RATE: "The GST rate of the contract changed",
  SETTLEMENT: "Settlement of the final bill",
};
export const irnStates = {
  NOT_NEEDED: "E-invoice off",
  PENDING: "Waiting for the IRN",
  GENERATED: "IRN received",
};
// Where the money of the bill behind the invoice stands.
export const receivableStates = {
  WAITING: "Not certified yet",
  OPEN: "To be paid",
  OVERDUE: "Overdue",
  PART: "Paid in part",
  PAID: "Paid",
};
// The day order of the three moments when an invoice can be made.
export const momentOrder = ["SUBMISSION", "CERTIFICATION", "PAYMENT"];
export const noProvider = "E-invoice provider not set up";
