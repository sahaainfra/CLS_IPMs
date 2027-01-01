// Deductions and recoveries of a client bill (ERP-135): the words that the server and the
// pages share. A line keeps its figures; its working is said here, in the language of the
// reader, so that the page, the bill and the answer of the server say the same.
export const deductionTabs = {
  "": "Advances",
  retention: "Retention and SD",
  withheld: "Withheld",
  client: "Client deductions",
};
// What the Project Manager decides about a deduction that the client names. The decisions
// about a subcontractor (pass on) come with ERP-141.
export const decisions = {
  ACCEPT: { stored: "OUR_COST", label: "Accept" },
  DISPUTE: { stored: "DISPUTE", label: "Dispute" },
  ASK_EXTENSION: { stored: "ASK_EXTENSION", label: "Ask for extension of time" },
};
export const decisionWords = {
  OUR_COST: "Accepted, our cost",
  DISPUTE: "Disputed",
  ASK_EXTENSION: "Extension of time asked",
  PASS_ON: "Passed on",
  PASS_ON_PART: "Passed on in part",
};
export const clientDeductionStates = {
  EXPECTED: "Expected",
  DEDUCTED: "Deducted",
  NOT_DEDUCTED: "Not deducted",
  DISPUTED: "Disputed",
  CLOSED: "Closed",
};
export const withheldStates = {
  WITHHELD: "Withheld",
  REFUND_ASKED: "Refund asked",
  REFUNDED: "Refunded",
  LOST: "Not refunded",
};
export const advanceStates = { SUBMITTED: "In approval", APPROVED: "Received", RETURNED: "Returned", WITHDRAWN: "Withdrawn" };
export const deductionSources = {
  TERMS: "Contract terms",
  STORES: "Materials at site",
  EARLIER_BILLS: "Earlier bills",
  ADVANCES: "Advances register",
  MILESTONE: "Milestone",
  WITHHELD: "Withheld register",
};
// Only the tax adviser says which of these apply, and at what rate.
export const taxKinds = ["GST", "TDS", "GST_TDS", "CESS"];
const percent = (bp) => (bp / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " %",
  figure = (milli) =>
    (milli / 1000).toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
export const rupees = (paise) => {
  const n = Math.abs(paise);
  return (
    (paise < 0 ? "−" : "") +
    "₹" +
    Math.trunc(n / 100).toLocaleString("en-IN") +
    "." +
    String(n % 100).padStart(2, "0")
  );
};
// t gives the sentence of a key; the names in braces are filled in after it.
const say = (t, key, values) =>
  t(key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? "");
const share = (l, t) =>
  l.bp && l.basePaise != null
    ? say(t, "{rate} of {amount}", { rate: percent(l.bp), amount: rupees(l.basePaise) })
    : l.bp
      ? percent(l.bp)
      : null;
const limit = (l, t) =>
  l.limitPaise == null
    ? null
    : say(t, l.stopped ? "stops at the limit {limit}, {held} was held before" : "limit {limit} not reached, {held} was held before", {
        limit: rupees(l.limitPaise),
        held: rupees(l.beforePaise),
      });
const outstanding = (l, t) =>
  l.outstandingPaise == null ? null : say(t, "outstanding {amount}", { amount: rupees(l.outstandingPaise) });
/** @type {Record<string,(l:any,t:(key:string)=>string)=>(string|null)[]>} */
const workings = {
  GST: (l, t) => [
    share(l, t),
    l.split &&
      (l.split.igstPaise != null
        ? say(t, "IGST {amount}", { amount: rupees(l.split.igstPaise) })
        : say(t, "CGST {first} and SGST {second}", { first: rupees(l.split.cgstPaise), second: rupees(l.split.sgstPaise) })),
  ],
  SECURED_PAID: (l, t) => [
    share(l, t),
    ...(l.materials ?? []).map((m) =>
      [m.name, say(t, "{quantity} at {rate}", { quantity: [figure(m.quantityMilli), m.unit].filter(Boolean).join(" "), rate: rupees(m.ratePaise) })]
        .filter(Boolean)
        .join(" "),
    ),
  ],
  SECURED_RECOVERED: (_, t) => [t("The secured advance of the earlier bills goes back in full")],
  RETENTION: (l, t) => [share(l, t), limit(l, t)],
  SECURITY: (l, t) => [share(l, t), limit(l, t)],
  ADVANCE: (l, t) => [
    l.bp
      ? share(l, t)
      : l.band &&
        say(t, "{advance} spread over {from} to {to} of the contract; {amount} of this bill counts", {
          advance: rupees(l.advancePaise),
          from: percent(l.band.fromBp),
          to: percent(l.band.toBp),
          amount: rupees(l.basePaise),
        }),
    outstanding(l, t),
  ],
  ADVANCE_INTEREST: (l, t) => [
    say(t, "{rate} a year on {amount} for {days} days", { rate: percent(l.bp), amount: rupees(l.basePaise), days: String(l.days) }),
  ],
  WITHHELD: (l, t) => [
    l.bp && say(t, "{rate} of the contract value", { rate: percent(l.bp) }),
    l.sourceNo,
    l.daysLate ? say(t, "{days} days late", { days: String(l.daysLate) }) : null,
  ],
  WITHHELD_REFUND: (l, t) => [l.sourceNo, l.reason && t(l.reason)],
};
/** The working of one line in words. @param {any} l @param {(key:string)=>string} t */
export const workingOf = (l, t = (key) => key) =>
  (workings[l.kind] ?? ((x, say_) => [share(x, say_)]))(l, t).filter(Boolean).join("; ");
