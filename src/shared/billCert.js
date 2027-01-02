// Certification, receipts and the tracker of the client's side (ERP-138): the words that
// the server and the pages share.
import { certificationFlag, differenceReasons } from "./bill.js";
export const certFlag = certificationFlag;
export const certsPath = "/bill/certifications",
  certNewPath = "/bill/certification-new",
  receiptsPath = "/bill/receipts";
// A difference above either of these needs the note of the Billing Manager.
export const bigDifference = { paise: 10000000, bp: 200 };
// The last one is about what the client takes off, never about a line of the bill.
export const lineReasons = differenceReasons;
export const deductionReasons = {
  DEDUCTION: "Deduction not in the contract",
  ARITHMETIC: differenceReasons.ARITHMETIC,
  DEFERRED: differenceReasons.DEFERRED,
};
export const matchWords = {
  AS_EXPECTED: "As expected",
  NOT_EXPECTED: "Not expected",
  EXPECTED_NOT_DEDUCTED: "Expected, not deducted",
};
export const certificateStates = {
  RECORDED: "Recorded",
  SUBMITTED: "Waiting for acceptance",
  RETURNED: "Returned",
  WITHDRAWN: "Withdrawn",
  ACCEPTED: "Accepted",
  DISPUTED: "Disputed",
};
// What is left of a line that the client did not certify.
export const carriedStates = {
  WAITING: "Carried forward, waiting",
  CLEARED: "Carried forward, can be billed",
  BILLED: "Claimed again",
  CLOSED: "Closed",
};
export const disputeStates = {
  OPEN: "In dispute",
  WON: "Decided for us",
  PART: "Decided in part for us",
  LOST: "Decided against us",
};
export const adviceKinds = {
  TDS: "Income tax TDS",
  GST_TDS: "GST TDS",
  CESS: "Labour cess",
  OTHER: "Other deduction",
};
export const shortKinds = {
  TAX: "Tax that the advice did not name",
  PENALTY: "Penalty",
  RECOVERY: "Recovery",
  FUNDS: "Funds not released yet",
  CHECKING: "Still being checked by the client",
  OTHER: "Other reason",
};
export const receiptStates = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  RETURNED: "Returned",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Received",
};
// ---------- the steps of the client ----------
// On a bill and on the tracker: the word of a step and how many days.
export const dueWords = {
  DONE: "Done",
  ON_TIME: "On time",
  LATE: "{n} days late",
  NOT_DUE: "Not due yet",
  DUE_IN: "Due in {n} days",
  DUE_TODAY: "Due today",
  OVERDUE: "Overdue {n} days",
};
/** @param {{word:string,days:number}} d @param {(key:string)=>string} t */
export const dueText = (d, t) => t(dueWords[d.word]).replace("{n}", String(d.days));
const between = (day, due) => Math.round((Date.parse(day) - Date.parse(due)) / 86400000);
// The one rule for both: done against its day, or open against today.
/** @param {{dueOn?:string|null,doneOn?:string|null,done?:boolean}} step @param {string} today */
export function dueOf({ dueOn, doneOn, done = !!doneOn }, today) {
  if (done) {
    const late = dueOn && doneOn ? between(doneOn, dueOn) : null;
    return late === null ? { word: "DONE", days: 0 } : late > 0 ? { word: "LATE", days: late } : { word: "ON_TIME", days: 0 };
  }
  if (!dueOn) return { word: "NOT_DUE", days: 0 };
  const days = between(today, dueOn);
  return days > 0 ? { word: "OVERDUE", days } : days === 0 ? { word: "DUE_TODAY", days: 0 } : { word: "DUE_IN", days: -days };
}
export const trackerChips = {
  ALL: "All",
  WEEK: "Due this week",
  OVERDUE: "Overdue",
  CERTIFICATION: "Certifications",
  PAYMENT: "Payments",
  GUARANTEE: "Guarantees",
  REFUND: "Refunds",
};
export const trackerKinds = {
  CERTIFICATION: "Certification",
  PAYMENT: "Payment",
  SHORT: "Short payment",
  GUARANTEE: "Guarantee",
  REFUND: "Refund of withheld money",
  EXTRA: "Extra item",
  DEVIATION: "Deviation statement",
  DISPUTE: "Dispute",
};
// An alert goes out on the day something is due, and after these days again.
export const alertLevels = [30, 15, 7, 0];
export const alertLevel = (days) => alertLevels.find((n) => days >= n) ?? null;
// ---------- the reminder ----------
export const reminderLevels = [30, 15, 7];
export const reminderKinds = {
  CERTIFICATION: "Certification overdue",
  PAYMENT: "Payment overdue",
  SHORT: "Short payment",
};
export const reminderStates = {
  DRAFT: "Draft for the Project Manager",
  APPROVED: "Approved, to be sent by a person",
  SENT: "Sent",
  DROPPED: "Dropped",
};
export const sentWays = {
  BY_HAND: "By hand",
  POST: "By post",
  EMAIL: "By e-mail",
  PORTAL: "On the client's portal",
};
