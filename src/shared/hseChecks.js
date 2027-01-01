// Safety checks: the pages, the kinds of a check line, how often an inspection is
// made and what it looks at, for the server and the pages.
export const observationsPath = "/hse/observations",
  inspectionsPath = "/hse/inspection-schedules",
  scaffoldsPath = "/hse/scaffolds",
  equipmentPath = "/hse/equipment",
  checklistsPath = "/hse/checklist-settings";
export const lineKinds = {
  YES_NO: "Yes or No",
  VALUE: "Value with a limit",
  PHOTO: "Photo",
};
export const lineSources = {
  STANDARD: "Standard",
  COMPANY: "Company standard",
  OWN: "Own line",
};
export const changeActions = { OFF: "Switch off", ON: "Switch on", ADD: "New line" };
export const lineAnswers = { NA: "Not applicable", NO: "No", YES: "Yes" };
export const howOften = { DAY: "Daily", WEEK: "Weekly", MONTH: "Monthly" };
export const checkSubjects = {
  SITE: "The site",
  SCAFFOLD: "Each scaffold",
  EXTINGUISHER: "Each fire extinguisher",
  EQUIPMENT: "Other safety equipment",
  MACHINE: "Each crane and lifting machine",
};
// Steel double scaffolding stands first: special condition 18 of the tender asks
// for it where it is part of the contract.
export const scaffoldKinds = {
  STEEL_DOUBLE: "Steel, double",
  STEEL_SINGLE: "Steel, single",
  STEEL_STAGING: "Steel staging",
  MOBILE: "Mobile tower",
  HANGING: "Hanging platform",
};
export const observationLists = {
  open: "Open",
  verify: "To verify",
  overdue: "Overdue",
  closed: "Closed",
  positive: "Positive",
};
/** @typedef {{kind?:string,least?:number|null,most?:number|null}} Limits */
/** A value in thousandths against the limits of its line.
 * @param {Limits} l @param {number} milli */
export const inLimits = (l, milli) =>
  (l.least === null || l.least === undefined || milli >= l.least) &&
  (l.most === null || l.most === undefined || milli <= l.most);
/** The day after which the next inspection is due.
 * @param {string} day @param {string} every @param {number} [days] */
export function nextDue(day, every, days) {
  const at = new Date(day + "T00:00:00Z");
  if (every === "MONTH") {
    const date = at.getUTCDate();
    at.setUTCDate(1);
    at.setUTCMonth(at.getUTCMonth() + 2, 0);
    at.setUTCDate(Math.min(date, at.getUTCDate()));
  } else at.setUTCDate(at.getUTCDate() + (days ?? (every === "WEEK" ? 7 : 1)));
  return at.toISOString().slice(0, 10);
}
