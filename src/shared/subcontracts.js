// Subcontracts: names and words that the server and the pages share.
export const ctrFlag = "ff.ctr.p1701",
  homeFlag = "ff.ctr.p1702",
  subHomeView = "ctr.subhome.view",
  // The money of a subcontract paper. A Site Engineer reads quantities only.
  moneyView = "ctr.statement.view",
  budgetView = "bud.budget.view",
  subcontractorView = "ctr.subcontractor.view",
  workOrderView = "ctr.workorder.view",
  openingRight = "ctr.workorder.opening.import",
  optionsManage = "ctr.options.manage",
  taxManage = "ctr.tax.manage",
  settingsEdit = "ctr.subsettings.edit",
  subHomePath = "/ctr/sub",
  comparisonPath = "/ctr/sub/budget",
  openingPath = "/ctr/opening-work-orders",
  optionsPath = "/ctr/settings/options",
  openingMax = 500,
  adviser = "To be confirmed by the tax adviser";
// Each paper of the step and the chain that approves it.
export const subRegType = "CTR_SUB_REG",
  workComparisonType = "CTR_WORK_CS",
  releaseType = "CTR_WO_RELEASE",
  workOrderType = "CTR_WO",
  openingType = "CTR_WO_OPENING",
  measurementType = "CTR_JMS",
  subBillType = "CTR_SUB_BILL",
  advanceType = "CTR_ADVANCE",
  debitNoteType = "CTR_DEBIT_NOTE",
  materialType = "CTR_MAT_RECON",
  retentionType = "CTR_RET_RELEASE",
  noDuesType = "CTR_NO_DUES",
  closeType = "CTR_WO_CLOSE",
  certificateType = "CTR_SUB_CERT";
export const constitutions = {
  INDIVIDUAL: "Individual (proprietor)",
  HUF: "Hindu undivided family",
  FIRM: "Partnership firm",
  COMPANY: "Company",
  LLP: "LLP",
  OTHER: "Other",
};
export const gstStates = {
  REGISTERED: "Registered",
  COMPOSITION: "Composition",
  NOT_REGISTERED: "Not registered",
};
export const subcontractorStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Approved",
  ON_HOLD: "On hold",
  BLACKLISTED: "Blacklisted",
  EXPIRED: "Expired",
};
export const orderTypes = {
  ITEM_RATE: "Item rate",
  LABOUR_RATE: "Labour rate",
  LUMP_SUM: "Lump sum",
};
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
// The budget comparison: its ways to add up, and the words of a line. The last
// word is the most serious.
export const comparisonWays = [
    ["line", "By budget line"],
    ["workorder", "By work order"],
    ["subcontractor", "By subcontractor"],
    ["wbs", "By WBS"],
  ],
  budgetWords = {
    WITHIN: "Within budget",
    CLOSE: "Close to budget",
    OVER: "Over budget",
    MISSING: "Not in the approved budget",
  },
  notPaidWord = "Not posted yet (Step 23)";
export const subHomeChips = [
  "All",
  "Waiting with me",
  "To sign",
  "Disputed",
  "On hold",
  "Blocked",
  "Over budget",
];
// The columns of the file, in the order of the template. The figures of the
// whole work order may stand on its first row only.
export const openingColumns = [
  ["subcontractor", "Subcontractor code"],
  ["orderNo", "Work order number"],
  ["orderedOn", "Work order date"],
  ["type", "Type"],
  ["description", "Work"],
  ["wbs", "WBS code"],
  ["unit", "Unit"],
  ["quantity", "Quantity"],
  ["rate", "Rate in rupees"],
  ["certified", "Quantity certified to date"],
  ["lastBillNo", "Last RA bill number"],
  ["lastBillOn", "Last RA bill date"],
  ["retentionHeld", "Retention held"],
  ["advancePaid", "Advance paid"],
  ["advanceRecovered", "Advance recovered"],
  ["freeItem", "Free issue item"],
  ["issued", "Free issue given to date"],
  ["accounted", "Free issue accounted to date"],
  ["endsOn", "End date", false],
  ["retention", "Retention %", false],
  ["retentionDueOn", "Retention due date", false],
  ["securityHeld", "Security deposit held", false],
  ["recovery", "Advance recovery %", false],
  ["advancePaidOn", "Advance paid date", false],
  ["guaranteeTo", "Bank guarantee valid to", false],
  ["allowance", "Free issue allowance %", false],
  ["markup", "Excess recovery above issue rate %", false],
  ["budgetLine", "Budget line", false],
  ["status", "Status", false],
];
export const openingDates = [
  "orderedOn",
  "lastBillOn",
  "endsOn",
  "retentionDueOn",
  "advancePaidOn",
  "guaranteeTo",
];
// Every addition beyond the basic flow. The value of a project wins over the
// company's, the company's over the default.
export const subOptions = [
  ["ctr.opt.sub_rating", "Monthly rating of each subcontractor", true],
  [
    "ctr.opt.mb_detail",
    "Measurement book detail: part rates and the subcontractor's own claim",
    true,
  ],
  [
    "ctr.opt.pm_test_check",
    "Test-check of measurements by the Project Manager",
    true,
  ],
  [
    "ctr.opt.invoice_check",
    "The subcontractor's invoice compared with our bill",
    true,
  ],
  [
    "ctr.opt.client_compare",
    "Billed to the client against paid to the subcontractor, with margin",
    true,
  ],
  [
    "ctr.opt.extra_item_prior_approval",
    "An extra item is approved before its work starts",
    true,
  ],
  [
    "ctr.opt.price_variation",
    "Price variation lines on work orders with the clause",
    false,
  ],
  ["ctr.opt.safety_penalty", "Safety penalties taken from the bill", true],
  [
    "ctr.opt.labour_compliance",
    "Labour on site, PF and ESI proofs checked before payment",
    true,
  ],
  [
    "ctr.opt.wages_on_behalf",
    "Wages we pay to their workers, taken back as a debit note",
    true,
  ],
  [
    "ctr.opt.closure_no_dues",
    "Closing checklist, no-dues and completion certificate",
    true,
  ],
  [
    "ctr.opt.balance_confirmation",
    "Balance confirmation sent to the subcontractor each quarter",
    true,
  ],
  [
    "ctr.opt.retention_against_bg",
    "Retention released early against a bank guarantee",
    false,
  ],
  ["ctr.opt.hindrance_days", "Hindrance days beside the time gone", true],
].map(([key, label, standard]) => ({ key, label, standard }));
// The settings and their first values. Finance changes a value on the page; the
// tax adviser confirms it before the first bill. Per cent in basis points.
export const subSettings = [
  ["ctr.pv.back_to_back_cap","Limit variation to client escalation","SWITCH",1],
  [
    "ctr.sub.rating_weights",
    "Monthly subcontractor rating weights",
    "WEIGHTS",
    { progress: 40, quality: 25, safety: 20, compliance: 15 },
  ],
  ["ctr.tax.tds_section", "TDS section", "SECTION", "194C", true],
  // The law's higher rate is not assumed: Finance enters it.
  [
    "ctr.tax.tds_no_pan",
    "TDS rate when the PAN is not seen",
    "PERCENT",
    null,
    true,
  ],
  ["ctr.tax.gst_rate_bp", "GST on works contracts", "PERCENT", 1800, true],
  ["ctr.tax.gst_reverse_charge", "GST by reverse charge", "SWITCH", 0, true],
  [
    "ctr.tax.unregistered_rcm",
    "Reverse charge for a subcontractor without regular GST",
    "SWITCH",
    0,
    true,
  ],
  ["ctr.tax.gst_on_recoveries", "GST on recoveries", "SWITCH", 0, true],
  ["ctr.cess_pct", "Labour cess taken from a bill", "PERCENT", 100, true],
  ["ctr.budget_warn_pct", "Close to budget from", "PERCENT", 9500],
  ["ctr.retention_pct", "Retention", "PERCENT", 500],
  [
    "ctr.advance_recovery_pct",
    "Advance recovery from each bill",
    "PERCENT",
    1000,
  ],
  ["ctr.jms.part_rate_max_pct","Maximum part rate","PERCENT",8000],
  ["ctr.jms.warn_pct","Warn at order usage","PERCENT",9000],
  ["ctr.jms.min_photos","Minimum photos","COUNT",2],
  ["ctr.jms.daily_tolerance_pct","Daily comparison tolerance","PERCENT",200],
  ["ctr.jms.testcheck_tol_pct","Test-check tolerance","PERCENT",200],
  ["ctr.jms.progress_source","Progress source","SOURCE","PLAN"],
  ["ctr.jms.bar_weights","Bar weights in grams per metre","BARS",{"6":222,"8":395,"10":617,"12":888,"16":1580,"20":2470,"25":3850,"28":4830,"32":6310,"36":7990,"40":9870}],
  ["ctr.measure_tolerance_pct", "Measured above the work order", "PERCENT", 0],
  ["ctr.invoice_round_tol","Invoice rounding tolerance","RUPEES",1000],
  ["ctr.back_to_back","Back-to-back check","BACK", "WARN"],
  ["ctr.advance_full_by_pct","Recover advance in full by","PERCENT",8000],
  ["ctr.advance_interest_pct","Annual advance interest","PERCENT",0],
  ["ctr.sub.shortfall_pct","Labour shortfall told to the Project Manager above","PERCENT",2000],
  ["ctr.sub.due_days","Day of the next month when the proofs are due","DAYS",10],
  ["ctr.dn_ack_days","Days to answer a debit note","DAYS",3],
  ["ctr.bg_warn_days","Guarantee expiry warning","DAYS",90],
  ["ctr.bg_margin_days","Guarantee cover after defects","DAYS",30],
  // Off: a letter for each month.
  ["ctr.balconf.quarterly","Balance confirmation every quarter, not every month","SWITCH",1],
  ["ctr.payment_days", "Days to pay after certification", "DAYS", 30],
  ["ctr.msme_days", "Days to pay an MSME subcontractor", "DAYS", 45],
  [
    "ctr.sub.class_limits",
    "Maximum order by class in paise",
    "LIMITS",
    { B: 5000000000, C: 1000000000 },
  ],
  ["ctr.sub.renew_months", "Registration validity in months", "MONTHS", 12],
  [
    "ctr.sub.documents",
    "Required documents by constitution and trade",
    "DOCUMENTS",
    {
      "*": ["panCard", "cheque", "licence", "insurance"],
      FIRM: ["deed"],
      COMPANY: ["deed"],
      LLP: ["deed"],
    },
  ],
  [
    "ctr.jms.testcheck_pct",
    "Lines the Project Manager test-checks",
    "PERCENT",
    1000,
  ],
  [
    "ctr.jms.testcheck_from",
    "Lines from this amount are always test-checked",
    "RUPEES",
    20000000,
  ],
].map(([key, label, unit, standard, tax = false]) => ({
  key,
  label,
  unit,
  standard,
  tax,
}));
// The amount from which a step joins a chain: step, setting and first value.
// Provisional until Step 24.
export const approvalLimits = {
  CTR_WORK_CS: {
    PD: ["ctr.limits.order_pd", 250000000],
    DIR: ["ctr.limits.order_dir", 5000000000],
  },
  CTR_WO: {
    PD: ["ctr.limits.order_pd", 250000000],
    DIR: ["ctr.limits.order_dir", 5000000000],
  },
  CTR_SUB_BILL: { PD: ["ctr.limits.bill_pd", 250000000] },
  CTR_ADVANCE: { PD: ["ctr.limits.advance_pd", 100000000] },
  CTR_DEBIT_NOTE: { PD: ["ctr.limits.debit_pd", 10000000] },
  CTR_MAT_RECON: { PD: ["ctr.limits.recovery_pd", 10000000] },
  CTR_RET_RELEASE: { PD: ["ctr.limits.retention_pd", 50000000] },
};
const limitWords = {
  "ctr.limits.order_pd": "Project Director approves an order from",
  "ctr.limits.order_dir": "Director approves an order from",
  "ctr.limits.bill_pd": "Project Director approves a net bill from",
  "ctr.limits.advance_pd": "Project Director approves an advance from",
  "ctr.limits.debit_pd": "Project Director approves a debit note from",
  "ctr.limits.recovery_pd": "Project Director approves a recovery from",
  "ctr.limits.retention_pd": "Project Director approves a release from",
};
for (const [key, standard] of Object.entries(
  Object.fromEntries(
    Object.values(approvalLimits).flatMap((steps) => Object.values(steps)),
  ),
))
  subSettings.push({
    key,
    label: limitWords[key],
    unit: "RUPEES",
    standard,
    tax: false,
  });
// The lines of tax that a bill knows. A rate is never written here: it is read
// from its setting or from the TDS master.
export const standardTaxLines = [
  {
    code: "GST",
    name: "GST",
    kind: "ADD",
    base: "TAXABLE",
    split: true,
    setting: "ctr.tax.gst_rate_bp",
    note: "Only for a subcontractor who is registered for GST",
  },
  {
    code: "TDS",
    name: "TDS",
    kind: "DEDUCT",
    base: "TAXABLE",
    master: true,
    note: "Rate from the TDS master and the subcontractor's PAN",
  },
  {
    code: "CESS",
    name: "Labour welfare cess",
    kind: "DEDUCT",
    base: "GROSS",
    setting: "ctr.cess_pct",
  },
  {
    code: "TCS",
    name: "TCS",
    kind: "ADD",
    base: "GROSS_GST",
    off: true,
    note: "Only if the tax adviser says it applies",
  },
];
export const taxKinds = {
    ADD: "Added to the bill",
    DEDUCT: "Taken from the bill",
  },
  taxBases = {
    TAXABLE: "Taxable value",
    GROSS: "Gross",
    GROSS_GST: "Gross with GST",
  },
  // The narrowest level wins.
  taxLevels = {
    STANDARD: "Standard",
    COMPANY: "Company",
    PROJECT: "Project",
    SUBCONTRACTOR: "Subcontractor",
    WORK_ORDER: "Work order",
  };
