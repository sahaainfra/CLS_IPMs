// Budget against committed against actual, and the accruals of a month: the
// page, the rights, the words, and which papers of the books count, once for the
// server and the browser.
export const bcaPath = "/finance/budget-actual",
  bcaFlag = "ff.fin.p2341",
  bcaView = "fin.bca.view",
  // Runs the accruals of a month and prepares a cost that is spread.
  accrualRun = "fin.accrual.create",
  accrualConfirm = "fin.accrual.confirm",
  // Gives the reason why a line goes above its budget.
  releaseCreate = "fin.budget_release.create";
export const releaseType = "FIN_BUDGET_RELEASE",
  accrualType = "FIN_ACCRUAL",
  spreadType = "FIN_SPREAD",
  alertOption = "fin.opt.budget_alerts",
  levelOption = "fin.bud.alert_pct",
  alertReport = "fin-budget-alerts",
  bcaReport = "fin-budget-actual";
export const bcaReportKeys = { [bcaReport]: bcaView, [alertReport]: bcaView };
export const bcaTabs = [
  ["", "Budget and actual"],
  ["accruals", "Accruals"],
  ["alerts", "Budget alerts"],
];
export const bcaLevels = { head: "Cost head", costcode: "Cost code", wbs: "WBS" };
/** The groups of the page. Contingency and reserve stand in none of the three. */
export const bcaGroups = {
  DIRECT: "Direct cost",
  SITE_OVERHEAD: "Site overheads",
  HEAD_OFFICE: "Head office share",
  CONTINGENCY: "Contingency",
  RESERVE: "Reserve",
};
// The direct heads in the order of the page. The head of a budget line is its
// category in Step 12.
export const directHeads = {
  MATERIAL: "Materials",
  PLANT_CONCRETE: "Concrete from the plant",
  LABOUR: "Labour",
  EQUIPMENT: "Machinery",
  SUBCONTRACT: "Subcontract",
  OTHER: "Other",
};
export const noHead = "NONE";
/** The word of a row, by the level that Step 12 gives it. */
export const bcaWords = {
  OK: "Within",
  Watch: "Watch",
  Warn: "Warn",
  Over: "Over",
  NONE: "Not in the budget",
};
// What a cost of the books must come from to count beside the cost ledger of the
// budget. The rest is in that ledger already: a receipt, a bill of a
// subcontractor or a service, daily labour, an NCR, an incident. A paper that
// has sent its cost there is left out by its number as well. An issue of stock, a
// delivery of our own concrete and a stock loss are no new cost: the receipt of
// the material brought it.
export const bookedSources = {
  // The last two come with ERP-179: a cost that becomes an asset leaves the project
  // here, and the wear of an asset without a machine centre enters it.
  sources: ["FIN_VOUCHER", accrualType, spreadType, "FIN_ASSET", "FIN_ASSET_MONTH"],
  events: [
    "ap.expense.approved",
    "ap.invoice.matched",
    "ap.debit_note.approved",
    "bud.overhead.allocated",
    "fin.centre.transferred",
    "plant.internal_hire.month",
    "plant.hire.approved",
    "plant.service_bill.approved",
    "shut.hire_bill.passed",
    "shut.loss.valued",
    "pay.run.approved",
    "pay.post.employer_share",
    "pay.settlement.approved",
    "ctr.post.debit_note",
    "ctr.post.other_recovery",
    "ctr.post.material_recovered",
    "ctr.post.material_on_charge",
    "bill.post.client_bill_certified",
    "bill.post.escalation_certified",
    "hse.post.client_penalty",
    "hse.post.safety_bonus",
    "qa.post.testing_accrual",
  ],
};
// The accounts of machines. A line on one of them without a cost code is
// machinery; the code is the first four figures, as the centres read them.
export const machineAccounts = ["560002", "560003", "560006", "560011", "560012", "560013"];
export const shareAccount = "560021";
export const accrualKinds = {
  RECEIVED: "Goods received, bill not come",
  PO_AWAITED: "Received, PO awaited",
  WORK_DONE: "Work done, not billed",
  SERVICE: "Services used, not billed",
  EXPENSE: "Expenses due",
  SPREAD: "Share of a cost paid in advance",
};
export const accrualStates = {
  PROPOSED: "To confirm",
  CONFIRMED: "Confirmed",
  DROPPED: "Left out",
};
/** Why a line stands in the run. */
export const accrualBases = {
  ORDER_RATE: "Accepted quantity at the PO rate",
  PROVISIONAL: "Accepted quantity at the provisional rate",
  RATE_OPEN: "Rate to be given",
  MEASURED: "Approved measurement at the work order rate",
  LOG: "Machine log at the hire rate",
  BILL_WAITS: "Bill entered, not approved",
  TEST: "Test done",
  LAST_BILL: "Last month's bill",
  MONTH: "One month of the cost",
};
// The heads whose bill comes each month. Another head counts as monthly when the
// same party billed it in each of the two months before.
export const monthlyHeads = ["RENT", "ELECTRICITY", "TELEPHONE"];
export const spreadNatures = {
  INSURANCE: "Insurance",
  GUARANTEE: "Guarantee commission",
  RENT: "Rent in advance",
  OTHER: "Other cost in advance",
};
// The accounts that the run writes to. A cost code with an account of its own
// uses that one for the cost.
export const accrualAccounts = {
  due: "240013",
  prepaid: "160004",
  commission: "540002",
  service: "560002",
  test: "560014",
  expense: "560004",
  office: "560005",
};
export const releaseStates = {
  SUBMITTED: "Waiting",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
/** The first and the last day of a month. */
export const monthEnds = (month) => [
  month + "-01",
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0))
    .toISOString()
    .slice(0, 10),
];
/** The month that is `n` months from another one. */
export const monthFrom = (month, n) =>
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1))
    .toISOString()
    .slice(0, 7);
