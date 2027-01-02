// Safety (Step 21): the rights, flags, words and rules that the server and the
// pages share. The menu says Safety; the module is called hse.
export const hseFlag = "ff.hse.p2101",
  homeFlag = "ff.hse.p2102",
  riskFlag = "ff.hse.p2103",
  permitFlag = "ff.hse.p2104",
  workerFlag = "ff.hse.p2105",
  ppeFlag = "ff.hse.p2106",
  checkFlag = "ff.hse.p2107",
  penaltyFlag = "ff.hse.p2108",
  incidentFlag = "ff.hse.p2109",
  portalFlag = "ff.hse.p2110",
  welfareFlag = "ff.hse.p2111",
  additionFlag = "ff.hse.p2112",
  approvalFlag = "ff.hse.p2113",
  reportFlag = "ff.hse.p2114",
  wholeFlag = "ff.hse.p2115";
export const homeView = "hse.home.view",
  portalView = "hse.portal.view",
  // Safety plans, HIRA and JSA.
  riskView = "hse.plan.view",
  riskCreate = "hse.plan.create",
  jsaCreate = "hse.jsa.create",
  permitView = "hse.permit.view",
  permitCreate = "hse.permit.create",
  requestFromDesk = "hse.permit.request_from_desk",
  permitIssue = "hse.permit.issue",
  permitAuthorise = "hse.permit.authorise",
  workerView = "hse.worker.view",
  workerEdit = "hse.worker.create",
  medicalView = "hse.medical.view",
  checkView = "hse.inspection.view",
  checkCreate = "hse.inspection.create",
  observationView = "hse.observation.view",
  observationCreate = "hse.observation.create",
  observationClose = "hse.observation.close",
  penaltyView = "hse.penalty.view",
  penaltyPropose = "hse.penalty.propose",
  penaltyApprove = "hse.penalty.approve",
  clientPenaltyRecord = "hse.client_penalty.record",
  incidentView = "hse.incident.view",
  incidentCreate = "hse.incident.create",
  incidentInvestigate = "hse.incident.investigate",
  contractView = "hse.contract.view",
  contractEdit = "hse.contract.edit",
  clientInspectionRecord = "hse.client_inspection.record",
  // The numbers of the client's penalties and inspections.
  clientPaperCreate = "hse.client_paper.create",
  // The client's safety person in the partner portal, and nobody of ours.
  clientInspectionReply = "hse.client_inspection.reply",
  // Permit types and the penalty schedule of the company.
  rulesEdit = "hse.rules.edit",
  checklistChange = "hse.checklist.change",
  costView = "hse.cost.view",
  reportView = "hse.report.view",
  settingsEdit = "hse.settings.edit";
// The types of the papers in the approval engine.
export const planType = "HSE_PLAN",
  hiraType = "HSE_HIRA",
  jsaType = "HSE_JSA",
  permitType = "HSE_PERMIT",
  extensionType = "HSE_PERMIT_EXTENSION",
  penaltyType = "HSE_PENALTY",
  clientPenaltyType = "HSE_CLIENT_PENALTY",
  incidentType = "HSE_INCIDENT_CLOSURE",
  checklistType = "HSE_CHECKLIST_CHANGE";
export const settingsPath = "/hse/settings";
export const reportChain = "safety";

// The codes of the permit types that the options may name. The Safety Manager
// keeps the types themselves with their checks, certificates and hours.
export const permitCodes = {
  WAH: "Work at height",
  HOT: "Hot work",
  EXC: "Deep excavation",
  CSE: "Confined space",
  ELE: "Electrical isolation",
  LFT: "Heavy lift by crane",
  GEN: "General work",
};
// These need a FIT medical within its validity, by the option.
export const medicalTypes = ["WAH", "CSE", "HOT"];
export const permitStates = {
  REQUESTED: "Waiting to be issued",
  ISSUED: "Waiting for authorisation",
  APPROVED: "Approved",
  REFUSED: "Refused",
  WITHDRAWN: "Taken back",
  SUSPENDED: "Suspended",
  HANDED_BACK: "Handed back",
  CLOSED: "Closed",
};
// An approved permit is active between its times. This is worked out at every
// read and never saved.
export const permitTimes = {
  SCHEDULED: "Approved, not started",
  ACTIVE: "Active",
  EXPIRED: "Expired, not closed",
};
/** @param {{state:string,valid_from:string,valid_to:string}} p @param {string} at */
export const permitNow = (p, at) =>
  p.state !== "APPROVED"
    ? p.state
    : at < p.valid_from
      ? "SCHEDULED"
      : at < p.valid_to
        ? "ACTIVE"
        : "EXPIRED";
export const permitWaiting = ["REQUESTED", "ISSUED"];
// The three limits of a permit that are the same everywhere.
export const permitRules = {
  stopWarningMinutes: 30,
  gasTestMaxAgeMinutes: 60,
  maxExtensions: 2,
};
// The limits of a gas test, in thousandths: oxygen and the lower explosive limit
// in per cent, hydrogen sulphide and carbon monoxide in ppm.
export const gasLimits = {
  o2: { name: "O₂", unit: "%", least: 19500, most: 23500 },
  lel: { name: "LEL", unit: "%", most: 10000 },
  h2s: { name: "H₂S", unit: "ppm", most: 10000 },
  co: { name: "CO", unit: "ppm", most: 25000 },
};
export const certificateKinds = {
  HEIGHT: "Height training",
  WELDER: "Welder's certificate",
  ELECTRICIAN: "Electrician's licence",
  CRANE_OPERATOR: "Crane operator's licence",
  RIGGER: "Rigger's certificate",
  SCAFFOLDER: "Scaffolder's certificate",
  CONFINED_SPACE: "Confined-space training",
  FIRST_AID: "First-aid training",
  FIRE: "Fire training",
};
export const fitness = { FIT: "Fit", RESTRICTED: "Restricted", UNFIT: "Unfit" };
export const observationKinds = {
  UNSAFE_ACT: "Unsafe act",
  UNSAFE_CONDITION: "Unsafe condition",
  POSITIVE: "Positive",
};
export const observationStates = {
  OPEN: "Open",
  ACTION_DONE: "Action done, to verify",
  CLOSED: "Closed",
};
export const severities = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  CRITICAL: "Critical",
};
// Hours until the action is due, by the severity.
export const slaHours = { CRITICAL: 8, HIGH: 24, MEDIUM: 72, LOW: 168 };
export const penaltyStates = {
  NONE: "No penalty",
  PROPOSED: "Being checked",
  APPROVED: "Approved",
  SENT_BACK: "Sent back",
};
export const ruleUnits = {
  DEFAULT: "Per default",
  WORKER: "Per worker, per instance",
  DAY: "Per day",
  ITEM: "Per item",
};
export const clientPenaltyStates = {
  RECEIVED: "Received",
  REPLIED: "Replied",
  ACCEPTED: "Accepted",
  WAIVED: "Waived",
  DEDUCTED: "Deducted by the client",
};
export const backToBackStates = {
  OPEN: "Not asked",
  WAITING: "Waiting for the Project Manager",
  RECOVERED: "Recovered from the subcontractor",
  OURS: "Our own cost",
};
export const incidentKinds = {
  FATALITY: "Fatality",
  LTI: "Lost-time injury (LTI)",
  MEDICAL: "Medical treatment",
  FIRST_AID: "First aid",
  DANGEROUS: "Dangerous occurrence",
  NEAR_MISS: "Near miss",
  DAMAGE: "Damage to property",
  ENVIRONMENT: "Harm to the environment",
};
// These stop every permit at the place at once.
export const stopKinds = ["FATALITY", "LTI"];
export const incidentStates = {
  REPORTED: "Reported, to classify",
  INVESTIGATING: "Being investigated",
  CLOSURE_REVIEW: "Closure being checked",
  CLOSED: "Closed",
};
export const equipmentKinds = {
  EXTINGUISHER: "Fire extinguisher",
  FIRST_AID_BOX: "First-aid box",
  EYE_WASH: "Eye wash",
  SPILL_KIT: "Spill kit",
  OTHER: "Other",
};
export const inspectorKinds = {
  CLIENT: "Client or its engineer",
  THIRD_PARTY: "Third-party auditor",
  AUTHORITY: "Labour or factory inspector",
  INSURER: "Insurer",
};
export const drillKinds = {
  FIRE: "Fire",
  FALL_RESCUE: "Rescue after a fall",
  COLLAPSE: "Collapse",
  MEDICAL: "Medical emergency",
  CONFINED_SPACE: "Rescue from a confined space",
};
// The safety budget is a part of the budget (Step 12): one cost code, and a line
// for each of these heads.
export const safetyCode = "SOH-HSE";
export const safetyHeads = {
  "HSE-PPE": "Personal protective equipment",
  "HSE-EQP": "Safety equipment, nets, barricades and signs",
  "HSE-TRN": "Safety training, medical checks and drills",
  "HSE-WEL": "Welfare at the site",
};
// From this amount the Project Director approves a penalty too: ₹1,00,000.00.
export const directorFrom = 10000000;

export const optionGroups = {
  PERMIT: "Permits to work",
  PEOPLE: "Workers and PPE",
  CHECK: "Inspections and equipment",
  PENALTY: "Violations and penalties",
  CONTRACT: "Contract and client",
  EXTRA: "Welfare, drills and rounds",
};
const permits = "/hse/permits",
  workers = "/hse/workers",
  ppe = "/hse/ppe-register",
  checks = "/hse/observations",
  penalties = "/hse/penalties",
  portal = "/hse/portal",
  welfare = "/hse/welfare",
  rounds = "/hse/rounds",
  scores = "/hse/safety-score";
/** @typedef {(k:string)=>string} Say */
const inUse = { key: "on", label: "In use", unit: "SWITCH" },
  own = Object.keys(permitCodes).filter((x) => x !== "GEN");
/** @param {string} key @param {(v:any,t:Say)=>string} words */
const whenOn = (key, words) => (/** @type {any} */ v, /** @type {Say} */ t) =>
  v.on ? words(v[key], t) : t("Off");
// The options of the settings page. `standard` is the value before anyone
// changes it. `page` is the page that uses the option: until it is built the
// settings say so.
export const hseOptions = [
  {
    key: "hse.opt.permit_from_desk",
    group: "PERMIT",
    label: "Permit from the work desk",
    help: "A work item that needs a permit can ask for it with the work, place, WBS code, drawings and workers filled in.",
    unit: "SWITCH",
    standard: true,
    page: permits,
  },
  {
    key: "hse.opt.high_risk_types",
    group: "PERMIT",
    label: "High-risk permits",
    help: "After the Safety Engineer issues a permit of these types, the Construction Manager authorises it.",
    unit: "PICKS",
    from: own,
    names: permitCodes,
    pick: "Types",
    standard: own,
    page: permits,
  },
  {
    key: "hse.opt.permit_notice_hours",
    group: "PERMIT",
    label: "Notice before the work",
    help: "A permit is asked for at least this many hours before the work starts. A later one is urgent, needs a reason, and the Construction Manager is told.",
    unit: "HOURS",
    standard: 2,
    page: permits,
  },
  {
    key: "hse.opt.permit_photos",
    group: "PERMIT",
    label: "Photos of a permit",
    help: "The photos at the place that are needed to issue a permit, and to close it.",
    parts: [
      { key: "issue", label: "To issue", unit: "COUNT", most: 20 },
      { key: "close", label: "To close", unit: "COUNT", most: 20 },
    ],
    words: (v) => v.issue + " / " + v.close,
    standard: { issue: 2, close: 2 },
    page: permits,
  },
  {
    key: "hse.opt.geo_check_m",
    group: "PERMIT",
    label: "Distance from the site",
    help: "A permit is issued, and an inspection and an observation saved, only within this distance of the site. 0 switches the check off.",
    unit: "METRES",
    zero: "Off",
    standard: 300,
    page: permits,
  },
  {
    key: "hse.opt.handback_hours",
    group: "PERMIT",
    label: "Time to hand back a permit",
    help: "Hours after the end of a permit to hand it back and close it. After that the supervisor gets no new permit at that place.",
    unit: "HOURS",
    standard: 2,
    page: permits,
  },
  {
    key: "hse.opt.induction_gate",
    group: "PEOPLE",
    label: "Gate without induction",
    help: "A worker without a valid induction is refused at the gate, or let in and marked. A permit never takes such a worker.",
    unit: "CHOICE",
    choices: { REFUSED: "Refused", FLAGGED: "Marked" },
    standard: "REFUSED",
    page: workers,
  },
  {
    key: "hse.opt.medical_for_high_risk",
    group: "PEOPLE",
    label: "Medical check for high risk",
    help: "Work at height, in a confined space and hot work need a medical check that says fit and is still valid.",
    unit: "SWITCH",
    standard: true,
    page: workers,
  },
  {
    key: "hse.opt.ppe_recovery",
    group: "PEOPLE",
    label: "PPE of a subcontractor's workers",
    help: "PPE that we give to the workers of a subcontractor is recovered at the issue rate when the work order says so. Lost or damaged PPE is always recovered.",
    unit: "CHOICE",
    choices: { ORDER: "As the work order says", LOST: "Only lost or damaged" },
    standard: "ORDER",
    page: ppe,
  },
  {
    key: "hse.opt.labour_documents_gate",
    group: "PEOPLE",
    label: "Our labour papers",
    help: "Labour licence, EPFO, ESIC and BOCW registration of each project with their expiry. When the contract says so, the client bill waits until they are submitted.",
    unit: "SWITCH",
    standard: true,
    page: workers,
  },
  {
    key: "hse.opt.inspection_lines_custom",
    group: "CHECK",
    label: "Own lines of safety checks",
    help: "Check lines of permits and inspections can be switched off for a project and a type, and own lines added. Each change is approved. Locked lines stay.",
    unit: "SWITCH",
    standard: true,
    page: checks,
  },
  {
    key: "hse.opt.scaffold_tags",
    group: "CHECK",
    label: "Scaffold tags",
    help: "A scaffold has a green or a red tag from its last inspection. A red or old tag cannot be named on a permit for work at height.",
    parts: [inUse, { key: "days", label: "Inspect every, days", unit: "DAYS", least: 1 }],
    standard: { on: true, days: 7 },
    page: checks,
  },
  {
    key: "hse.opt.lifting_certificates",
    group: "CHECK",
    label: "Papers of cranes",
    help: "A crane whose load test or third-party inspection is over cannot be named on a lifting permit.",
    unit: "SWITCH",
    standard: true,
    page: checks,
  },
  {
    key: "hse.opt.penalties",
    group: "PENALTY",
    label: "Penalties for violations",
    help: "A violation carries a penalty against the party who is responsible, through the approval steps. Off: violations are only recorded and warned.",
    unit: "SWITCH",
    standard: false,
    page: penalties,
  },
  {
    key: "hse.opt.warning_stages",
    group: "PENALTY",
    label: "Warning first",
    help: "The first time is a written warning, the second time the amount of the schedule, the third time the higher amount and a new induction, counted within these days.",
    parts: [inUse, { key: "days", label: "Counted within, days", unit: "DAYS", least: 1, most: 365 }],
    standard: { on: true, days: 30 },
    page: penalties,
  },
  {
    key: "hse.opt.client_penalty_back_to_back",
    group: "PENALTY",
    label: "Client's penalty passed on",
    help: "A penalty that the client puts on us is offered to the subcontractor who is responsible. The Project Manager decides.",
    unit: "SWITCH",
    standard: true,
    page: penalties,
  },
  {
    key: "hse.opt.safety_bonus",
    group: "PENALTY",
    label: "Safety bonus",
    help: "The monthly safety score of a subcontractor: band A earns the safety bonus of the work order or gets back its safety retention, band D loses it. The amount stands in each work order.",
    unit: "SWITCH",
    standard: true,
    page: scores,
  },
  {
    key: "hse.opt.sub_prequal",
    group: "PENALTY",
    label: "Safety check of a subcontractor",
    help: "Policy, past accidents, insurance, trained supervisors and PPE plan are scored before a work order is approved. Below the pass mark the Project Director approves too.",
    parts: [inUse, { key: "pass", label: "Pass mark", unit: "COUNT", most: 100 }],
    words: whenOn("pass", (n, t) => t("Pass mark") + " " + n),
    standard: { on: true, pass: 60 },
    page: scores,
  },
  {
    key: "hse.opt.nit_clauses",
    group: "CONTRACT",
    label: "Safety clauses of the contract",
    help: "The safety clauses of the tender and the contract for each project, with their penalties, papers and checks.",
    unit: "SWITCH",
    standard: true,
    page: portal,
  },
  {
    key: "hse.opt.client_inspections",
    group: "CONTRACT",
    label: "Client's safety inspections",
    help: "Safety inspections of the client and of third parties are followed with their findings, replies and due dates.",
    unit: "SWITCH",
    standard: true,
    page: portal,
  },
  {
    key: "hse.opt.portal_digest",
    group: "CONTRACT",
    label: "Daily list of due work",
    help: "The safety team gets the list of what is due and overdue twice a day.",
    parts: [
      inUse,
      { key: "morning", label: "Morning", unit: "TIME" },
      { key: "evening", label: "Evening", unit: "TIME" },
    ],
    standard: { on: true, morning: "07:30", evening: "17:30" },
    page: portal,
  },
  {
    key: "hse.opt.client_permit_view",
    group: "CONTRACT",
    label: "Permits in the client's portal",
    help: "The client's safety person sees the permits of the day, the shared due work and the monthly figures in the partner portal, only to read.",
    unit: "SWITCH",
    standard: true,
    page: rounds,
  },
  {
    key: "hse.opt.client_permit_countersign",
    group: "CONTRACT",
    label: "Client signs permits",
    help: "Permits of these types also need the client's signature in the portal before they are active, where the contract asks for it.",
    parts: [
      inUse,
      { key: "types", label: "Types", unit: "PICKS", from: own, names: permitCodes },
    ],
    words: whenOn("types", (v, t) => v.join(", ") || t("None")),
    standard: { on: false, types: [] },
    page: rounds,
  },
  {
    key: "hse.opt.mock_drills",
    group: "EXTRA",
    label: "Emergency drills",
    help: "An emergency drill at each site with its response time and findings.",
    parts: [
      inUse,
      { key: "every", label: "How often", unit: "CHOICE", choices: { MONTH: "Monthly", QUARTER: "Every three months" } },
    ],
    standard: { on: true, every: "MONTH" },
    page: welfare,
  },
  {
    key: "hse.opt.heat_stress",
    group: "EXTRA",
    label: "Heat at work",
    help: "Above this heat index of the forecast, work and rest times and rounds with drinking water are written down.",
    parts: [inUse, { key: "index", label: "Heat index above", unit: "DEGREES" }],
    standard: { on: true, index: 41 },
    page: welfare,
  },
  {
    key: "hse.opt.weather_stop",
    group: "EXTRA",
    label: "Stop for wind and lightning",
    help: "Lifting and work at height stop when the wind passes this limit or lightning is warned of.",
    parts: [inUse, { key: "wind", label: "Wind above, km/h", unit: "COUNT", least: 1, most: 200 }],
    words: whenOn("wind", (n) => n + " km/h"),
    standard: { on: true, wind: 40 },
    page: welfare,
  },
  {
    key: "hse.opt.management_walk",
    group: "EXTRA",
    label: "Safety walk of the managers",
    help: "The Project Manager and the Construction Manager walk the site for safety and enter what they find on the phone.",
    parts: [
      inUse,
      { key: "every", label: "How often", unit: "CHOICE", choices: { WEEK: "Weekly", FORTNIGHT: "Every two weeks", MONTH: "Monthly" } },
    ],
    standard: { on: true, every: "WEEK" },
    page: welfare,
  },
  {
    key: "hse.opt.near_miss_reward",
    group: "EXTRA",
    label: "Thanks for a near miss",
    help: "A worker who reports a near miss or good safe work is thanked at the toolbox talk and counted for the safe worker of the month.",
    unit: "SWITCH",
    standard: false,
    page: welfare,
  },
  {
    key: "hse.opt.qr_rounds",
    group: "EXTRA",
    label: "Safety rounds with QR",
    help: "The Safety Engineer scans a QR code at each floor, zone, crane base and yard, with a short check and a photo. A missed point goes on the list of due work.",
    parts: [inUse, { key: "perShift", label: "Rounds in a shift", unit: "COUNT", least: 1, most: 12 }],
    words: whenOn("perShift", (n, t) => t("In a shift") + " " + n),
    standard: { on: true, perShift: 2 },
    page: rounds,
  },
  {
    key: "hse.opt.site_display",
    group: "EXTRA",
    label: "Safety board at the gate",
    help: "A screen or a printed A3 sheet with the safe man-hours, days without a lost-time injury, topic of the day, permits at work and emergency numbers.",
    unit: "SWITCH",
    standard: true,
    page: rounds,
  },
];
// The rules that no option switches off. `page`: the page that applies the rule
// everywhere.
export const alwaysOn = [
  {
    key: "permit",
    words: "No high-risk work starts before its permit is approved and active.",
    page: permits,
  },
  {
    key: "worker",
    words: "A worker without a valid induction, medical check or certificate is never named on a permit that needs it.",
  },
  {
    key: "online",
    words: "Every decision is taken online through the approval steps, never without signal, by phone or in a chat.",
  },
  {
    key: "injury",
    words: "A lost-time injury or a fatality suspends the permits at that place.",
  },
  {
    key: "end",
    words: "A permit ends at its time. A warning comes 30 minutes before.",
    page: permits,
  },
  {
    key: "wage",
    words: "A penalty is never taken from the wage of a worker. It is recovered from the party who is responsible.",
  },
  {
    key: "drawing",
    words: "A permit names only the latest drawing that the Project Manager released for construction.",
  },
];
