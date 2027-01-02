// What the client asks for, the extra items that come of it, and the quantities past the
// limit of the contract (ERP-137): the words and paths that the server and the pages share.
export { deviationFlag } from "./bill.js";
export const instructionRecord = "bill.instruction.record",
  deviationsPath = "/bill/deviations",
  extrasPath = "/bill/extra-items",
  instructionsPath = "/bill/instructions",
  extraType = "BILL_EXTRA_ITEM",
  extraAnswerType = "BILL_EXTRA_ANSWER",
  deviationType = "BILL_DEVIATION",
  deviationAnswerType = "BILL_DEVIATION_ANSWER";
// Only what is written counts. There is no entry for a telephone call.
export const channels = {
  LETTER: "Letter",
  SITE_ORDER_BOOK: "Site order book",
  MINUTES: "Minutes of a meeting",
  MAIL: "E-mail",
  DRAWING: "Drawing revision",
};
export const inWriting = "Ask the client for it in writing; the site order book entry counts";
export const outcomes = {
  WITHIN_BOQ: "Within the BOQ",
  EXTRA: "Extra item",
  SUBSTITUTED: "Substituted item",
  DEVIATION: "Deviation",
  CHANGE_OF_SCOPE: "Change of scope",
  NO_COST: "No cost",
};
// The ones that become an item with a price.
export const itemKinds = ["EXTRA", "SUBSTITUTED", "CHANGE_OF_SCOPE"];
export const itemStates = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  TO_SEND: "To send to the client",
  RETURNED: "Returned",
  WITHDRAWN: "Withdrawn",
  WITH_CLIENT: "Pending with the client",
  ANSWER: "Answer of the client in approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CLOSED: "Answered",
};
export const itemTones = {
  APPROVED: "good",
  CLOSED: "good",
  REJECTED: "bad",
  RETURNED: "bad",
  WITH_CLIENT: "warn",
};
export const answers = { ACCEPTED: "Accepted in full", PART: "Accepted in part", REFUSED: "Not accepted" };
// An item next to its limit.
export const limitWords = {
  WITHIN: "Within the limit",
  NEAR: "Near the limit",
  BEYOND: "Beyond the limit",
  NO_LIMIT: "No limit in the contract",
};
export const limitTones = { WITHIN: "good", NEAR: "warn", BEYOND: "bad" };
// Shares of the limit, in hundredths of a percent, at which people are told.
export const alertLevels = [8000, 10000];
export const limitWord = (usedBp) =>
  usedBp == null ? "NO_LIMIT" : usedBp >= 10000 ? "BEYOND" : usedBp >= 8000 ? "NEAR" : "WITHIN";
// A line of a bill that follows a rule of its own.
export const rateRules = {
  BEYOND: "Beyond the limit",
  ON_ACCOUNT: "On account, not approved yet",
  BALANCE: "Balance to the approved rate",
};
export const notRecoverable = "Not recoverable from the client";
