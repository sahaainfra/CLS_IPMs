// Stores: the page of the stock counted before the ERP, and shared words.
export const openingPath = "/inv/opening-stock",
  openingFlag = "ff.inv.p1601",
  openingRight = "inv.opening.import",
  openingType = "INV_OPENING",
  openingMax = 500,
  storesHome = "inv.home.view",
  storeEdit = "inv.store.edit",
  storesPath = "/inv/stores",
  ledgerView = "inv.ledger.view";
export const storeKinds = {
  MAIN: "Main store",
  SITE: "Site store",
  FUEL: "Fuel tank",
  YARD: "Yard",
};
// The columns of the file, in the order of the template.
export const openingColumns = [
  ["item", "Item code"],
  ["quantity", "Quantity"],
  ["unit", "Unit"],
  ["rate", "Rate in rupees"],
  ["store", "Store", false],
  ["bin", "Bin", false],
  ["lastMovedOn", "Last movement date", false],
  ["madeOn", "Manufacture date", false],
  ["reduction", "Value reduction so far", false],
];
export const openingStates = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Posted to stock",
};
// The home of the module.
export const homePath = "/inv",
  storesReport = "inv.report.view",
  ageingView = "inv.ageing.view",
  // Pages of this and the next prompts. Their buttons show once the page is there.
  receiptsPath = "/inv/grn",
  issuesPath = "/inv/issues",
  reorderPath = "/inv/reorder",
  requisitionsPath = "/inv/requisitions",
  transfersPath = "/inv/transfers",
  countsPath = "/inv/counts",
  ageingPath = "/inv/ageing",
  homeChips = [
    "All",
    "Today",
    "Waiting with me",
    "Waiting for photo",
    "In transit",
  ];
// A receipt against an order, a cash purchase, or material whose order is to
// come.
export const receiptKinds = {
  ORDER: "Order",
  CASH: "Cash purchase",
  AWAITED: "PO awaited",
};

// Goods received (ERP-051).
export const grnFlag = "ff.inv.p1602",
  grnView = "inv.grn.view",
  grnCreate = "inv.grn.create",
  grnLink = "inv.grn.link_order",
  holdEdit = "inv.quality_hold.edit",
  testEdit = "inv.needs_test.edit",
  grnType = "INV_GRN",
  exceptionType = "INV_GRN_EXCEPTION",
  closeType = "INV_GRN_CLOSE",
  grnEntity = "inv_grns",
  holdPath = "/inv/settings/quality-hold",
  // Material may come before its order. Off means: an approval first.
  noOrderOption = "inv.opt.no_po_receipt",
  beforeOrderOption = "inv.opt.use_before_po",
  remindAt = "inv.no_po.remind_at",
  // A cash purchase from this amount also needs Finance.
  cashFinancePaise = 1000000;
export const grnStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  POSTED: "Posted",
};
export const grnPhotos = {
  CHALLAN: "Challan",
  MATERIAL: "Material",
  WEIGHBRIDGE: "Weighbridge slip",
};
export const rejectReasons = [
  "Damaged",
  "Wrong size or grade",
  "Wet or set cement",
  "Short in measurement",
  "Other",
];
// One word for every received line. No test report is never a pass.
export const qualityStates = {
  NO_TEST: "No test needed",
  HOLD: "On quality hold",
  PASSED: "Test passed",
  NO_REPORT: "No test report",
  FAILED: "Test failed: do not use",
};
// These stop the stock that is left.
export const stoppedQuality = ["HOLD", "FAILED"];
// Received by measurement: the Site Engineer checks it.
export const measuredUnits = ["m³", "m3", "cum", "m", "rm", "rmt"];
export const rateSources = {
  EXPECTED_ORDER: "Rate of the expected order",
  LAST_ORDER: "Rate of the last order",
  BUDGET: "Budget rate",
  STORE_AVERAGE: "Average rate of the store",
  CASH: "Rate of the bill",
  GIVEN: "Rate given by Procurement",
  NONE: "Rate to be given",
};
export const noOrderWords =
  "Material came without a PO. Get the PO ready and link it here.";
export const billStates = {
  AWAITED: "PO awaited",
  LINKED: "Linked",
  CLOSED: "Closed without a PO",
};
export const vendorWords = ["Good", "Watch", "Poor", "Too few receipts"];
// The work of material whose work is not given yet.
export const workNotGiven = "NOT-GIVEN";

// The chips of a register. The word in the address keeps the chip after Back.
export const grnChips = [
  "Draft",
  "Waiting for photo",
  "Exception",
  "PO awaited",
  "On quality hold",
  "No test report",
  "Posted",
];
// Site requisitions and allocation (ERP-052).
export const reqFlag = "ff.inv.p1603",
  reqCreate = "inv.req.create",
  reqAllocate = "inv.req.allocate",
  reqType = "INV_REQ",
  // A requisition of less than this at budget rate, in the plan and within
  // budget, needs no approval.
  reqFreePaise = 50000000,
  // A reservation goes back to the Storekeeper this many days after its need.
  reserveDays = 7;
export const reqChips = [
  "To allocate",
  "Partly allocated",
  "Blocked by budget",
  "Waiting approval",
  "Done",
];
// The word of a requisition. The quantities decide it once it is approved.
export const reqStates = {
  DRAFT: "Draft",
  BLOCKED: "Blocked by budget",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  CANCELLED: "Cancelled",
  CLOSED: "Closed",
  ISSUED: "Issued",
};

// Issues and returns (ERP-053).
export const issueFlag = "ff.inv.p1604",
  returnsPath = "/inv/returns",
  issueCreate = "inv.issue.create",
  returnCreate = "inv.return.create",
  issueType = "INV_ISSUE",
  returnType = "INV_RETURN",
  issueEntity = "inv_issue_slips",
  returnEntity = "inv_returns",
  // A free issue from this amount waits for the Project Manager.
  freeIssuePaise = 10000000,
  // The receiver has this long to confirm, and a code is good for as long.
  acknowledgeHours = 24,
  // Fuel of own machines in the chart of cost codes.
  fuelCostCode = "PLT-FUEL",
  damagedBin = "DAMAGED";
export const issueKinds = {
  WBS: "To work",
  PLANT: "To batching plant",
  MACHINE: "Diesel to machine",
  SUBCON: "Free issue to subcontractor",
};
// A slip that another module made, under its own word.
export const issuePurposes = { PPE: "PPE to workers" };
/** @param {string} kind @param {string|null} [purpose] */
export const issueKindWord = (kind, purpose) => issuePurposes[purpose ?? ""] ?? issueKinds[kind];
export const issueStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Approved, to hand over",
  POSTED: "Issued",
};
export const issuePhotos = {
  HANDOVER: "Handover",
  RECEIVER: "Receiver",
  SIGNED_SLIP: "Signed slip",
};
export const returnConditions = {
  GOOD: "Good",
  DAMAGED: "Damaged",
  SCRAP: "Scrap",
};
export const returnStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for the Storekeeper",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  POSTED: "Back in the store",
};
export const returnPhotos = {
  RETURNED: "What came back",
  SIGNED_SLIP: "Signed note",
};
export const returnChips = [
  returnStates.SUBMITTED,
  returnStates.RETURNED,
  returnStates.POSTED,
];

// Transfers and gate passes (ERP-054).
export const transferFlag = "ff.inv.p1605",
  transferCreate = "inv.transfer.create",
  gatepassCreate = "inv.gatepass.create",
  bySitePath = "/inv/stock/by-site",
  gatepassesPath = "/inv/transfers?tab=passes",
  transferType = "INV_TRANSFER",
  gatepassType = "INV_GATEPASS",
  adjustType = "INV_ADJUST",
  transferEntity = "inv_transfers",
  // The receiving side keeps its photos in its own project.
  arrivalEntity = "inv_transfer_arrivals",
  // Settings of a project, with the values used until someone sets them.
  costsBorneBy = "inv.transfer.costs_borne_by",
  ewayFrom = "inv.transfer.eway_from_paise",
  ewayFromPaise = 5000000,
  // Transfer costs may come this many days after the receipt.
  costDays = 30,
  // Stock beyond the use of this many days is spare.
  spareDays = 14,
  // A pass for material that comes back needs an approval from this value.
  gatepassPaise = 5000000;
export const transferStates = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "To dispatch",
  DISPATCHED: "In transit",
  RECEIVED: "Received",
};
export const transferChips = [
  "Requested",
  "Waiting approval",
  "To dispatch",
  "In transit",
  "Received",
  "Damaged or short to settle",
];
export const transferTabs = {
  in: "Incoming",
  out: "Outgoing",
  passes: "Gate passes",
};
export const transferCosts = {
  FREIGHT: "Freight",
  LOADING: "Loading",
  UNLOADING: "Unloading",
  LIFTING: "Crane or hydra",
  TOLL: "Toll",
};
export const costSources = {
  SERVICE: "Service order",
  HIRE: "Hire order",
  VOUCHER: "Site expense voucher",
};
export const settledWords = {
  CLAIM: "Claimed from the transporter",
  WRITE_OFF: "Written off",
};
export const gatepassStates = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  OUT: "Out",
  CLOSED: "Back",
};

// Stock, the item card and reorder (ERP-055).
export const stockFlag = "ff.inv.p1606",
  stockPath = "/inv/stock",
  itemsPath = "/inv/items",
  reorderEdit = "inv.reorder.edit",
  reorderType = "INV_REORDER",
  // A store and item without a movement for this long gets a word.
  quietDays = 60,
  labelEntity = "inv_items";
export const reorderStates = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "In force",
  REPLACED: "Replaced",
};
// The word of an item in a store, the most urgent first.
export const stockWords = {
  EXPIRED: "Past shelf life",
  RESERVED: "All reserved",
  RUNS_OUT: "Runs out before the next receipt",
  LOW: "Below minimum",
  USE_FIRST: "Use first",
  QUIET: "No movement 60 days",
  OK: "OK",
};
// An item in one store, as its card, its row and its printed label name it.
export const placeKey = (storeId, itemId) => storeId + "~" + itemId;
export const placeParts = (key) => {
  const at = String(key ?? "").indexOf("~");
  return at < 1 ? null : [key.slice(0, at), key.slice(at + 1)];
};
// What a scanned label says, or null for any other code.
export const readLabel = (code) =>
  code.startsWith(labelEntity + ":")
    ? placeParts(code.slice(labelEntity.length + 1))
    : null;

// Counts, adjustments and scrap (ERP-056).
export const countFlag = "ff.inv.p1607",
  countCreate = "inv.count.create",
  adjustmentsPath = "/inv/adjustments",
  // The photos of a count belong to the line that was measured.
  countEntity = "inv_count_lines",
  scrapEntity = "inv_scraps",
  scrapBin = "SCRAP",
  // Settings of a project, with the values used until someone sets them. A
  // category may have its own: the code of the setting, a dot and its code.
  countAllowance = "inv.count.allowance_pct",
  countAllowances = { "": 0.5, AGG: 2 },
  scrapLimit = "inv.scrap.limit_pct",
  scrapLimitPercent = 3;
export const countStates = {
  COUNTING: "Counting",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  POSTED: "Posted",
};
export const countChips = [
  "Counting",
  "Waiting approval",
  "Posted",
  "Sent back",
];
export const adjustStates = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Posted",
};
export const adjustKinds = {
  COUNT: "Stock count",
  TRANSIT: "Lost in transit",
  DAMAGED: "Damaged in transit",
  WRITE_OFF: "Write-off",
};
export const countReasons = {
  MEASUREMENT: "Measurement",
  WASTAGE: "Wastage",
  DAMAGE: "Damage",
  THEFT: "Theft suspected",
  ENTRY: "Entry mistake",
  OTHER: "Other",
};
export const countPhotos = { COUNT: "Photo of the count" };
export const scrapPhotos = { SCRAP: "Photo of the scrap" };
// What a write-off takes from.
export const writeOffSources = {
  DAMAGED: "Damaged bin",
  EXPIRED: "Past shelf life",
  UNUSED: "Not needed any more",
};

// Stock ageing and value reductions (ERP-057).
export const ageingFlag = "ff.inv.p1608",
  ageingSettings = "inv.ageing.settings",
  reductionsPath = "/inv/value-reductions",
  reductionType = "INV_VALUE_REDUCTION",
  // The kind of finance change that holds the bands and rates.
  ageingKind = "STOCK_AGEING",
  allCategories = "ALL";
// Offered as examples on the owner's call. The owner and Finance confirm them.
// Rates and floor in percent of the original cost.
export const ageingDefaults = {
  slowDays: 90,
  nonMovingDays: 365,
  slowRate: 1,
  nonMovingRate: 2,
  floor: 10,
};
export const bands = {
  MOVING: "Moving",
  SLOW: "Slow-moving",
  NON_MOVING: "Non-moving",
  SHELF: "By shelf life",
};
export const ageBuckets = [
  ["0 to 90 days", 0],
  ["91 to 180 days", 91],
  ["181 to 365 days", 181],
  ["Over 365 days", 366],
];
export const reductionStates = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Posted",
};
// ---------- approvals of every Stores paper ----------
export const approvalFlag = "ff.inv.p1609",
  approvalsPath = "/inv/approvals",
  rulesPath = "/inv/approval-rules",
  myDayPath = "/inv/my-day",
  countType = "INV_COUNT",
  scrapType = "INV_SCRAP",
  reconType = "INV_RECON",
  reconsPath = "/inv/reconciliations",
  // Hours until a waiting step is late, and until the next person up is told.
  lateHours = 24,
  aboveHours = 48;
export const stepKinds = {
  CHECK: "Check",
  APPROVE: "Approve",
  FINANCE: "Finance",
};
export const stepKind = ({ role, label }) =>
  /^(ACCMGR|CFO)$/.test(role)
    ? "FINANCE"
    : /check|release/i.test(label)
      ? "CHECK"
      : "APPROVE";
// Every kind of paper: its number, who makes it, its record, and what waits
// until the last step has said yes.
export const papers = {
  [openingType]: {
    prefix: "OPS",
    title: "Stock before the ERP",
    maker: "Storekeeper",
    entity: "inv_opening_stock",
    path: openingPath,
    stops: "Nothing enters stock",
  },
  [reqType]: {
    prefix: "SRQ",
    title: "Requisition",
    maker: "Site Engineer",
    entity: "inv_requisitions",
    path: requisitionsPath,
    stops: "Not allocated and not issued",
  },
  [grnType]: {
    prefix: "GRN",
    title: "Goods receipt",
    maker: "Storekeeper",
    entity: "inv_grns",
    path: receiptsPath,
    stops: "Not posted to stock",
  },
  [exceptionType]: {
    prefix: "GRN",
    title: "Receipt outside its order",
    maker: "Storekeeper",
    entity: "inv_grns",
    path: receiptsPath,
    stops: "Not posted to stock",
  },
  [closeType]: {
    prefix: "GRN",
    title: "Receipt closed without a PO",
    maker: "Procurement In-charge",
    entity: "inv_grn_closes",
    path: receiptsPath,
    stops: "The supplier's bill is not paid",
  },
  [issueType]: {
    prefix: "ISS",
    title: "Issue",
    maker: "Storekeeper",
    entity: "inv_issue_slips",
    path: issuesPath,
    stops: "Not handed over",
  },
  [returnType]: {
    prefix: "MRT",
    title: "Return",
    maker: "Site Engineer",
    entity: "inv_returns",
    path: returnsPath,
    stops: "Not back in stock",
  },
  [transferType]: {
    prefix: "STO",
    title: "Transfer",
    maker: "Storekeeper or Site Engineer",
    entity: "inv_transfers",
    path: transfersPath,
    stops: "Not dispatched",
  },
  [gatepassType]: {
    prefix: "GP",
    title: "Gate pass",
    maker: "Storekeeper",
    entity: "inv_gate_passes",
    path: gatepassesPath,
    stops: "Not allowed out",
  },
  [countType]: {
    prefix: "CNT",
    title: "Stock count",
    maker: "Storekeeper",
    entity: "inv_counts",
    path: countsPath,
    stops: "Stock does not change",
  },
  [adjustType]: {
    prefix: "ADJ",
    title: "Adjustment or write-off",
    maker: "Storekeeper",
    entity: "inv_adjustments",
    path: adjustmentsPath,
    stops: "Stock and cost do not change",
  },
  [reductionType]: {
    prefix: "VRD",
    title: "Value reduction",
    maker: "Month-end run",
    entity: "inv_value_reductions",
    path: reductionsPath,
    stops: "No value changes",
  },
  [reconType]: {
    prefix: "MRC",
    title: "Material reconciliation",
    maker: "Storekeeper or Site Engineer",
    entity: "inv_reconciliations",
    path: reconsPath,
    stops: "Prints say DRAFT",
  },
  [reorderType]: {
    prefix: "",
    title: "Reorder level",
    maker: "Storekeeper",
    entity: "inv_reorder_levels",
    path: reorderPath,
    stops: "The old level stays in force",
  },
  [scrapType]: {
    prefix: "",
    title: "Scrap record",
    maker: "Storekeeper",
    entity: "inv_scraps",
    path: countsPath,
    stops: "Nothing waits",
  },
};
// The amount from which a step is asked, in paise. A project may set its own in
// its parameters. Provisional until Step 24.
export const approvalLimits = {
  [openingType]: { PD: ["inv.limits.opening_pd", 1000000000] },
  [reqType]: { PM: ["inv.limits.requisition_pm", reqFreePaise] },
  [exceptionType]: { FIN: ["inv.limits.cash_finance", cashFinancePaise] },
  [issueType]: { PM: ["inv.limits.free_issue_pm", freeIssuePaise] },
  [returnType]: { PM: ["inv.limits.damaged_return_pm", 2500000] },
  [transferType]: { PD: ["inv.limits.transfer_pd", 50000000] },
  [gatepassType]: { PM: ["inv.limits.gate_pass_pm", gatepassPaise] },
  [adjustType]: {
    PD: ["inv.limits.adjustment_pd", 10000000],
    DIR: ["inv.limits.adjustment_dir", 100000000],
  },
  [reductionType]: { CFO: ["inv.limits.value_reduction_cfo", 10000000] },
  [reconType]: { PD: ["inv.limits.reconciliation_pd", 10000000] },
};

// Stores reports and material reconciliations (ERP-059). The list of the reports
// is in storesReports.js.
export const reportFlag = "ff.inv.p1610",
  reconView = "inv.recon.view",
  reconCreate = "inv.recon.create",
  // The photo of what is in the store belongs to the line it was entered on.
  reconEntity = "inv_reconciliation_lines",
  reconPhotos = { PHYSICAL_STOCK: "Photo of the stock" },
  // The part of a material that the work may lose, by category. The code of the
  // setting, a dot and the category. The owner confirms the values.
  wastageLimit = "inv.wastage_limit_pct",
  wastageLimits = { STL: 3, CEM: 2.5 };
export const reconStates = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  CHECKED: "Checked",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Approved",
};
export const reconWords = {
  WITHIN: "Within allowance",
  OVER: "Over allowance",
  NONE: "No standard to compare: add one in the budget or the mix design",
  PROGRESS: "Needs progress quantities",
  PRODUCTION: "Needs approved production of the plant",
  HOURS: "Needs approved machine hours",
  UNUSED: "Nothing was used",
};
