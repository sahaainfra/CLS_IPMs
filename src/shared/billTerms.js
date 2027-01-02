// The billing terms of a client contract (ERP-132): what the page, the form and
// the server share. Step 11 owns a term wherever it has a field for it; the
// fields below are the ones that it has no field for.
export { termsFlag, termsPath } from "./billTermPaths.js";
export const termsEdit = "bill.terms.edit",
  termsType = "BILL_TERMS",
  // Where a term of Step 11 is changed.
  contractTermsPath = "/proj/project";
export const sourceRefused =
  "Change it in the contract terms of the project, Step 11";
export const termStates = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  RETURNED: "Returned",
  APPROVED: "In force",
  SUPERSEDED: "Superseded",
};
export const termCards = {
  CYCLE: "Bill cycle and certification",
  ADVANCES: "Advances",
  SECURITY: "Retention and security",
  TAX: "Deductions and taxes",
  PRICE: "Price variation",
  DEVIATION: "Deviation and consumption",
  DOCUMENTS: "Registers and documents",
  FINAL: "Final bill",
};
// What each person of the client does with a bill, and the step that it is.
export const chainWords = {
  checks: "CHECKED",
  recommends: "RECOMMENDED",
  certifies: "CERTIFIED",
  approves: "CERTIFIED",
};
export const registerRules = {
  NONE: "None",
  EVERY: "With every bill",
  ALTERNATE: "With each alternate bill and the final bill",
};
// The fields that stand here. `most` is the largest number or the longest text.
export const ownFields = [
  { key: "cutOffDay", card: "CYCLE", label: "Cut-off day", kind: "DAY", most: 31 },
  { key: "certifyingChain", card: "CYCLE", label: "Who certifies", kind: "CHAIN" },
  { key: "certificationDays", card: "CYCLE", label: "Client certifies within", kind: "DAYS", most: 365 },
  { key: "checkShare", card: "CYCLE", label: "Check share of the client", kind: "SHARES" },
  { key: "partMinimum", card: "CYCLE", label: "Minimum bill of each part", kind: "PART_MONEY" },
  { key: "stagePartClaim", card: "CYCLE", label: "Part claim of a stage", kind: "YESNO" },
  { key: "lateInterestBp", card: "CYCLE", label: "Interest on late payment, a year", kind: "PERCENT", most: 10000 },
  // ERP-138: the figure of the day, for the statement under the MSMED Act
  { key: "bankRateBp", card: "CYCLE", label: "Bank rate of the Reserve Bank, a year", kind: "PERCENT", most: 10000 },
  // ERP-135
  { key: "advanceInterestBp", card: "ADVANCES", label: "Interest on the mobilisation advance, a year", kind: "PERCENT", most: 10000 },
  { key: "securedItems", card: "ADVANCES", label: "Materials for the secured advance", kind: "ITEMS" },
  { key: "securityByPart", card: "SECURITY", label: "Security deposit for each part on its own", kind: "YESNO" },
  { key: "sacCode", card: "TAX", label: "SAC code", kind: "SAC" },
  { key: "priceComponents", card: "PRICE", label: "Shares of the price formula", kind: "COMPONENTS" },
  // ERP-136
  { key: "priceCycle", card: "PRICE", label: "Statement of the price variation", kind: "PRICE_CYCLE" },
  { key: "priceValue", card: "PRICE", label: "Value of the work in the formula", kind: "PRICE_VALUE" },
  { key: "priceParts", card: "PRICE", label: "Parts that get the price variation", kind: "PARTS" },
  { key: "extraOnAccountBp", card: "DEVIATION", label: "Extra items paid before approval", kind: "PERCENT", most: 10000 },
  // ERP-136
  { key: "consumptionNorms", card: "DEVIATION", label: "Material in one unit of an item", kind: "NORMS" },
  { key: "consumptionItems", card: "DEVIATION", label: "Stock items of each material", kind: "STOCK_MATERIALS" },
  { key: "consumptionRule", card: "DEVIATION", label: "Rule beyond the limit of consumption", kind: "TEXT", most: 300 },
  { key: "registersRule", card: "DOCUMENTS", label: "Registers with the bill", kind: "REGISTERS" },
  { key: "labourDocuments", card: "DOCUMENTS", label: "No bill without the labour documents", kind: "YESNO" },
  { key: "labourList", card: "DOCUMENTS", label: "Labour documents asked for", kind: "TEXT", most: 300 },
  { key: "billFormat", card: "DOCUMENTS", label: "Bill format of the client", kind: "TEXT", most: 200 },
  { key: "finalMinimumPaise", card: "FINAL", label: "Minimum of the final bill", kind: "MONEY" },
  { key: "finalRule", card: "FINAL", label: "Rule of the final bill", kind: "TEXT", most: 300 },
];
export const ownField = (key) => ownFields.find((f) => f.key === key);

export const clauseStates = {
  BUILT_IN: "Built in",
  MANUAL_CHECK: "Manual check",
  NOT_IN_CONTRACT: "Not in contract",
};
export const controlKinds = {
  GATE: "Gate",
  DEDUCTION: "Deduction",
  ALERT: "Alert",
  REPORT: "Report",
  RECORD: "Record",
  MANUAL: "A person checks",
  NONE: "None",
};
// The controls that a clause can have: what the ERP does, the prompts that
// build it, and what it leaves as proof.
export const controls = {
  GUARANTEE_DATES: {
    kind: "RECORD",
    note: "Due dates of the guarantee and the documents on the tracker",
    prompts: ["ERP-138", "ERP-140"],
    evidence: "Due dates and the papers attached",
  },
  GUARANTEE_REGISTER: {
    kind: "ALERT",
    note: "Guarantee register with its validity against the completion",
    prompts: ["ERP-140"],
    evidence: "Guarantee, its validity and the alerts",
  },
  RETENTION: {
    kind: "DEDUCTION",
    note: "Kept from each bill up to its limit, and released by the rule",
    prompts: ["ERP-135", "ERP-140"],
    evidence: "Deduction line of the bill and the ledger",
  },
  SECURITY: {
    kind: "DEDUCTION",
    note: "Security deposit kept from each bill, for each part on its own",
    prompts: ["ERP-135"],
    evidence: "Deduction line of the bill and the ledger",
  },
  DELAY: {
    kind: "RECORD",
    note: "Client deduction, with the time extension and the hindrance register behind it",
    prompts: ["ERP-135"],
    evidence: "Deduction record with the client's letter",
  },
  WITHHELD: {
    kind: "DEDUCTION",
    note: "Register of milestone money withheld, with the refund rule",
    prompts: ["ERP-135"],
    evidence: "Money withheld and refunded, by milestone",
  },
  MINIMUM_BILL: {
    kind: "GATE",
    note: "A bill below the minimum does not go for approval",
    prompts: ["ERP-134"],
    evidence: "Bill checklist line",
  },
  LABOUR_DOCUMENTS: {
    kind: "GATE",
    note: "No bill goes to the client before the labour documents are with the client",
    prompts: ["ERP-134", "ERP-119"],
    evidence: "Bill checklist line and the inward day of each document",
  },
  PRICE_VARIATION: {
    kind: "REPORT",
    note: "Price variation statement by component",
    prompts: ["ERP-136"],
    evidence: "Statement with the indices",
  },
  DEVIATION: {
    kind: "ALERT",
    note: "Deviation alert and statement by item",
    prompts: ["ERP-137"],
    evidence: "Deviation statement",
  },
  CONSUMPTION: {
    kind: "GATE",
    note: "Material used against the calculated need, before each bill",
    prompts: ["ERP-136"],
    evidence: "Consumption check of the bill",
  },
  STAGES: {
    kind: "GATE",
    note: "Payment stages of the contract, with their proof and part claims",
    prompts: ["ERP-134"],
    evidence: "Stage lines of the bill with their proof",
  },
  PARTS: {
    kind: "RECORD",
    note: "Two billing parts, each with its own certifying chain and bills",
    prompts: ["ERP-134"],
    evidence: "Bills by part",
  },
  TAX_DEDUCTIONS: {
    kind: "DEDUCTION",
    note: "Rates of the contract with switches; confirm with tax adviser",
    prompts: ["ERP-135"],
    evidence: "Deduction lines of the bill",
  },
  REGISTERS: {
    kind: "GATE",
    note: "Bill checklist lines for the registers and the tax-paid bills",
    prompts: ["ERP-134"],
    evidence: "Bill checklist line with the registers attached",
  },
  ADVANCES: {
    kind: "DEDUCTION",
    note: "Advances ledger, recovered from each bill by the rule of the contract",
    prompts: ["ERP-135"],
    evidence: "Deduction line of the bill and the ledger",
  },
  DISPUTE: {
    kind: "RECORD",
    note: "Dispute record on a difference in the certification",
    prompts: ["ERP-138"],
    evidence: "Dispute with its letters and days",
  },
  FOLLOW_UP: {
    kind: "ALERT",
    note: "Due days of certification and payment on the tracker",
    prompts: ["ERP-138"],
    evidence: "Tracker with the due and the real days",
  },
  TAX_INVOICE: {
    kind: "RECORD",
    note: "Tax invoice of each certified bill",
    prompts: ["ERP-139"],
    evidence: "Tax invoice with its number",
  },
  POINT_TO_RAISE: {
    kind: "NONE",
    note: "No clause; shown as a point to raise in the contract terms of the project",
    prompts: ["ERP-132"],
    evidence: "Point to raise and the client's answer",
  },
  NOT_NEEDED: {
    kind: "NONE",
    note: "Nothing to control",
    prompts: ["ERP-132"],
    evidence: "None",
  },
  BY_HAND: {
    kind: "MANUAL",
    note: "The Billing Manager checks it before the bill goes",
    prompts: ["ERP-132"],
    evidence: "Note on the bill",
  },
};
// The page where the work of a prompt stands. A prompt whose page is not built
// yet (billPages.js) is named as open, so nothing is called ready before it is.
export const promptPages = {
  "ERP-134": "/bill/client-bills",
  "ERP-135": "/bill/deductions",
  "ERP-136": "/bill/price-variation",
  "ERP-137": "/bill/deviations",
  "ERP-138": "/bill/tracker",
  "ERP-139": "/bill/tax-invoices",
  "ERP-140": "/bill/guarantees",
};
export const templates = {
  GOV_EPC_2024: "Government EPC, CPWD GCC (EPC) 2024 style",
};
