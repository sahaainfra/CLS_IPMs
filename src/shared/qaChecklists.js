// The lines of a checklist, of the check before a pour and of a test plan: which
// are switched on where. Every line has `on`, the word for the whole project, and
// `at`, the places where another word was approved: [{ itp, wbs, on }]. The last
// word that covers a place counts.
export const checklistsPath = "/qa/checklists";
export const templateView = "qa.template.view",
  // Asks for a change. Nothing changes before it is approved.
  templateEdit = "qa.template.edit",
  // The Quality Manager: locks a line, and takes the extra line of an inspection.
  templateApprove = "qa.template.approve";
export const changeType = "QA_CHECKLIST_CHANGE";
export const pourList = "POUR-CARD";
export const ownLines = "qa.opt.checklist_custom_lines";
export const listKinds = {
  CHECKLIST: "Steps of the ITPs",
  POUR: "Check before the pour",
  TEST: "Tests of materials",
};
export const lineKinds = {
  OK: "OK or Not OK",
  VALUE: "Value with a limit",
  YES_NO: "Yes or no",
};
export const lineSources = {
  STANDARD: "Standard",
  PROJECT: "Project",
  ADDED: "Added",
};
export const changeActions = {
  ON: "Switch on",
  OFF: "Switch off",
  ADD: "Add a line",
  LOCK: "Lock",
  UNLOCK: "Unlock",
};
const inside = (code, branch) =>
  !!code && (code === branch || code.startsWith(branch + "."));
// Whether a word that was given for `rule` counts at `place`.
/** @param {{itp?:string|null,wbs?:string|null}} rule @param {{itp?:string|null,wbs?:string|null}} place */
export const covers = (rule, place) =>
  (!rule.itp || rule.itp === place.itp) &&
  (!rule.wbs || inside(place.wbs, rule.wbs));
/** @param {any} line @param {{itp?:string|null,wbs?:string|null}} place */
export const lineOn = (line, place) =>
  (line.at ?? []).findLast((r) => covers(r, place))?.on ?? line.on !== false;
// The line with a new word for a place. What the new word covers goes away.
/** @param {any} line @param {{itp?:string|null,wbs?:string|null}} place @param {boolean} on */
export function switched(line, { itp = null, wbs = null }, on) {
  if (!itp && !wbs) return { ...line, on, at: [] };
  const rest = (line.at ?? []).filter((r) => !covers({ itp, wbs }, r));
  return { ...line, at: [...rest, { itp, wbs, on }] };
}
// The parts of the work under `place` where the line has another word than there.
/** @param {any} line @param {{itp?:string|null,wbs?:string|null}} place @returns {string[]} */
export const elsewhere = (line, { itp = null, wbs = null }) => [
  ...new Set(
    (line.at ?? [])
      .filter((r) => r.wbs && r.wbs !== wbs && (!wbs || inside(r.wbs, wbs)))
      .map((r) => r.wbs)
      .filter((code) => lineOn(line, { itp, wbs: code }) !== lineOn(line, { itp, wbs })),
  ),
];
