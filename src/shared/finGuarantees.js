// Guarantees, earnest money and margin money on both sides (ERP-171): the words and the
// small sums that the server and the page share. A guarantee stands once, in the module
// that knows its purpose; Accounts gives it a number and keeps the money beside it.
export const guaranteesPath = "/finance/guarantees",
  guaranteesFlag = "ff.fin.p2330",
  guaranteesView = "fin.guarantee.view",
  guaranteesCreate = "fin.guarantee.create",
  limitsEdit = "fin.guarantee.limit";
export const moneyType = "FIN_GUARANTEE_MONEY",
  // The protocol of Accounts has this chain for every letter to a bank (ERP-189).
  letterType = "FIN_BANK_LETTER";
export const directions = { GIVEN: "Given by us", RECEIVED: "Received" };
export const kinds = {
  PERFORMANCE: "Performance guarantee",
  ADVANCE: "Advance guarantee",
  SECURITY: "Security deposit guarantee",
  RETENTION: "Guarantee against retention",
  EMD: "Earnest money (EMD)",
  LC: "Letter of credit",
};
export const forms = {
  GUARANTEE: "Bank guarantee",
  LC: "Letter of credit",
  DEMAND_DRAFT: "Demand draft",
  FIXED_DEPOSIT: "Fixed deposit",
  ONLINE: "Online payment",
};
/** Money that left our account, and not a promise of the bank. @param {string} form */
export const isDeposit = (form) => !["GUARANTEE", "LC"].includes(form);
export const views = {
  GIVEN: "Given",
  RECEIVED: "Received",
  EMD: "EMD",
  EXPIRING: "Expiring 90 days",
  ACTION: "Action needed",
};
export const words = {
  VALID: "Valid",
  HELD: "With the client",
  PAYING: "Payment in approval",
  EXPIRING: "Expires in {n} days",
  EXTENSION: "Extension needed",
  SHORT: "Short",
  REDUCE: "May be reduced",
  NO_DATE: "Last day is missing",
  EXPIRED: "Expired",
  CLAIM: "Claim lodged",
  TO_RETURN: "To be returned",
  RETURNED: "Returned",
  FORFEITED: "Forfeited",
  TO_SECURITY: "Kept as security deposit",
};
export const tones = {
  VALID: "good",
  HELD: "info",
  PAYING: "info",
  EXPIRING: "warn",
  EXTENSION: "bad",
  SHORT: "bad",
  REDUCE: "info",
  NO_DATE: "warn",
  EXPIRED: "bad",
  CLAIM: "bad",
  TO_RETURN: "warn",
};
export const actionWords = ["CLAIM", "EXPIRED", "EXTENSION", "SHORT", "NO_DATE", "TO_RETURN"];
export const overWords = ["RETURNED", "FORFEITED", "TO_SECURITY"];
// The days before the end on which it is told (the owner's word of 19 Dec 2026).
export const alertDays = [90, 60, 30, 7];
/** The mark that a guarantee has passed: 90, 60, 30, 7, or 0 when it has ended.
 * @param {number|null} daysLeft */
export const markOf = (daysLeft) =>
  daysLeft === null || daysLeft > alertDays[0] ? null : daysLeft < 0 ? 0 : (alertDays.filter((n) => daysLeft <= n).at(-1) ?? null);
/** What the dates and the money say of a guarantee or a deposit.
 * @param {{form:string,end?:string|null,claimOpen?:boolean,paying?:boolean,over?:boolean,validTo:string|null,neededUntil?:string|null,amountPaise:number,coverPaise?:number|null,reduceToPaise?:number|null}} x
 * @param {number|null} daysLeft */
export function wordOf(x, daysLeft) {
  if (x.end) return x.end;
  if (x.paying) return "PAYING";
  if (x.claimOpen) return "CLAIM";
  if (x.over) return "TO_RETURN";
  if (isDeposit(x.form)) return "HELD";
  if (!x.validTo || daysLeft === null) return "NO_DATE";
  if (daysLeft < 0) return "EXPIRED";
  if (x.neededUntil && x.validTo < x.neededUntil) return "EXTENSION";
  if (x.coverPaise && x.amountPaise < x.coverPaise) return "SHORT";
  if (daysLeft <= alertDays[0]) return "EXPIRING";
  return x.reduceToPaise != null && x.reduceToPaise < x.amountPaise ? "REDUCE" : "VALID";
}
// ---------- the money beside a guarantee ----------
/** `event` is its posting event; `side` says whether money leaves or comes to our bank. */
export const moneyKinds = {
  MARGIN: { label: "Margin money blocked", event: "margin_blocked", side: "OUT" },
  MARGIN_BACK: { label: "Margin money back", event: "margin_released", side: "IN" },
  COMMISSION: { label: "Commission of the bank", event: "commission_paid", side: "OUT" },
  EMD_PAID: { label: "EMD paid", event: "emd_paid", side: "OUT" },
  EMD_BACK: { label: "EMD refunded", event: "emd_refunded", side: "IN" },
  EMD_FORFEITED: { label: "EMD forfeited", event: "emd_forfeited", side: null },
  EMD_TO_SECURITY: { label: "EMD kept as security deposit", event: "emd_to_security", side: null },
};
export const emdEnds = { EMD_BACK: "RETURNED", EMD_FORFEITED: "FORFEITED", EMD_TO_SECURITY: "TO_SECURITY" };
export const paperStates = {
  DRAFT: "Draft",
  IN_APPROVAL: "In approval",
  APPROVED: "Approved",
  SENT: "Sent, answer awaited",
  CLOSED: "Closed",
  WITHDRAWN: "Withdrawn",
};
export const letterOpen = ["DRAFT", "IN_APPROVAL", "APPROVED", "SENT"];
export const letterKinds = { EXTEND: "Extension", RETURN: "Return", HANDBACK: "Hand back" };
const dayAfter = (/** @type {string} */ day) => new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
const lastOf = (/** @type {string} */ day) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).toISOString().slice(0, 10);
const count = (/** @type {string} */ from, /** @type {string} */ to) => (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
/** What each month takes of a commission, by its days. The months add up to the paisa.
 * @param {number} paise @param {string} from @param {string} to */
export function commissionShares(paise, from, to) {
  const out = [],
    all = count(from, to);
  let days = 0,
    taken = 0;
  for (let first = from; first <= to; first = dayAfter(lastOf(first))) {
    const last = lastOf(first) < to ? lastOf(first) : to;
    days += count(first, last);
    const upTo = Number((BigInt(paise) * BigInt(days) * 2n + BigInt(all)) / (2n * BigInt(all)));
    out.push({ month: first.slice(0, 7), days: count(first, last), paise: upTo - taken });
    taken = upTo;
  }
  return out;
}
