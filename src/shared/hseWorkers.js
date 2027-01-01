// Workers and training of Safety (ERP-119): the rights, paths, words and rules that
// the server and the pages of the gate, the induction, the talks and our labour
// papers share.
export const gatePath = "/hse/gate",
  workersPath = "/hse/workers",
  inductionPath = "/hse/induction",
  talksPath = "/hse/toolbox",
  labourPath = "/hse/labour-documents";
export const gateScan = "hse.gate.scan",
  talkCreate = "hse.talk.create",
  labourView = "hse.labour_document.view",
  labourEdit = "hse.labour_document.edit";
export const gateResults = { ALLOWED: "Allowed", REFUSED: "Refused" };
// The days before the end of a paper when it is told: a month, and a week.
export const alertDays = [30, 7];
/** The alert that a paper stands in: OVER, 7, 30 or none.
 * @param {string|null|undefined} validTo @param {string} day */
export function alertOf(validTo, day) {
  if (!validTo) return null;
  const left = Math.round((Date.parse(validTo) - Date.parse(day)) / 86400000);
  return left < 0 ? "OVER" : left <= alertDays[1] ? "7" : left <= alertDays[0] ? "30" : null;
}
export const workerLists = {
  all: "All",
  expiring: "Expiring in 30 days",
  refused: "Refused today",
  new: "New today",
};
export const workerStates = {
  ACTIVE: "Working here",
  REMOVED: "On the removal list",
  LEFT: "Left the site",
};
// ---------- induction ----------
export const inductionBlocks = {
  emergency: "In an emergency",
  assembly: "Assembly point",
  permits: "Permits to work",
  penalties: "Safety rules and penalties",
};
export const bookingStates = { BOOKED: "To be inducted", PASSED: "Passed", FAILED: "Not passed" };
// ---------- toolbox talks ----------
export const topicSources = {
  PLAN: "From the plan",
  OBSERVATION: "From an observation of yesterday",
  INCIDENT: "From an incident of yesterday",
};
// ---------- our labour papers ----------
export const labourKinds = {
  LABOUR_LICENCE: "Labour licence",
  EPFO: "EPFO registration",
  ESIC: "ESIC registration",
  BOCW_REGISTRATION: "BOCW registration",
  INSURANCE: "Insurance",
};
export const labourCovers = {
  EMPLOYEES_COMPENSATION: "Employees' compensation",
  CONTRACTORS_ALL_RISK: "Contractor's all risk with third party",
};
// What the clause of the contract names: without these with the client no bill goes out.
export const labourAsked = ["LABOUR_LICENCE", "EPFO", "ESIC", "BOCW_REGISTRATION"];
export const labourHeld = "Labour documents not submitted to the client";
// The shares of a day in basis points: 126 of 128 is 98.44 %.
export const coverBp = (part, whole) => (whole ? Math.round((part * 10000) / whole) : null);
