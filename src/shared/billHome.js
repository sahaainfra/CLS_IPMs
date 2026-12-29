// The two dashboards of Client billing (ERP-131): the names and words that the
// server and the pages share.
export const homeFlag = "ff.bill.p2211",
  qsFlag = "ff.bill.p2236",
  homePath = "/bill/home",
  qsPath = "/bill/qs",
  qsView = "bill.qs.view";
export { homeView } from "./bill.js";
export const planWords = {
  AHEAD: "Ahead",
  ON_PLAN: "On plan",
  BEHIND: "Behind",
};
// The chips above the list of bills. A bill can stand under several.
export const billChips = [
  "All",
  "Draft",
  "Waiting with me",
  "With the client",
  "Certified not paid",
  "Overdue",
  "Held lines",
];
export const ageBuckets = {
  NOT_DUE: "Not due yet",
  D30: "0 to 30 days",
  D60: "31 to 60 days",
  D90: "61 to 90 days",
  OLD: "More than 90 days",
};
// The blocks of the QS dashboard, each with its option bill.opt.qs_*.
export const qsBlocks = {
  chain: "Money chain of each project",
  next_bill: "Next bill to the client",
  subcontract: "Subcontract side",
  margin: "Margin of each item, client against subcontractor",
  variations: "Variations and extra items",
  escalation: "Price variation and material",
  budget: "Sale value, cost and margin",
};
export const chainSteps = {
  executed: "Executed",
  measured: "Measured",
  billed: "Billed",
  certified: "Certified",
  received: "Received",
};
export const readyWords = {
  READY: "Ready",
  NOT_READY: "Not ready",
  NOT_CHECKED: "Not checked",
  NOT_NEEDED: "Not needed",
};
export const marginWords = {
  OK: "Margin is fine",
  RATE_ABOVE: "Our rate is above the client's",
  PAID_ABOVE: "Paid above certified",
  UNKNOWN: "Not certified by item yet",
};
