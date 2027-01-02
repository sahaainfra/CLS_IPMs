// Incidents and near misses: the pages, the lists and the words that the server and the
// pages share (ERP-123).
export const incidentsPath = "/hse/incidents",
  reportPath = "/hse/incident-report";
// Lifts the stop of a place after a lost-time injury.
export const incidentLift = "hse.incident.lift";
// The big buttons of the phone, and the kinds that each may turn out to be. The first one
// counts until the Safety Engineer classifies it.
export const reportTypes = {
  INJURY: { label: "Injury", kinds: ["FIRST_AID", "MEDICAL", "LTI", "FATALITY"] },
  NEAR_MISS: { label: "Near miss", kinds: ["NEAR_MISS"] },
  DAMAGE: { label: "Damage", kinds: ["DAMAGE"] },
  FIRE: { label: "Fire", kinds: ["DANGEROUS"] },
  ENVIRONMENT: { label: "Environment", kinds: ["ENVIRONMENT"] },
};
// How bad an injury is, as anybody can see it at the site.
export const harmWords = {
  FIRST_AID: "First aid at the site",
  MEDICAL: "Doctor or hospital",
  LTI: "Cannot work tomorrow",
  FATALITY: "A person died",
};
// Who is told of what, by role. The Safety Engineer and the Construction Manager always.
export const toldRoles = (kind) => [
  "HSEE",
  "CM",
  ...(["DANGEROUS", "MEDICAL", "LTI", "FATALITY"].includes(kind) ? ["HSEMGR", "PM"] : []),
  ...(["LTI", "FATALITY"].includes(kind) ? ["PD", "DIR"] : []),
];
export const injuryKinds = ["FIRST_AID", "MEDICAL", "LTI", "FATALITY"],
  recordableKinds = ["MEDICAL", "LTI", "FATALITY"],
  lostTimeKinds = ["LTI", "FATALITY"];
export const incidentLists = {
  month: "This month",
  investigating: "Investigating",
  overdue: "Actions overdue",
  near: "Near misses",
  lessons: "Lessons",
  all: "All",
};
export const actionKinds = { CORRECTIVE: "Corrective", PREVENTIVE: "Preventive" };
export const costParts = {
  FIRST_AID: "First aid",
  MEDICAL: "Medical treatment",
  DAMAGE: "Damage",
  COMPENSATION: "Compensation paid",
};
export const backchargeStates = {
  ASKED: "Waiting for the Project Manager",
  APPROVED: "Agreed, debit note made",
  REFUSED: "Not charged",
  RECOVERED: "Recovered from the subcontractor",
};
// Rates of the last 365 days: lost-time injuries for a million man-hours (IS 3786),
// recordable injuries for 200,000 man-hours.
export const rateHours = { ltifr: 1000000, severity: 1000000, trir: 200000 };
