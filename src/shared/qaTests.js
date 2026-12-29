// Tests of materials and cubes (ERP-108): the stages of a test, the test plan of a
// material, and how a result is judged. The server and the pages share it.
export const testsPath = "/qa/test-tracker";
export const planEdit = "qa.test.plan.edit",
  lotApprove = "qa.lot.approve";
export const cubeTestType = "QA_CUBE_TEST",
  materialTestType = "QA_MATERIAL_TEST";
export const testTabs = {
  tracker: "Tracker",
  cubes: "Cubes",
  lots: "Material lots",
  laboratory: "Laboratory",
};
// The six stages, in their order. A test that is missed leaves this line.
export const testStages = {
  PLANNED: "Planned",
  SAMPLED: "Sampled",
  SENT: "Sent",
  TESTED: "Tested",
  CHECKED: "Checked",
  APPROVED: "Approved",
};
export const waitingStages = ["TESTED", "CHECKED"];
export const openStages = ["PLANNED", "SAMPLED", "SENT"];
export const testKinds = {
  cube: "Cubes",
  material: "Material",
  periodic: "Periodic",
};
// The groups of the tracker, in the order of the page.
export const testGroups = {
  OVERDUE: "Overdue",
  MISSED: "Missed",
  TODAY: "Today",
  WAITING: "Waiting for approval",
  WEEK: "This week",
  LATER: "Later",
  OPTIONAL: "Optional",
  DONE: "Approved",
};
export const lotStates = {
  HOLD: "On hold",
  NO_REPORT: "No test report",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
};
export const equipmentKinds = {
  COMPRESSION: "Compression machine",
  TENSILE: "Tensile machine",
  WEIGHING: "Weighing scale",
  SIEVE: "Sieve set",
  OVEN: "Oven",
  OTHER: "Other",
};
export const failureTypes = {
  SATISFACTORY: "Satisfactory",
  UNSATISFACTORY: "Unsatisfactory",
};
export const testAlerts = {
  DUE_TOMORROW: "Due tomorrow",
  DUE_TODAY: "Due today",
  NO_RESULT: "Result not entered",
  NO_REPORT: "Report not uploaded",
  FAILED: "Failed",
  OVERDUE: "Overdue",
  MISSED: "Missed",
};
// The Project Manager is told so many days after the Quality Manager.
export const managerAfter = 3;
// How often a test is asked for.
//   LOT     one for every lot, or one for each further quantity of a lot
//   RUN     one each time so much was received, or so many days have passed
//   SOURCE  when the supplier or the brand is another one than last time
export const frequencies = {
  LOT: "Every lot",
  RUN: "By quantity or days",
  SOURCE: "New supplier or brand",
};
export const testPlaces = { SITE: "Site laboratory", LAB: "Outside laboratory" };
const line = (key, title, standard, more = {}) => ({
  key,
  title,
  standard,
  frequency: "LOT",
  everyMilli: null,
  everyDays: null,
  place: "LAB",
  dueDays: more.place === "SITE" ? 1 : 7,
  values: [],
  locked: false,
  on: true,
  later: false,
  contract: false,
  ...more,
});
const value = (key, label, unit, least = null, most = null) => ({
  key,
  label,
  unit,
  least,
  most,
});
// The plans that a project starts from. Every figure here is an example: a plan
// makes no lot and no test until the Quality Manager has put it in force. Where
// no figure was given, the limit is empty and the page asks for it.
export const examplePlans = [
  {
    material: "TMT",
    title: "TMT bars",
    unit: "MT",
    certificate: "Mill test certificate",
    lines: [
      line("WEIGHT", "Weight per metre", "IS 1786", { place: "SITE", everyMilli: 40000, values: [value("WEIGHT", "Weight per metre", "kg/m")] }),
      line("TENSILE", "Tensile strength and elongation", "IS 1786, IS 1608", { everyMilli: 40000, locked: true, values: [value("PROOF", "0.2 % proof stress", "N/mm²"), value("TENSILE", "Tensile strength", "N/mm²"), value("ELONGATION", "Elongation", "%")] }),
      line("BEND", "Bend and rebend", "IS 1786, IS 1599", { everyMilli: 40000, locked: true }),
    ],
  },
  {
    material: "CEMENT",
    title: "Cement",
    unit: "MT",
    certificate: "Manufacturer's test certificate",
    lines: [
      line("SETTING", "Setting times", "IS 4031", { everyMilli: 50000, dueDays: 3, later: true, values: [value("INITIAL", "Initial setting time", "min"), value("FINAL", "Final setting time", "min")] }),
      line("DAY3", "3-day strength", "IS 4031", { everyMilli: 50000, dueDays: 3, locked: true, values: [value("STRENGTH", "Compressive strength", "MPa")] }),
      line("DAY7", "7-day strength", "IS 4031", { everyMilli: 50000, dueDays: 7, later: true, values: [value("STRENGTH", "Compressive strength", "MPa")] }),
      line("DAY28", "28-day strength", "IS 4031", { everyMilli: 50000, dueDays: 28, later: true, values: [value("STRENGTH", "Compressive strength", "MPa")] }),
      line("FINENESS", "Fineness and soundness", "IS 4031", { everyMilli: 50000, dueDays: 7, later: true }),
    ],
  },
  {
    material: "BRICK",
    title: "Bricks and blocks",
    unit: "NOS",
    certificate: null,
    lines: [
      line("STRENGTH", "Compressive strength", "IS 3495", { everyMilli: 50000000, locked: true, values: [value("STRENGTH", "Compressive strength", "N/mm²")] }),
      line("WATER", "Water absorption", "IS 3495", { everyMilli: 50000000, values: [value("WATER", "Water absorption", "%")] }),
      line("SIZE", "Dimensions and efflorescence", "IS 3495", { place: "SITE", everyMilli: 50000000 }),
    ],
  },
  {
    material: "SAND",
    title: "Sand",
    unit: "m³",
    certificate: null,
    lines: [
      line("SILT", "Silt content", "IS 2386", { place: "SITE", frequency: "RUN", everyMilli: 50000, everyDays: 7, locked: true, values: [value("SILT", "Silt content", "%", null, 8000)] }),
      line("GRADING", "Grading and bulking", "IS 383, IS 2386", { place: "SITE", frequency: "RUN", everyMilli: 50000, everyDays: 7 }),
    ],
  },
  {
    material: "AGGREGATE",
    title: "Coarse aggregate",
    unit: "m³",
    certificate: null,
    lines: [
      line("GRADING", "Grading", "IS 383, IS 2386", { place: "SITE", frequency: "RUN", everyMilli: 100000 }),
      line("SHAPE", "Flakiness and elongation", "IS 2386", { place: "SITE", frequency: "RUN", everyMilli: 100000 }),
      line("CRUSHING", "Crushing or impact value", "IS 2386", { frequency: "RUN", everyMilli: 100000 }),
    ],
  },
  {
    material: "WATER",
    title: "Water",
    unit: null,
    certificate: null,
    lines: [
      line("WATER", "pH, chlorides, sulphates and solids", "IS 456, IS 3025", { frequency: "RUN", everyDays: 90 }),
    ],
  },
  {
    material: "ADMIXTURE",
    title: "Admixtures",
    unit: "KG",
    certificate: "Manufacturer's test certificate",
    certificateAccepts: true,
    lines: [],
  },
];
// Concrete cubes. A set is judged at 28 days against fck less `dropMilli`, and
// four sets one after the other against fck plus `marginMilli`: the figures of
// IS 456 that the prompt names, until the Quality Manager enters those of the
// contract. windowDays: a set that was not tested so long after its day is missed.
export const cubeMaterial = "CUBES";
export const exampleCubes = {
  marginMilli: 4000,
  dropMilli: 4000,
  group: 4,
  windowDays: 7,
  // { "M40": [7, 28] } where a grade has other ages than the project.
  ages: {},
};
export const windowOf = 7;
/** How many tests a plan line asks for in one lot. @param {any} l @param {number} milli */
export const testsInLot = (l, milli) =>
  l.everyMilli ? Math.max(1, Math.ceil(milli / l.everyMilli)) : 1;
/** true, false, or null where the plan gives no limit. @param {any[]} limits @param {Record<string,number>} values */
export function judge(limits, values) {
  if (!limits.length || limits.some((x) => x.least === null && x.most === null))
    return null;
  return limits.every(
    (x) =>
      (x.least === null || values[x.key] >= x.least) &&
      (x.most === null || values[x.key] <= x.most),
  );
}
/** The 28-day sets of one grade against IS 456 Table 11. @param {number[]} means @param {number} fck @param {any} rule */
export function acceptance(means, fck, rule) {
  const groups = [];
  for (let i = 0; i + rule.group <= means.length; i += rule.group) {
    const part = means.slice(i, i + rule.group);
    groups.push(Math.round(part.reduce((a, v) => a + v, 0) / part.length));
  }
  const weak = means.filter((v) => v < fck - rule.dropMilli).length,
    low = groups.filter((v) => v < fck + rule.marginMilli).length;
  return {
    groups,
    weak,
    low,
    word: !means.length
      ? "No 28-day result"
      : weak || low
        ? "Fails"
        : "Passes",
  };
}
/** @param {number|null} milli */
export const figure = (milli, digits = 2) =>
  milli === null || milli === undefined
    ? "—"
    : (milli / 1000).toLocaleString("en-IN", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
