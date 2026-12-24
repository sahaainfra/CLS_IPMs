export const changeType = "FMC_CHANGE";
export const coaView = "fin.coa.view";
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
  TDS_SECTION: "TDS section",
  CURRENCY: "Currency",
  EXCHANGE_RATE: "Exchange rate",
  BANK: "Bank and IFSC",
  PAYMENT_TERM: "Payment term",
};
