// GST by registration: the page, the rights and the words, once for the server
// and the browser. No tax rate, day or limit stands here: they are dated rules of
// the company (fin_gst_rules). Confirm them with the tax adviser.
export const gstPath = "/finance/gst",
  gstFlag = "ff.fin.p2332",
  gstView = "fin.gst.view",
  // Runs the reversals, prepares a challan, asks for a credit.
  gstEdit = "fin.gst.create",
  // Confirms the month and records a challan as paid. Never for an own challan.
  gstConfirm = "fin.gst.confirm";
export const creditType = "FIN_GST_ITC",
  monthType = "FIN_GST_MONTH",
  moveType = "FIN_GST_MOVE",
  challanType = "FIN_GST_CHALLAN",
  ruleKind = "GST_RULE";
// The events of the books, and those that tell a later step what counts.
export const movedEvent = "fin.gst.credit_moved",
  commonEvent = "fin.gst.common_credit",
  tdsEvent = "fin.gst.tds_accepted",
  statementEvent = "fin.gst.in_statement",
  overrideEvent = "fin.gst.credit_claimed",
  confirmedEvent = "fin.gst.month_confirmed",
  paidEvent = "fin.gst.challan_paid";
export const gstTabs = [
  ["", "By GSTIN"],
  ["itc", "ITC"],
  ["rcm", "Reverse charge"],
  ["ledgers", "Ledgers"],
  ["rules", "Rules"],
];
export const taxHeads = { cgst: "CGST", sgst: "SGST", igst: "IGST" };
export const heads = Object.keys(taxHeads);
// The accounts of the first chart that hold GST.
export const gstAccounts = {
  input: { cgst: "160005", sgst: "160006", igst: "160007" },
  output: { cgst: "240007", sgst: "240008", igst: "240009" },
  reverseInput: "160010",
  reversePayable: "240017",
  tdsCredit: "160009",
  reversed: "160013",
  cashLedger: "160014",
};
export const itcWordsOf = {
  ELIGIBLE: "Eligible",
  HELD: "Held",
  BLOCKED: "Blocked",
  REVERSED: "Reversed, not paid in time",
  RECLAIMED: "Re-claimed",
  COMMON: "Common credit given back",
};
export const itcTone = {
  ELIGIBLE: "good",
  HELD: "wait",
  BLOCKED: "bad",
  REVERSED: "bad",
  RECLAIMED: "good",
  COMMON: "wait",
};
export const whyWords = {
  STATEMENT: "In GSTR-2B",
  OVERRIDE: "Claimed by an approved exception",
  REVERSE: "Input of reverse charge",
  VOUCHER: "Entered by a voucher",
  OPEN: "No hold for GSTR-2B",
  NOT_IN_2B: "Not in GSTR-2B",
  ASKED: "Exception waits for approval",
};
/** The dated rules. `type` says how a value is read, `need` that the working
 * waits without it. */
export const gstRules = {
  DUE_DAY: {
    label: "Day of the next month by which GST is paid",
    type: "DAY",
    need: true,
  },
  SETOFF_ORDER: {
    label: "Order in which credit pays the output",
    type: "ORDER",
    need: true,
  },
  INTEREST_BP: {
    label: "Interest on late payment, % a year",
    type: "SHARE",
    need: true,
  },
  UNPAID_DAYS: {
    label: "Days to pay a supplier before its credit goes back",
    type: "DAYS",
  },
  RCM_HEADS: {
    label: "Expense heads under reverse charge",
    type: "HEADS",
  },
  COMMON_CREDIT: {
    label: "Common credit for exempt supplies (rules 42 and 43)",
    type: "SWITCH",
  },
};
/** The credit ledger pays the output in the steps of the rule, such as
 * "IGST>IGST, IGST>CGST+SGST, CGST>CGST". Null for a text that is no order. CGST
 * never pays SGST, nor SGST CGST.
 * @param {string} text @returns {{from:string,to:string[]}[]|null} */
export function readOrder(text) {
  const steps = String(text ?? "")
      .split(",")
      .map((x) => x.trim().toLowerCase().split(">"))
      .map(([from, to, more]) => ({
        from: from?.trim(),
        to: more === undefined ? (to ?? "").split("+").map((h) => h.trim()) : [],
      })),
    seen = new Set();
  for (const { from, to } of steps) {
    if (!heads.includes(from) || !to.length) return null;
    for (const h of to) {
      if (!heads.includes(h) || seen.has(from + h)) return null;
      if (from !== "igst" && h !== "igst" && from !== h) return null;
      seen.add(from + h);
    }
  }
  return steps;
}
export const challanStates = {
  PREPARED: "To pay",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};
export const challanTones = { PREPARED: "wait", PAID: "good", CANCELLED: undefined };
/** The month after, as 2026-12. */
export const monthAfter = (month, n = 1) =>
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1))
    .toISOString()
    .slice(0, 7);
