// Client billing (Step 22): the rights, flags, states and words that the server
// and the pages share. The step has the flags ff.bill.p2210 to p2235, one for
// each prompt ERP-130 to ERP-155.
export const settingsFlag = "ff.bill.p2210",
  measureFlag = "ff.bill.p2213",
  billFlag = "ff.bill.p2214",
  deductionFlag = "ff.bill.p2215",
  variationFlag = "ff.bill.p2216",
  deviationFlag = "ff.bill.p2217",
  certificationFlag = "ff.bill.p2218",
  guaranteeFlag = "ff.bill.p2220";
export const homeView = "bill.home.view",
  measureView = "bill.mb.view",
  measureCreate = "bill.mb.create",
  billPrepare = "bill.client_bill.prepare",
  billCheck = "bill.client_bill.check",
  billApprove = "bill.client_bill.approve",
  billSubmit = "bill.client_bill.submit",
  certificationRecord = "bill.certification.record",
  certificationAccept = "bill.certification.accept",
  receiptRecord = "bill.receipt.record",
  deductionDecide = "bill.deduction.decide",
  settingsEdit = "bill.settings.edit";
// The types of the papers in the approval engine.
export const measureType = "BILL_MB",
  billType = "CLIENT_BILL",
  certificationType = "BILL_CERTIFICATION",
  receiptType = "BILL_RECEIPT",
  overrideType = "BILL_OVERRIDE",
  // ERP-135: an instalment of the advance, and what we do about a deduction of the client
  advanceType = "BILL_ADVANCE",
  deductionType = "BILL_DEDUCTION";
export const settingsPath = "/bill/settings",
  measurePath = "/bill/mb-entries",
  billsPath = "/bill/client-bills",
  deductionsPath = "/bill/deductions",
  trackerPath = "/bill/tracker";

export const billKinds = {
  RA: "Running account bill (RA bill)",
  STAGE: "Stage payment statement (SPS)",
  MILESTONE: "Milestone bill",
  MIXED: "Bill with several parts",
  ESCALATION: "Price variation (escalation)",
  FINAL: "Final bill",
};
// The number of a bill is the contract's own: LVR-A/RA-18, NH44-B/SPS-15.
export const billPrefix = (kind, stageWise) =>
  kind === "ESCALATION" ? "ESC" : stageWise ? "SPS" : "RA";
// Our own way of a bill.
export const billStates = {
  DRAFT: "Draft",
  IN_APPROVAL: "In approval",
  APPROVED: "Approved, not sent",
  SUBMITTED: "With the client",
  CERTIFIED: "Certified",
  SUPERSEDED: "Superseded",
  WITHDRAWN: "Withdrawn",
};
// The steps of the client on a bill, in order.
export const clientSteps = {
  NOT_SENT: "Not sent",
  SUBMITTED: "Submitted",
  CHECKED: "Checked",
  RECOMMENDED: "Recommended",
  CERTIFIED: "Certified",
  PAID: "Paid",
};
// What a gate names when it holds a line.
export const holdSources = {
  NCR: "Open NCR",
  RFI: "Inspection not approved",
  PERMIT: "No active permit",
  EXTRA_NOT_APPROVED: "Extra item not approved",
  CLIENT_DEFERRED: "Deferred by the client",
  PROOF_MISSING: "Proof missing",
};
// Why the client certified less than we claimed.
export const differenceReasons = {
  QUANTITY: "Quantity not accepted",
  RATE: "Rate not accepted",
  DEFERRED: "Deferred to a later bill",
  PART_CLAIM: "Part claim reduced",
  ARITHMETIC: "Arithmetic",
};
export const clientDeductionKinds = {
  SAFETY_PENALTY: "Safety penalty",
  QUALITY: "Quality recovery",
  COMPENSATION_FOR_DELAY: "Compensation for delay",
  REJECTED_WORK: "Rejected work",
  WATER_POWER: "Water and electricity",
  TESTING: "Testing charges",
  OTHER: "Other recovery",
};
export const deductionKinds = {
  GST: "GST",
  RETENTION: "Retention",
  SECURITY: "Security deposit",
  ADVANCE: "Mobilisation advance recovery",
  SECURED_PAID: "Secured advance paid",
  SECURED_RECOVERED: "Secured advance recovered",
  TDS: "Income tax TDS",
  GST_TDS: "GST TDS",
  CESS: "Labour cess",
  WITHHELD: "Milestone money withheld",
  // ERP-135
  ADVANCE_INTEREST: "Interest on the mobilisation advance",
  WITHHELD_REFUND: "Milestone money refunded",
};
// The names of the same deductions in the ledger of certified bills (Step 11).
export const ledgerKinds = {
  RETENTION: "Retention",
  SECURITY: "Security deposit",
  ADVANCE: "Mobilisation advance",
  SECURED_RECOVERED: "Secured advance",
  TDS: "Income tax TDS",
  GST_TDS: "GST TDS",
  CESS: "Labour cess",
  WITHHELD: "Milestone money withheld",
  ADVANCE_INTEREST: "Interest on the mobilisation advance",
};
// What is always on. Nobody can switch it off, so it is not an option.
export const alwaysOn = [
  "Nothing is billed that is not measured and approved.",
  "Every deduction and recovery is filled by the server from its source. Nobody types an amount.",
  "A certification is entered only from the client's document, which is attached.",
  "Every decision is made online through the approval protocol, never offline, by phone or in a chat line.",
  "A submitted bill cannot change. A correction is a new revision, or a credit or debit note.",
  "Tax invoice numbers have no gaps.",
  "Money received is recorded only by Accounts, against a bank reference.",
];
export const offlineRefused = "Decisions are made online, as per the protocol";
