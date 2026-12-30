// The client's measurement book (ERP-133): the right, the words and the pages that
// the server and the page share.
import { checkLevels } from "./billOptions.js";
export const clientCheckRecord = "bill.client_check.record",
  checkPath = "/bill/client-check",
  siteSource = "SITE_MEASUREMENT";
// Who of the client measured again. The contract states a share for the first three.
export const allLevels = {
  ...checkLevels,
  PMC_QS: "Quantity Surveyor of the PMC",
  AE_ENGINEER: "Engineer of the Authority's Engineer",
};
export const entryStates = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  APPROVED: "Approved",
  WITHDRAWN: "Withdrawn",
};
// The strip of an entry, in the order of the picture.
export const gateLabels = {
  RFI: "RFI",
  NCR: "NCR",
  PERMIT: "Permit",
  DRAWING: "Drawing",
  PROOF_MISSING: "Proof",
  EXTRA_NOT_APPROVED: "Extra item",
  LIMIT: "Limit",
};
export const gateWords = {
  ELIGIBLE: "Eligible",
  HELD: "Held",
  NOT_NEEDED: "Not needed",
  NOT_CHECKED: "Not checked",
};
export const shareWords = {
  ON_PLAN: "On plan",
  SHORT: "Short",
  NO_RULE: "Not in the contract",
};
// The whole line: held when one gate holds it. Where nobody can say whether the work was
// inspected, or lies under an NCR, the line does not call itself eligible.
export const lineWord = (gates) =>
  gates.some((x) => x.word === "HELD")
    ? "HELD"
    : gates.some((x) => ["RFI", "NCR"].includes(x.gate) && x.word === "NOT_CHECKED")
      ? "NOT_CHECKED"
      : "ELIGIBLE";
