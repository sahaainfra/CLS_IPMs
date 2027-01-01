// Quality (Step 20): the rights, flags, words and rules that the server and the
// pages share. RFI means Request for Inspection. A question to the designer is a
// Technical query (TQ) and belongs to Drawings.
export const qaFlag = "ff.qa.p2001",
  homeFlag = "ff.qa.p2002",
  requestFlag = "ff.qa.p2003",
  inspectFlag = "ff.qa.p2004",
  pourFlag = "ff.qa.p2005",
  portalFlag = "ff.qa.p2006",
  ncrFlag = "ff.qa.p2007",
  testFlag = "ff.qa.p2008",
  contractFlag = "ff.qa.p2009",
  checklistFlag = "ff.qa.p2010",
  additionFlag = "ff.qa.p2011",
  approvalFlag = "ff.qa.p2012",
  reportFlag = "ff.qa.p2013",
  wholeFlag = "ff.qa.p2014";
export const homeView = "qa.home.view",
  portalView = "qa.portal.view",
  itpView = "qa.itp.view",
  itpCreate = "qa.itp.create",
  requestView = "qa.inspection_request.view",
  requestCreate = "qa.inspection_request.create",
  requestApprove = "qa.inspection_request.approve",
  // Looks at the work and fills the checklist: the Quality Engineer, and the Project
  // Manager at the steps where the ITP says so.
  inspectCreate = "qa.inspection.create",
  raiseFromDesk = "qa.rfi.raise_from_desk",
  cardView = "qa.pour_card.view",
  cardCreate = "qa.pour_card.create",
  cardCheck = "qa.pour_card.check",
  // Only the Project Manager: the pouring permission.
  cardRelease = "qa.pour_card.release",
  // Only the Quality Manager: a hold point is waived or opened again, with the reason.
  holdDecide = "qa.hold_point.decide",
  testView = "qa.test.view",
  // The cubes are cast at the site, the results are entered at the laboratory.
  sampleCreate = "qa.cube.create",
  testEnter = "qa.test.enter",
  // Asks a laboratory for a test.
  testCreate = "qa.test.create",
  ncrView = "qa.ncr.view",
  ncrCreate = "qa.ncr.create",
  ncrDecide = "qa.ncr.decide",
  ncrCostView = "qa.ncr.cost.view",
  costView = "qa.cost.view",
  reportView = "qa.report.view",
  settingsEdit = "qa.settings.edit",
  // The client's consultant in the partner portal, and nobody of ours.
  consultantWitness = "qa.consultant.witness";
// The types of the papers in the approval engine.
export const itpType = "QA_ITP",
  requestType = "QA_INSPECTION_REQUEST",
  cardType = "QA_POUR_CARD",
  closureType = "QA_NCR_CLOSURE",
  // The work stays as it is: a concession.
  concessionType = "QA_NCR_CONCESSION";
export const settingsPath = "/qa/settings",
  cardsPath = "/qa/pour-cards",
  holdsPath = "/qa/hold-points",
  ncrsPath = "/qa/ncrs";
export const reportChain = "quality";

export const pointTypes = {
  HOLD: "Hold point",
  WITNESS: "Witness",
  REVIEW: "Review",
  SURVEILLANCE: "Surveillance",
};
export const pointStates = {
  PLANNED: "Planned",
  REQUESTED: "Requested",
  DONE: "Done",
  WAIVED: "Waived",
};
// What is checked at a step of an ITP. Each ITP says which steps it has, in
// which order they come and what they ask. Nothing here is a rule of a project.
export const pointKinds = {
  SHUTTERING: "Shuttering",
  REINFORCEMENT: "Reinforcement",
  EMBEDMENTS: "Embedments",
  PRE_POUR: "Pour card",
  POUR: "Pouring and cubes",
  CURING: "Curing",
  STRIKING: "De-shuttering and finish",
  BORE_DEPTH: "Boring depth",
  BORE_CLEANING: "Bore cleaning",
  // ERP-109: pipes, conduits and sewers.
  SERVICES: "Laying of services",
  COVERING_TEST: "Test before covering",
  COVERING: "Covering of services",
};
// The three choices of an inspection form. A step of the ITP names its purpose.
export const purposes = {
  STEEL: "Steel / Reinforcement checking",
  SHUTTERING: "Shuttering / Formwork checking",
  CONCRETE: "Concrete checking",
};
// These steps are answered by the pour card itself and never by a request.
export const cardKinds = ["PRE_POUR", "POUR"];
// A test before covering is answered by its test, so it has no request either.
export const coveringTest = "COVERING_TEST",
  noRequestKinds = [...cardKinds, coveringTest];
// A hold point of these can never be waived.
export const neverWaived = ["REINFORCEMENT", "BORE_CLEANING"];
export const requestStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for inspection",
  INSPECTING: "Inspection going on",
  WITNESS: "Waiting for the client's witness",
  APPROVED: "Approved",
  APPROVED_WITH_COMMENTS: "Approved with comments",
  REJECTED: "Rejected",
  CLOSED: "Closed by its re-inspection",
};
// The lists of the register, and the date that a period counts by.
export const requestLists = {
  all: "All",
  waiting: "Waiting with QC",
  planned: "Planned",
  approved: "Approved",
  rejected: "Rejected",
  mine: "Mine",
};
export const dateBases = {
  ISSUED: "RFI date",
  INSPECTED: "Inspection date",
  FINALIZED: "Finalized date",
};
export const registerReport = "qa-rfi-register",
  qaReportKeys = { [registerReport]: reportView, "qa-element-file": reportView, "qa-audit": reportView };
export const openStates = ["DRAFT", "SUBMITTED", "INSPECTING", "WITNESS"];
export const clearedStates = ["APPROVED", "APPROVED_WITH_COMMENTS"];
export const requestResults = ["APPROVED", "APPROVED_WITH_COMMENTS", "REJECTED"];
export const consultantStates = {
  NOT_NEEDED: "Not needed",
  INVITED: "Invited",
  // The witness came and did not sign: the request is rejected with the remark.
  WITNESSED: "Not satisfied",
  SIGNED: "Signed",
  DECLINED: "Did not come",
};
export const rejectReasons = {
  COVER: "Cover",
  SPACING: "Spacing",
  LAP: "Lap",
  CLEANING: "Cleaning",
  ALIGNMENT: "Alignment",
  DIMENSIONS: "Dimensions",
  EMBEDMENTS: "Embedments",
  SEDIMENT: "Sediment",
  OTHER: "Other",
};
export const cardStates = {
  DRAFT: "Draft",
  SUBMITTED: "Being checked",
  RELEASED: "Pouring permitted",
  POURING: "Pouring",
  POURED: "Poured",
};
// What a pour card says of itself in the lists. Held comes before the others: a card
// with an open hold point is never ready, also after its permission.
export const cardWords = {
  HELD: "Held",
  TO_CHECK: "Ready for check",
  TO_RELEASE: "Ready to release",
  RELEASED: "Released",
  POURING: "Pouring",
  POURED: "Poured",
};
// A hold point at the page Hold points.
export const holdStates = {
  PLANNED: "Planned",
  REQUESTED: "Requested",
  DONE: "Done",
  WAIVED: "Waived",
};
// What the Quality Engineer ticks at the element before the pour.
export const pourChecks = {
  DRAWING: "Reinforcement as per drawing",
  COVER: "Cover blocks",
  TIGHT: "Shuttering tight",
  CLEAN: "Cleaning",
  EMBEDMENTS: "Embedments",
  PUMP: "Pump and vibrators ready",
  CURING: "Curing arranged",
  MOULDS: "Cube moulds ready",
  LIGHTING: "Lighting for a night pour",
};
export const ncrStates = {
  OPEN: "Open",
  RECTIFIED: "Rectified",
  CONCESSION_REVIEW: "Concession being checked",
  CONCESSION_APPROVED: "Concession approved",
  CLOSURE_REVIEW: "Closure being checked",
  CLOSED: "Closed",
};
export const ncrDone = ["CLOSED", "CONCESSION_APPROVED"];
export const severities = { MINOR: "Minor", MAJOR: "Major", CRITICAL: "Critical" };
// The older records write a severity in their own way: Major, MAJOR.
/** @param {string} v */
export const serious = (v) => ["MAJOR", "CRITICAL"].includes(v.toUpperCase());
export const ncrKinds = {
  WORKMANSHIP: "Workmanship",
  MATERIAL: "Material",
  DRAWING: "Drawing",
  DOCUMENTATION: "Documents",
  OTHER: "Other",
};
export const ncrOrigins = ["INSPECTION", "TEST", "AUDIT", "CLIENT", "OTHER"];
export const dispositions = {
  REWORK: "Rework",
  REPAIR: "Repair",
  USE_AS_IS: "Use as it is",
  REJECT: "Remove and redo",
};
export const costOwners = {
  OURS: "Our cost",
  SUBCONTRACTOR: "Subcontractor",
  SUPPLIER: "Supplier",
  PLANT: "Our batching plant",
};
// The lists of the NCR register.
export const ncrLists = {
  all: "All",
  open: "Open",
  rectified: "Rectified",
  review: "Closure review",
  closed: "Closed",
  mine: "Mine",
};
export const ncrOriginWords = {
  INSPECTION: "From an inspection",
  TEST: "From a test",
  AUDIT: "From an audit",
  CLIENT: "From the client",
  OTHER: "Seen at the site",
};
// What a repair costs, line by line. The rate of a line is always one that the company
// has approved already, and its source stands beside it.
export const costKinds = {
  LABOUR: "Labour",
  MATERIAL: "Material",
  MACHINE: "Machines",
  TEST: "Tests",
};
export const costSources = {
  WAGE_RATE: "Approved wage rate",
  STORE_AVERAGE: "Average rate of the store",
  LAST_ORDER: "Rate of the last order",
  HIRE: "Hire agreement",
  RATE_LIBRARY: "Rate library",
  LAB_ORDER: "Order of the laboratory",
};
export const actionKinds = { CORRECTIVE: "Corrective action", PREVENTIVE: "Preventive action" };
// The quality budget is a part of the budget (Step 12): one cost code, and a
// line for each of these heads.
export const qualityCode = "SOH-QC";
export const qualityHeads = {
  "QC-LAB": "Site laboratory and equipment",
  "QC-TPT": "Third-party testing",
  "QC-CON": "Consumables and calibration",
};

export const optionGroups = {
  REQUEST: "Requests for inspection",
  POUR: "Pours and cubes",
  NCR: "NCRs",
  CHECK: "Checklists and quality file",
  TEST: "Tests and laboratory",
};
// The options of the settings page. `standard` is the value before anyone
// changes it. `page` is the page that uses the option: until it is built the
// settings say so.
const requests = "/qa/inspection-requests",
  pours = "/qa/pour-cards",
  ncrs = "/qa/ncrs",
  tests = "/qa/test-tracker",
  checklists = "/qa/checklists",
  labs = "/qa/external-samples";
export const qaOptions = [
  {
    key: "qa.opt.rfi_from_desk",
    group: "REQUEST",
    label: "RFI from the work desk",
    help: "A work item and a WBS item can raise an RFI with everything filled in.",
    unit: "SWITCH",
    standard: true,
    page: requests,
  },
  {
    key: "qa.opt.rfi_notice_hours",
    group: "REQUEST",
    label: "Notice before an inspection",
    help: "An RFI is raised at least this many hours before the time asked for. An earlier one is urgent, needs a reason, and the Construction Manager sees it.",
    unit: "HOURS",
    standard: 4,
    page: requests,
  },
  {
    key: "qa.opt.rfi_min_photos",
    group: "REQUEST",
    label: "Photos of an RFI",
    help: "The photos needed when an RFI is raised, and when it is decided.",
    parts: [
      { key: "raise", label: "When raised", unit: "COUNT", most: 20 },
      { key: "decide", label: "When decided", unit: "COUNT", most: 20 },
    ],
    words: (v) => v.raise + " / " + v.decide,
    standard: { raise: 2, decide: 3 },
    page: requests,
  },
  {
    key: "qa.opt.geo_check_m",
    group: "REQUEST",
    label: "Distance from the site",
    help: "An inspection is decided only within this distance of the site. 0 switches the check off.",
    unit: "METRES",
    zero: "Off",
    standard: 300,
    page: requests,
  },
  {
    key: "qa.opt.rfi_due_minutes",
    group: "REQUEST",
    label: "Time to decide an RFI",
    help: "An RFI is decided within this time after the time asked for. After that it goes up to the Quality Manager.",
    unit: "MINUTES",
    standard: 120,
    page: requests,
  },
  {
    key: "qa.opt.consultant_witness",
    group: "REQUEST",
    label: "Client's consultant signs",
    help: "The client's consultant sees and signs the RFIs of hold points in the partner portal.",
    unit: "SWITCH",
    standard: false,
    page: "/portal/qa/rfis",
  },
  {
    key: "qa.opt.consultant_notice_hours",
    group: "REQUEST",
    label: "Time for the client's consultant to come",
    help: "The hours that the contract gives after the time asked for. Only then may the Project Manager record that nobody came. Enter it from the contract.",
    unit: "HOURS",
    standard: 0,
    page: requests,
  },
  {
    key: "qa.opt.inspection_lookahead",
    group: "REQUEST",
    label: "Inspections of the coming days",
    help: "The inspections that the look-ahead plan needs, against what one Quality Engineer can do in a day.",
    parts: [
      { key: "on", label: "In use", unit: "SWITCH" },
      { key: "perDay", label: "Inspections a day", unit: "COUNT", least: 1, most: 50 },
    ],
    words: (v, t) => (v.on ? v.perDay + " " + t("a day") : t("Off")),
    standard: { on: true, perDay: 6 },
    page: "/qa/lookahead",
  },
  {
    key: "qa.opt.measure_needs_rfi",
    group: "REQUEST",
    label: "Measure only after the RFI",
    help: "Measured work that has a hold point counts only after its RFI is approved.",
    unit: "SWITCH",
    standard: true,
    page: requests,
  },
  {
    key: "qa.opt.pour_card_exempt",
    group: "POUR",
    label: "Grades without a pour card",
    help: "Concrete of these grades needs no pour card, for example lean concrete and levelling.",
    unit: "NAMES",
    standard: ["PCC M10", "PCC M15"],
    page: pours,
  },
  {
    key: "qa.opt.cube_sampling",
    group: "POUR",
    label: "Cube samples of a pour",
    help: "Samples by the volume of the pour, as in IS 456:2000 clause 15.2.2. Each sample is 3 cubes for every test age that is on, and the spare cubes.",
    parts: [
      {
        key: "steps",
        label: "Samples by volume",
        unit: "ROWS",
        columns: [
          { key: "upTo", label: "Up to m³", unit: "COUNT", least: 1, most: 100000 },
          { key: "samples", label: "Samples", unit: "COUNT", least: 1, most: 1000 },
        ],
        rule: (v) =>
          v.length > 0 &&
          v.every((x, n) => !n || (x.upTo > v[n - 1].upTo && x.samples >= v[n - 1].samples)),
      },
      { key: "over", label: "One more for each further m³", unit: "COUNT", least: 1, most: 1000 },
      { key: "spare", label: "Spare cubes", unit: "COUNT", most: 9 },
    ],
    words: (v, t) =>
      sameSampling(v) ? "IS 456" : t("Own values"),
    standard: {
      steps: [
        { upTo: 5, samples: 1 },
        { upTo: 15, samples: 2 },
        { upTo: 30, samples: 3 },
        { upTo: 50, samples: 4 },
      ],
      over: 50,
      spare: 0,
    },
    page: pours,
  },
  {
    key: "qa.opt.load_check",
    group: "POUR",
    label: "A load at the site",
    help: "A load outside the slump that was asked for, or later than the time from the plant, goes back to the plant.",
    parts: [
      { key: "slump", label: "Slump, more or less, in mm", unit: "COUNT", most: 100 },
      { key: "minutes", label: "Longest time from the plant", unit: "MINUTES", least: 0, most: 600, zero: "No limit" },
    ],
    standard: { slump: 25, minutes: 0 },
    page: pours,
  },
  {
    key: "qa.cube_ages",
    group: "POUR",
    label: "Test ages of cubes",
    help: "Each age has its own due date, reminder and report.",
    unit: "PICKS",
    from: [7, 14, 21, 28, 56],
    least: 1,
    end: "days",
    standard: [7, 28],
    page: tests,
  },
  {
    key: "qa.opt.cube_qr",
    group: "POUR",
    label: "QR label of a cube set",
    help: "Each cube set gets a QR label when it is cast. The result is entered only by scanning it.",
    unit: "SWITCH",
    standard: true,
    page: tests,
  },
  {
    key: "qa.opt.pour_weather",
    group: "POUR",
    label: "Weather of the pour",
    help: "The pour card reads the forecast for the time of the pour, and warns of rain, heat and cold.",
    parts: [
      { key: "on", label: "In use", unit: "SWITCH" },
      { key: "rain", label: "Rain, chance", unit: "PERCENT" },
      { key: "hot", label: "Hot above", unit: "DEGREES" },
      { key: "cold", label: "Cold below", unit: "DEGREES" },
    ],
    words: (v, t) =>
      v.on ? `${v.rain} % · ${v.hot} °C · ${v.cold} °C` : t("Off"),
    standard: { on: true, rain: 60, hot: 35, cold: 5 },
    page: pours,
  },
  {
    key: "qa.opt.curing_log",
    group: "POUR",
    label: "Curing days",
    help: "The curing days of an element with a photo of each day. A missed day is marked.",
    parts: [
      { key: "on", label: "In use", unit: "SWITCH" },
      { key: "opc", label: "OPC cement", unit: "DAYS", least: 1 },
      { key: "ppc", label: "PPC or fly ash", unit: "DAYS", least: 1 },
    ],
    words: (v, t) => (v.on ? `${v.opc} / ${v.ppc} ${t("days")}` : t("Off")),
    standard: { on: true, opc: 7, ppc: 10 },
    page: "/qa/curing",
  },
  {
    key: "qa.opt.ncr_on_reject",
    group: "NCR",
    label: "NCR from a rejected RFI",
    help: "When the RFI of a hold point is rejected: the Quality Engineer chooses between an NCR and work corrected at once with a reason, or an NCR always, or never.",
    unit: "CHOICE",
    choices: { ASK: "Ask each time", ALWAYS: "Always an NCR", NEVER: "No NCR" },
    standard: "ASK",
    page: requests,
  },
  {
    key: "qa.opt.auto_ncr_on_test_fail",
    group: "NCR",
    label: "NCR from a failed test",
    help: "A failed cube test or material test drafts an NCR.",
    unit: "SWITCH",
    standard: true,
    page: tests,
  },
  {
    key: "qa.opt.ncr_on_lot_reject",
    group: "NCR",
    label: "NCR from a failed lot",
    help: "When a lot of material fails: ask whether it is an NCR or only a return, or an NCR always, or never.",
    unit: "CHOICE",
    choices: { ASK: "Ask each time", ALWAYS: "Always an NCR", NEVER: "No NCR" },
    standard: "ASK",
    page: tests,
  },
  {
    key: "qa.opt.ncr_pm_closure",
    group: "NCR",
    label: "Project Manager closes",
    help: "Major and Critical NCRs need the Project Manager after the Quality Manager.",
    unit: "SWITCH",
    standard: true,
    page: ncrs,
  },
  {
    key: "qa.opt.checklist_custom_lines",
    group: "CHECK",
    label: "Own check lines",
    help: "Check lines can be switched off for a project and an element, and own lines added. Each change is approved. Locked lines stay.",
    unit: "SWITCH",
    standard: true,
    page: checklists,
  },
  {
    key: "qa.opt.element_quality_file",
    group: "CHECK",
    label: "Quality file of an element",
    help: "One PDF for each element with its RFIs, drawings, pour card, tickets, cubes, curing and NCRs, and one set for each handover zone.",
    unit: "SWITCH",
    standard: true,
    page: "/qa/element-files",
  },
  {
    key: "qa.opt.monthly_audit",
    group: "CHECK",
    label: "Monthly quality audit",
    help: "A score for each site and subcontractor every month. It goes into the rating of the subcontractor.",
    unit: "SWITCH",
    standard: true,
    page: "/qa/audits",
  },
  {
    key: "qa.test_overdue_days",
    group: "TEST",
    label: "Test overdue after",
    help: "So many days after its due date a test is overdue and the Quality Manager is told, and the Project Manager 3 days later.",
    unit: "DAYS",
    standard: 1,
    page: tests,
  },
  {
    key: "qa.opt.third_party",
    group: "TEST",
    label: "Third-party tests",
    help: "The quality agency of the contract or the client's engineer sees the tests on the list, and samples go to outside laboratories as the contract says.",
    unit: "SWITCH",
    standard: false,
    page: labs,
  },
  {
    key: "qa.tp_share",
    group: "TEST",
    label: "Samples to outside laboratories",
    help: "The share of the sets or lots for each material and test, from the contract. The Quality Manager gives the figures.",
    unit: "ROWS",
    columns: [
      { key: "material", label: "Material", unit: "NAME" },
      { key: "test", label: "Test", unit: "NAME" },
      { key: "share", label: "Share, per cent", unit: "PERCENT" },
    ],
    rule: (v) =>
      new Set(v.map((x) => (x.material + "|" + x.test).toLowerCase())).size === v.length,
    words: (v, t) =>
      v.length
        ? v.map((x) => `${x.material}, ${x.test}: ${x.share} %`).join(" · ")
        : t("From the contract"),
    standard: [],
    page: labs,
  },
];
const sameSampling = (v) =>
  JSON.stringify(v) ===
  JSON.stringify(qaOptions.find((o) => o.key === "qa.opt.cube_sampling").standard);
// The rules that no option switches off. `page`: the page that applies the rule.
export const alwaysOn = [
  {
    key: "pour",
    words: "Pouring is permitted only after every RFI of the pour card is approved. The whole chain is decided online.",
    page: pours,
  },
  {
    key: "plant",
    words: "The batching plant gets no release for a pour that needs a pour card before that card is approved.",
    page: pours,
  },
  {
    key: "bill",
    words: "An open NCR holds the bill lines of that work of the subcontractor.",
  },
  {
    key: "drawing",
    words: "RFIs, inspections, pour cards and NCRs name only the latest drawing that the Project Manager released for construction.",
  },
  {
    key: "protocol",
    words: "Every decision goes through the approval steps, and nobody approves the own paper.",
  },
];
// The samples of a pour: the row of the table that holds the volume, and beyond
// the table one more for each further part.
/** @param {number} milli the volume in thousandths of a m³ @param {any} sampling */
export function cubeSets(milli, { steps, over }) {
  if (!(milli > 0)) return 0;
  const row = steps.find((x) => milli <= x.upTo * 1000),
    last = steps.at(-1);
  return row
    ? row.samples
    : last.samples + Math.ceil((milli - last.upTo * 1000) / (over * 1000));
}
/** fck in thousandths of a MPa. @param {string} grade */
export const gradeStrength = (grade) => {
  const n = /M\s?(\d{2,3})/.exec(grade ?? "");
  return n ? Number(n[1]) * 1000 : null;
};
