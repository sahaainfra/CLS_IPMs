import { cash } from "./rupees.js";
// Names shared by the procurement server, its pages and the menu.
export const openingPath = "/proc/opening-orders",
  openingType = "PROC_OPENING",
  openingRight = "proc.opening.import",
  orderView = "proc.order.view",
  homePath = "/proc",
  homeView = "proc.home.view",
  plansPath = "/proc/purchase-plans",
  indentsPath = "/proc/indents",
  comparisonsPath = "/proc/comparisons",
  ordersPath = "/proc/orders",
  openingFlag = "ff.proc.p1501";
// The columns of the file with orders placed before the ERP, in its order.
export const openingColumns = [
  ["vendor", "Vendor code"],
  ["item", "Item code"],
  ["wbs", "WBS code"],
  ["quantity", "Quantity"],
  ["unit", "Unit"],
  ["rate", "Rate in rupees"],
  ["orderedOn", "Order date"],
  ["open", "Quantity still to come", false],
  ["dueOn", "Due date", false],
];
export const openingMax = 500;
export const orderStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Approved",
  ISSUED: "Issued",
  CLOSED: "Closed",
  CANCELLED: "Cancelled",
};
// What the menu says under a group: where the related work is.
export const groupNotes = {
  Procurement:
    "Work orders: Subcontracts (Step 17). Goods received and issues: Stores (Step 16).",
};
// The purchase plan of a month and the indents made from it.
export const planType = "PROC_PLAN",
  planView = "proc.plan.view",
  planEdit = "proc.plan.edit",
  indentCreate = "proc.indent.create",
  indentFlag = "ff.proc.p1502";
export const planLineStates = {
  TO_INDENT: "To indent",
  INDENTED: "Indented",
  ORDERED: "Ordered",
  BLOCKED: "Blocked",
  NOT_IN_BUDGET: "Not in budget",
  WAITING_ITEM_CODE: "Waiting for item code",
};
// Days between the order and the delivery, until the company changes them.
export const leadDefaults = {
  CEM: 14,
  STL: 10,
  AGG: 7,
  WPR: 21,
  BRG: 45,
  HIR: 7,
  SRV: 7,
};

// Indents: what a site asks for. The key is what the list shows and filters.
export const indentType = "PROC_INDENT",
  indentView = "proc.indent.view",
  waitsForCode = "Waiting for the item code";
export const indentStates = {
  DRAFT: "Draft",
  BLOCKED: "Blocked",
  ITEM_CODE: "Waiting for item code",
  SUBMITTED: "Waiting",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  ORDERED: "Ordered",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
// The budget's answer to `POST /bud/check` in one line of words. `before` is
// what earlier lines of the same document take from the same budget line.
export function gateWords(
  answer,
  { item, unit },
  { milli = 0, paise = 0 } = {},
) {
  if (!answer.reference) return answer.result;
  const rev = answer.reference.split(" · ").at(-1);
  if (!answer.found) return `${answer.result} · ${item} is not in ${rev}`;
  if (answer.waiting)
    return `Waiting for a revision · Allowed once ${answer.waiting.reference.split(" · ").at(-1)} is approved (waiting with ${answer.waiting.name})`;
  if (answer.budgetUnit)
    return `${answer.result} · Quantity not compared: the budget is in ${answer.budgetUnit}`;
  if (answer.result === "Within budget") return `${answer.result} · ${rev}`;
  const left =
    answer.reasonType === "QUANTITY_CHANGE"
      ? ((answer.quantityLeft - milli) / 1000).toFixed(3) + " " + unit
      : cash(answer.balance - paise);
  return `${answer.result} · ${left} left in ${rev}`;
}
// The same answer for an order: what it needs beyond the budget, and where.
export function orderWords(answer, { item, unit }) {
  const plain = gateWords(answer, { item, unit });
  if (!answer.found || answer.result === "Within budget") return plain;
  const rev = answer.reference.split(" · ").at(-1),
    need =
      answer.reasonType === "QUANTITY_CHANGE"
        ? ((answer.requestedQty - answer.quantityLeft) / 1000).toFixed(3) +
          " " +
          unit
        : cash(answer.amountPaise - answer.balance),
    more = `Needs ${need} more than ${rev} has on ${answer.wbsCode}`;
  return answer.waiting
    ? `Waiting for a revision · ${more}. ${plain.split(" · ").slice(1).join(" · ")}`
    : `${answer.result} · ${more}`;
}
// Purchase orders. An order inside what its statement chose needs fewer steps.
export const orderFlag = "ff.proc.p1504",
  orderCreate = "proc.order.create",
  orderType = "PROC_ORDER",
  releaseType = "PROC_RELEASE",
  // An amendment, a short close or a cancellation of an approved order.
  amendFlag = "ff.proc.p1505",
  revisionType = "PROC_ORDER_REV",
  orderAmend = "proc.order.amend",
  orderClose = "proc.order.close",
  orderTypes = { PO: "Purchase", HIRE: "Hire", SERVICE: "Service" },
  priceBases = {
    DELIVERED: "Delivered at site",
    EX_WORKS: "Ex-works plus freight",
  };
// Hire: what the rate counts, and the words of its unit. The volume of a tipper
// is its measured body, so its unit is never read as a measured quantity.
export const hireBases = {
    MONTH: { label: "Month", unit: "month" },
    DAY: { label: "Day", unit: "day" },
    HOUR: { label: "Hour", unit: "hour" },
    M3: { label: "m³ carried", unit: "m³ of body volume" },
  },
  // Tippers and dumpers are the only machines hired by the volume they carry.
  carrier = "TIP",
  fuelBy = { US: "By us", VENDOR: "By the vendor" },
  lumpSum = "lump sum",
  orderPrefix = { PO: "PO", HIRE: "HO", SERVICE: "SO" },
  orderFormat = {
    PO: "CLS/PUR/F-01",
    HIRE: "CLS/PUR/F-02",
    SERVICE: "CLS/PUR/F-03",
  };
// Approved vendors, requests for quotation and the vendors' quotations.
export const vendorsPath = "/proc/vendors-by-category",
  rfqsPath = "/proc/rfqs",
  rfqView = "proc.rfq.view",
  rfqCreate = "proc.rfq.create",
  quoteEnter = "proc.quote.enter",
  vendorListEdit = "proc.vendorlist.edit",
  rfqFlag = "ff.proc.p1503",
  // Material above this amount at budget rate needs three vendors or a reason.
  threeVendorsAbovePaise = 50000000;
export const vendorStates = {
  APPROVED: "Approved",
  ON_HOLD: "On hold",
  EXPIRED: "Expired",
};
export const rfqStates = { DRAFT: "Draft", SENT: "Sent", CLOSED: "Closed" };
export const landedRate = (l) =>
  l.ratePaise + (l.freightPaise || 0) + (l.otherPaise || 0);
// The comparative statement: which vendor, at what landed rate, and why.
export const comparisonType = "PROC_COMPARISON",
  comparisonView = "proc.cs.view",
  comparisonCreate = "proc.cs.create";
// Deliveries still to come, the calls to the vendor, and the rates paid.
export const followUpPath = "/proc/follow-up",
  lastRatesPath = "/proc/last-rates",
  followUpEdit = "proc.followup.edit",
  ratesView = "proc.rates.view",
  // Percent of a delivery that a goods receipt may take beyond the order.
  receiptTolerance = "proc.receipt_tolerance_pct",
  // A suggestion needs a larger difference from the rate library, in percent.
  rateDifference = 3;
export const deliveryStates = {
  LATE: "Late",
  TODAY: "Due today",
  DUE: "Due",
  VENDOR: "Delivered by vendor",
  PART: "Partly received",
  SHORT: "Received short",
  RECEIVED: "Received",
};
