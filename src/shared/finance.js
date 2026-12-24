import { cash } from "./rupees.js";
export const changeType = "FMC_CHANGE";
export const coaView = "fin.coa.view";
export const setupPath = "/finance/setup";
export const dimensions = [
  ["BRANCH", "Branch"],
  ["PROJECT", "Project"],
  ["SITE", "Site"],
  ["WBS", "WBS"],
  ["COST_CENTRE", "Cost centre"],
  ["PROFIT_CENTRE", "Profit centre"],
  ["DEPARTMENT", "Department"],
  ["EMPLOYEE", "Employee"],
  ["EQUIPMENT", "Equipment"],
];
export const rules = {
  MANDATORY: "Mandatory",
  OPTIONAL: "Optional",
  NOT_ALLOWED: "Not allowed",
};
export const accountTypes = {
  CURRENT: "Current account",
  CASH_CREDIT: "Cash credit",
  OVERDRAFT: "Overdraft",
  DEPOSIT: "Deposit",
};
export const termEvents = {
  GOODS_RECEIVED: "Goods received",
  CERTIFICATION: "Certification",
  INVOICE: "Invoice",
  GUARANTEE: "Bank guarantee",
  DEFECTS_PERIOD: "End of the defects liability period",
};
// The type of a budget line, as the budget keeps it.
export const resourceTypes = {
  MATERIAL: "Material",
  PLANT_CONCRETE: "Concrete from our plant",
  LABOUR: "Labour",
  EQUIPMENT: "Machinery",
  TRANSPORT: "Transport",
  SUBCONTRACT: "Subcontract",
  OVERHEAD: "Site overheads",
  OTHER: "Other direct costs",
};
// A cost code takes the class of its head. The letters of a code say nothing.
export const costClasses = {
  DIRECT: "Direct cost",
  SITE_OVERHEAD: "Site overhead",
  HEAD_OFFICE: "Head office",
};
export const formKinds = {
  CERTIFICATE: "Certificate",
  STATEMENT: "Statement",
  CHALLAN: "Challan",
};
export const laws = { INCOME_TAX: "Income tax", GST: "GST" };
export const changeStates = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export const recordStates = { ACTIVE: "Active", BLOCKED: "Blocked" };
export const kindLabels = {
  ACCOUNT: "Account",
  DIMENSIONS: "Dimension rules",
  COST_HEAD: "Cost head",
  COST_CODE: "Cost code",
  CATEGORY_MAPPING: "Item category mapping",
  BANK_ACCOUNT: "Company bank account",
  GST_SETTING: "GST registration",
  POSTING_RULE: "Posting rule",
  TDS_SECTION: "TDS section",
  TDS_FORM: "TDS form",
  CURRENCY: "Currency",
  EXCHANGE_RATE: "Exchange rate",
  BANK: "Bank and IFSC",
  PAYMENT_TERM: "Payment term",
};
// Words of the fields a change request can hold.
export const fieldLabels = {
  ...Object.fromEntries(dimensions),
  name: "Name",
  group: "Account group",
  state: "Status",
  parent: "Head above",
  head: "Cost head",
  account: "Account",
  description: "Description",
  inventoryAccount: "Stock account",
  expenseAccount: "Expense account",
  costCode: "Cost code",
  words: "Words to match",
  ifsc: "IFSC",
  type: "Type",
  last4: "Last four digits",
  main: "Main",
  projects: "Projects",
  stateName: "State",
  address: "Address",
  worksGstCode: "Works contract",
  clientTdsProjects: "Client GST TDS",
  effectiveFrom: "From",
  debit: "Debit",
  credit: "Credit",
  section: "Section",
  nature: "Nature of payment",
  costClass: "Cost class",
  section2025: "Section, Act of 2025",
  itemCategories: "Item Master categories",
  law: "Law",
  kind: "Type",
  oldCode: "Replaces form",
  individualMilli: "Individual or HUF",
  otherMilli: "Others",
  thresholdPaise: "Threshold",
  base: "Base currency",
  ratePaise: "Rate",
  source: "Source",
  bank: "Bank",
  branch: "Branch",
  city: "City",
  days: "Days",
  fromEvent: "Counted from",
  advanceMilli: "Advance",
  retentionMilli: "Retention",
};
const plain = {
  ...rules,
  ...recordStates,
  ...accountTypes,
  ...termEvents,
  ...formKinds,
  ...laws,
  ...costClasses,
};
export const showValue = (v, field = "") => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.join(", ") || "—";
  if (field.endsWith("Milli")) return (v / 1000).toFixed(2) + " %";
  if (field.endsWith("Paise")) return cash(v);
  return plain[v] ?? String(v);
};
