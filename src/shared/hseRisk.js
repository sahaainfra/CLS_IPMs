// The papers before the work (Step 21): the words of a risk, the way a JSA is read to the
// crew, and the list of the permits that the next days need.
export const plansPath = "/hse/plans",
  hiraPath = "/hse/hira",
  jsaPath = "/hse/jsa",
  needsPath = "/hse/permit-needs";
// Likelihood times severity, each 1 to 5. Above 15 the Project Manager decides too.
export const extremeAbove = 15;
/** @param {number} score */
export const riskWord = (score) =>
  score > extremeAbove ? "Extreme" : score >= 10 ? "High" : score >= 5 ? "Medium" : "Low";
/** @param {number} score */
export const riskTone = (score) => (score >= 10 ? "bad" : score >= 5 ? undefined : "good");
export const paperStates = {
  DRAFT: "Draft",
  SUBMITTED: "Being checked",
  APPROVED: "Approved",
  REPLACED: "Replaced",
};
/** A JSA is released, not approved. @param {string} state */
export const jsaWord = (state) => (state === "APPROVED" ? "Released" : paperStates[state]);
export const briefWays = { CARD: "Own card", SIGN: "Signature or thumb mark" };
// Where a permit that the work needs stands on its day.
export const needWords = {
  NONE: "Not yet requested",
  REFUSED: "Refused, ask again",
  REQUESTED: "Waiting to be issued",
  ISSUED: "Waiting for authorisation",
  SUSPENDED: "Suspended",
  SCHEDULED: "Approved, not started",
  ACTIVE: "Active",
};
// The rule of a contract that the ERP keeps by itself (ERP-124 enters the clauses).
export const methodSafetyRule = "METHOD_SAFETY";
export const safetyParts = {
  ppe: "PPE",
  emergency: "In an emergency",
  people: "Responsible persons",
};
