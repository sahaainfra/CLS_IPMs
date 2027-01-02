// Supplier bills: the page, the rights and the words, once for the server and
// the browser. No tax rate or limit stands here.
export const payablesPath = "/finance/payables",
  payablesFlag = "ff.fin.p2323",
  apView = "fin.ap.view",
  apCreate = "fin.ap.create",
  // Holds a bill, takes the hold away and asks the person who knows.
  apHold = "fin.ap.hold",
  // Answers a question about a bill. Money is hidden without the view right.
  apAnswer = "fin.ap.answer";
export const billType = "FIN_AP_BILL",
  directType = "FIN_AP_DIRECT",
  noteType = "FIN_AP_DEBIT_NOTE",
  billEntity = "fin_ap_bills";
export const matchedEvent = "ap.invoice.matched",
  expenseEvent = "ap.expense.approved",
  noteEvent = "ap.debit_note.approved";
export const payableTabs = [
  ["", "Match desk"],
  ["bills", "Bills"],
  ["grni", "Received, not billed"],
];
export const apKinds = {
  GOODS: "Material",
  HIRE: "Machine hire",
  SERVICE: "Service",
  DIRECT: "Without an order",
};
export const apStates = {
  DRAFT: "Draft",
  MATCHED: "Matched",
  HELD: "Held",
  WAITING: "Waiting for approval",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  PROPOSED: "In proposal",
  PAID: "Paid",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export const billFilters = {
  "": "All",
  open: "Open",
  held: "Held",
  approved: "Approved",
};
/** The word of a match. `ask` is the role that knows the answer, `claim` says
 * that the difference can go back to the supplier with a debit note, `hold`
 * that the bill waits. */
export const matchWords = {
  MATCHED: { label: "Matched" },
  QUANTITY: {
    label: "Quantity more than received",
    ask: "SK",
    claim: true,
    hold: true,
  },
  RATE: { label: "Rate differs", ask: "PROCMGR", claim: true, hold: true },
  TAX_CODE: { label: "Tax code differs", ask: "PROCMGR", hold: true },
  HSN: { label: "HSN differs", ask: "PROCMGR", hold: true },
  NOT_ON_ORDER: {
    label: "Not on the order",
    ask: "PROCMGR",
    claim: true,
    hold: true,
  },
  NO_GRN: { label: "GRN missing", ask: "SK", hold: true },
  BILLED: { label: "Already billed", ask: "SK", claim: true, hold: true },
  PO_NOT_READY: { label: "PO not ready", ask: "PROCMGR", hold: true },
  HOURS: { label: "Hours differ", ask: "PROCIC", claim: true, hold: true },
  DAYS: { label: "Days differ", ask: "PROCIC", claim: true, hold: true },
  MONTHS: { label: "Months differ", ask: "PROCIC", claim: true, hold: true },
  VOLUME: { label: "Volume differs", ask: "PROCIC", claim: true, hold: true },
  NO_TRIPS: {
    label: "No trip record to check against",
    ask: "PROCIC",
    hold: true,
  },
  SERVICE_OPEN: { label: "Service not confirmed", ask: "PM", hold: true },
  NO_CHECK: { label: "No order to check" },
};
// What holds the whole bill, beside its lines.
export const billHolds = {
  FILE: "Photo or PDF missing",
  GSTIN_STOPPED: "The GSTIN of the supplier is not active",
  COMPOSITION: "A composition supplier cannot charge GST",
  NO_REGISTRATION: "No GST registration of ours for this project",
  TDS_RATE: "No TDS rate in force",
  HAND: "Held by hand",
};
export const itcWords = {
  ELIGIBLE: "Eligible",
  HELD: "ITC held: not in 2B",
  BLOCKED: "Blocked, section 17(5)",
  RCM: "Reverse charge",
  NONE: "No GST",
};
export const itcTones = {
  ELIGIBLE: "good",
  HELD: "wait",
  BLOCKED: "bad",
  RCM: "wait",
  NONE: undefined,
};
// The heads of a bill without an order. The nature of the TDS is a first
// choice; whether the credit is blocked is an option of Accounts.
export const expenseHeads = {
  RENT: { label: "Rent", tds: "194I-LAND" },
  ELECTRICITY: { label: "Electricity", tds: "" },
  TELEPHONE: { label: "Telephone and internet", tds: "" },
  PROFESSIONAL: { label: "Professional fees", tds: "194J-PROF" },
  TRAVEL: { label: "Travel", tds: "" },
  SITE: { label: "Site expenses", tds: "" },
  FOOD: { label: "Food and refreshments", tds: "" },
  // Goods and services whose GST has a rule of its own (ERP-173). Which of them are
  // under reverse charge is a dated rule of GST, and the credit an option.
  TRANSPORT: { label: "Goods transport", tds: "194C" },
  SECURITY: { label: "Security services", tds: "194C" },
  LEGAL: { label: "Legal services", tds: "194J-PROF" },
  VEHICLE_RENT: { label: "Rent of a vehicle", tds: "194I-PLANT" },
  VEHICLE: { label: "Motor vehicles for staff", tds: "" },
  OWN_WORKS: { label: "Works on our own buildings", tds: "194C" },
  PERSONAL: { label: "Personal use", tds: "" },
};
/** The heads whose credit is blocked until the option of Accounts says another. */
export const blockedFirst = ["FOOD", "VEHICLE", "OWN_WORKS", "PERSONAL"];
/** The nature that a bill starts with, before the partner master names one. */
export const kindSection = {
  GOODS: "194Q",
  HIRE: "194I-PLANT",
  SERVICE: "194C",
};
// Only the part above the yearly limit is taxed for the purchase of goods.
export const aboveLimitOnly = ["194Q"];
export const costPlaces = { PROJECT: "Project", HO: "Head office" };
export const headOptionKey = "fin.ap.itc_heads",
  grniOptionKey = "fin.ap.grni_alert_days",
  limitOptionKey = "fin.ap.cfo_limit",
  matchOptionKey = "fin.opt.three_way_match",
  holdOptionKey = "fin.opt.gst_2b_hold";
/** "Hours differ by 8": the word of a line with its figure.
 * @param {{key:string,by?:number|null}} w @param {(k:string,v?:any)=>string} say */
export const matchWord = (w, say) =>
  w.by != null && ["HOURS", "DAYS", "MONTHS", "VOLUME"].includes(w.key)
    ? say(matchWords[w.key].label + " by {n}", {
        n: (w.by / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 }),
      })
    : say(matchWords[w.key]?.label ?? w.key);
