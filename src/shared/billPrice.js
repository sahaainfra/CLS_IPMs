// Price variation and material consumption (ERP-136): the paths, states and words that the
// server and the pages share.
export const pricePath = "/bill/price-variation",
  consumptionPath = "/bill/consumption";
export const priceCycles = { MONTHLY: "Every month", QUARTERLY: "Every quarter" };
export const priceValues = { CERTIFIED: "Certified bills", CLAIMED: "Bills sent to the client" };
// The components that a contract names; the same words as the subcontractors' clause.
export const statementWords = {
  WAITING: "Waiting",
  NOT_PAYABLE: "Nothing to claim",
  DRAFT: "Draft",
  IN_APPROVAL: "In approval",
  APPROVED: "Approved, not sent",
  SUBMITTED: "With the client",
  CERTIFIED: "Certified",
  PAID: "Received",
};
export const statementTones = { CERTIFIED: "good", PAID: "good", WAITING: "wait", NOT_PAYABLE: "wait" };
// What a statement still needs, in words. `of` is a month (2026-12), a bill or a name.
export const waitingWords = {
  INDEX: "Waiting for the index of {month}",
  UNCHECKED: "The index of {month} waits for its check",
  BILL: "{bill} is not certified yet",
  NOT_SENT: "{bill} is not with the client yet",
  PARTS: "{bill} has no lines for the parts of the formula",
  FORMULA: "The terms have no formula with its indices",
  BASE: "The contract has no base month",
  NO_WORK: "No work was billed in this period",
};
export const consumptionWords = {
  WITHIN: "Within the limit",
  ABOVE: "Above the limit",
  BELOW: "Below the limit",
  NOT_KNOWN: "Not known yet",
};
export const consumptionTones = { WITHIN: "good", ABOVE: "bad", BELOW: "bad" };
export const shortMonth = (month) =>
  new Date(month + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
