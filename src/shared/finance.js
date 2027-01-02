import { cash } from "./rupees.js";
import { figureLabels, replayKind, sides } from "./finPostings.js";
import {
  optionFields,
  optionKind,
  portalModes,
  revenueMethods,
} from "./finOptionFields.js";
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
  STOCK_AGEING: "Stock ageing rule",
  [optionKind]: "Accounts option",
  BANK_ACCOUNT: "Company bank account",
  GST_SETTING: "GST registration",
  POSTING_RULE: "Posting rule",
  [replayKind]: "Replay of postings",
  TDS_SECTION: "TDS section",
  TDS_FORM: "TDS form",
  CURRENCY: "Currency",
  EXCHANGE_RATE: "Exchange rate",
  BANK: "Bank and IFSC",
  PAYMENT_TERM: "Payment term",
  PAY_LIMIT: "Limit of payments",
  CASH_CASE: "Case of a cash exception",
  PROTOCOL_LIMIT: "Limit of an approval",
  ASSET_CLASS: "Class of fixed assets",
  TAX_BLOCK: "Tax block",
  TAX_OPENING: "Opening value of a tax block",
  GST_RULE: "GST rule",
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
  provisionAccount: "Value reduction account",
  slowDays: "Slow-moving from days",
  nonMovingDays: "Non-moving from days",
  slowRate: "Slow-moving, % a month",
  nonMovingRate: "Non-moving, % a month",
  floor: "Lowest value, % of cost",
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
  method: "Method of depreciation",
  lifeMonths: "Life in months",
  residualBp: "Value at the end, % of the cost",
  secondShiftBp: "More for a second shift (%)",
  assetAccount: "Account of the assets",
  wearAccount: "Account of the depreciation so far",
  costAccount: "Account of the yearly cost",
  taxBlock: "Tax block",
  rateBp: "Rate (%)",
  additionalBp: "Additional rate (%)",
  shortDays: "Full rate from days of use",
  shortBp: "Share of the rate below it (%)",
  confirmed: "Confirmed by the accountant",
  year: "Financial year from April",
  debit: "Debit",
  credit: "Credit",
  lines: "Lines",
  journals: "Journals",
  amountPaise: "Amount",
  value: "Value",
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
  // The fields of the options of Accounts.
  follow: "Same as company",
  ...Object.fromEntries(
    Object.entries(optionFields).map(([key, f]) => [key, f.label]),
  ),
};
// The masters that keep revisions, by the word in their address. An account and
// its dimension rules are one record.
export const masterTypes = {
  accounts: { entity: "fin.account", kinds: ["ACCOUNT", "DIMENSIONS"] },
  "cost-heads": { entity: "fin.cost_head", kinds: ["COST_HEAD"] },
  "cost-codes": { entity: "fin.cost_code", kinds: ["COST_CODE"] },
  "category-mappings": {
    entity: "fin.category_mapping",
    kinds: ["CATEGORY_MAPPING"],
  },
  "bank-accounts": {
    entity: "fin.bank_account",
    kinds: ["BANK_ACCOUNT"],
    right: "fin.bank.view",
  },
  "gst-settings": {
    entity: "fin.gst_setting",
    kinds: ["GST_SETTING"],
    right: "fin.gst_setting.view",
  },
  "posting-rules": {
    entity: "fin.posting_rule",
    kinds: ["POSTING_RULE"],
    right: "fin.posting_rule.view",
  },
  "tds-sections": { entity: "fin.tds_section", kinds: ["TDS_SECTION"] },
  "tds-forms": { entity: "fin.tds_form", kinds: ["TDS_FORM"] },
  "payment-terms": { entity: "fin.payment_term", kinds: ["PAYMENT_TERM"] },
  currencies: { entity: "fin.currency", kinds: ["CURRENCY"] },
  banks: { entity: "fin.bank", kinds: ["BANK"] },
};
// What differs between two revisions: field, old and new value.
export const compareRevisions = (from, to) =>
  Object.keys({ ...from.values, ...to.values })
    .map((field) => ({
      field,
      old: from.values[field] ?? null,
      new: to.values[field] ?? null,
    }))
    .filter((c) => JSON.stringify(c.old) !== JSON.stringify(c.new));
const plain = {
  ...rules,
  ...recordStates,
  ...accountTypes,
  ...termEvents,
  ...formKinds,
  ...laws,
  ...costClasses,
  ...revenueMethods,
  ...portalModes,
  IND_AS: "Ind AS",
};
export const showValue = (v, field = "") => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  // The lines of a posting rule.
  if (field === "lines")
    return v
      .map((l) => [sides[l.side], l.account, figureLabels[l.figure]].join(" "))
      .join(", ");
  if (Array.isArray(v)) return v.join(", ") || "—";
  if (field.endsWith("Milli")) return (v / 1000).toFixed(2) + " %";
  if (field.endsWith("Bp")) return (v / 100).toFixed(2) + " %";
  if (field.endsWith("Paise")) return cash(v);
  return plain[v] ?? String(v);
};
