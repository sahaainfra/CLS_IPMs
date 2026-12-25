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
  ["open", "Quantity still to come"],
  ["dueOn", "Due date"],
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
