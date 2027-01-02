// Guarantees, retention and deposits with the client (ERP-140): the words that the server
// and the page share. Nothing here leaves the ERP by itself: a request is a letter that a
// person prints, sends and then records as sent.
export const guaranteeManage = "bill.guarantee.manage",
  guaranteesPath = "/bill/guarantees",
  requestType = "BILL_GUARANTEE";
export const guaranteeTabs = { "": "Guarantees", releases: "Retention and releases", requests: "Requests" };
export const guaranteeKinds = {
  PERFORMANCE: "Performance guarantee",
  ADVANCE: "Mobilisation advance guarantee",
  RETENTION: "Guarantee for the release of retention",
  SECURITY: "Guarantee for the release of the security deposit",
};
// What the dates and the money say of a guarantee, in the order of their weight.
export const guaranteeWords = {
  CAN_RETURN: "Can be returned",
  ENDED: "Ended",
  EXTENSION_NEEDED: "Extension needed",
  EXPIRING: "Ends soon",
  CAN_REDUCE: "Can be reduced",
  NO_DATE: "Last day is missing",
  VALID: "Valid",
};
export const guaranteeTones = { ENDED: "bad", EXTENSION_NEEDED: "bad", EXPIRING: "warn", NO_DATE: "warn", CAN_REDUCE: "info", CAN_RETURN: "info", VALID: "good" };
// The days before the end on which it is told again.
export const alertDays = [60, 30, 7];
export const requestKinds = {
  RENEW: "Extend the guarantee",
  REDUCE: "Reduce the guarantee",
  RETURN: "Return the guarantee",
  RETENTION: "Release of retention",
  SECURITY: "Release of the security deposit",
};
export const releaseKinds = ["RETENTION", "SECURITY"];
export const isRelease = (kind) => releaseKinds.includes(kind);
export const requestStates = {
  DRAFT: "Draft",
  IN_APPROVAL: "In approval",
  APPROVED: "Approved, not sent",
  SENT: "Sent, answer awaited",
  RELEASED: "Released, money awaited",
  CLOSED: "Closed",
  WITHDRAWN: "Withdrawn",
};
export const requestOpen = ["DRAFT", "IN_APPROVAL", "APPROVED", "SENT"];
// When a part of the money comes back by the contract.
export const releaseParts = { COMPLETION: "On completion", DEFECTS: "After the defects period" };
// The same in a letter to the client.
export const partLabels = { COMPLETION: "work is complete", DEFECTS: "work is complete and its defects period is over" };
// The release rule is a sentence of the contract (Step 11). Only what can be read from it
// for certain counts; of any other sentence nothing is assumed.
/** @param {string|null|undefined} text */
export function releaseRule(text) {
  const words = String(text ?? ""),
    completion = /completion/i.test(words),
    defects = /\bDLP\b|defect/i.test(words),
    half = /\bhalf\b|\b50\s*%/i.test(words),
    inExchange = /against\b.*\bguarantee/i.test(words);
  const parts =
    completion && defects
      ? half
        ? [
            { part: "COMPLETION", bp: 5000 },
            { part: "DEFECTS", bp: 5000 },
          ]
        : null
      : completion
        ? [{ part: "COMPLETION", bp: 10000 }]
        : defects
          ? [{ part: "DEFECTS", bp: 10000 }]
          : null;
  return parts && { parts, inExchange };
}
