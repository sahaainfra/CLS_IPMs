// Site work (Step 19): the rights, flags, words and rules that the server and
// the pages share.
export const siteFlag = "ff.site.p1901",
  workHomeFlag = "ff.site.p1902",
  deskFlag = "ff.site.p1903",
  requisitionFlag = "ff.site.p1904",
  labourFlag = "ff.site.p1905",
  measureFlag = "ff.site.p1906",
  hindranceFlag = "ff.site.p1907",
  dprFlag = "ff.site.p1908",
  approvalFlag = "ff.site.p1909",
  reportFlag = "ff.site.p1910",
  wholeFlag = "ff.site.p1911";
export const workHomeView = "site.workhome.view",
  deskView = "site.desk.view",
  // Work for oneself. Work for another person needs deskAssign.
  deskCreate = "site.desk.create",
  deskAssign = "site.desk.assign",
  labourView = "site.labour.view",
  labourCreate = "site.labour.create",
  labourCheck = "site.labour.check",
  measureView = "site.dailymeasure.view",
  measureCreate = "site.dailymeasure.create",
  measureCheck = "site.dailymeasure.check",
  measureApprove = "site.dailymeasure.approve",
  hindranceView = "site.hindrance.view",
  hindranceCreate = "site.hindrance.create",
  hindranceApprove = "site.hindrance.approve",
  reportView = "site.report.view",
  settingsEdit = "site.settings.edit";
// The types of the papers in the approval engine.
export const labourType = "SITE_DAILY_LABOUR",
  measureType = "SITE_DAILY_MEASURES",
  hindranceType = "SITE_HINDRANCE",
  itemType = "SITE_WORK_ITEM";
export const siteTypes = [labourType, measureType, hindranceType];
export const settingsPath = "/site/settings";

export const itemKinds = {
  TASK: "Task",
  PLAN: "Planned work",
  REQUEST: "Material request",
  FOLLOW_UP: "Follow-up",
};
export const itemStates = {
  ASSIGNED: "Assigned",
  ACCEPTED: "Accepted",
  WORKING: "Working",
  BLOCKED: "Blocked",
  REVIEW: "To check",
  RETURNED: "Sent back",
  CLOSED: "Closed",
  REJECTED: "Rejected",
  ON_HOLD: "On hold",
};
export const doneStates = ["CLOSED", "REJECTED"];
export const itemPriorities = {
  NORMAL: "Normal",
  HIGH: "High",
  URGENT: "Urgent",
};
// What must stand beside the work before it goes to the reviewer.
export const evidenceKinds = {
  NONE: "Nothing",
  PHOTO: "Photo",
  REFERENCE: "Book or note number",
};
export const labourCategories = {
  STAFF: "Our staff",
  OWN_GANG: "Our gang",
  HIRED: "Hired labour",
  SUBCONTRACTOR: "Subcontractor",
};
// Labour that is our cost. A subcontractor's gang is paid through its bill.
export const paidLabour = ["OWN_GANG", "HIRED"];
export const hindranceCauses = {
  CLIENT: "Client",
  OURS: "Our side",
  SUBCONTRACTOR: "Subcontractor",
  WEATHER: "Weather",
  OTHER: "Other",
};
export const optionGroups = {
  DESK: "Work desk",
  LABOUR: "Daily labour",
  MEASURE: "Daily measurement",
  HINDRANCE: "Hindrances",
  REPORT: "Daily progress report",
  OUTPUT: "Productivity",
  OFFLINE: "Without signal",
};
// The options of the settings page. `standard` is the value before anyone
// changes it. `page` is the page that uses the option: until it is built the
// settings say so.
export const siteOptions = [
  {
    key: "site.opt.desk_from_weekly_plan",
    group: "DESK",
    label: "Day's work from the weekly plan",
    help: "The approved weekly plan puts the work of each day on the desk of its owner.",
    unit: "SWITCH",
    standard: true,
    page: "/site/desk",
  },
  {
    key: "site.opt.desk_requisition",
    group: "DESK",
    label: "Ask for material from the desk",
    help: "A work item can ask Stores for material.",
    unit: "SWITCH",
    standard: true,
    page: "/site/requisitions",
  },
  {
    key: "site.daily_entry_due_time",
    group: "DESK",
    label: "Daily entries due by",
    help: "The labour and the measurement of the day are due by this time.",
    unit: "TIME",
    standard: "19:00",
    page: "/site/labour",
  },
  {
    key: "site.opt.labour_from_attendance",
    group: "LABOUR",
    label: "Our staff from attendance",
    help: "Our own staff come from the punches of the day. Nobody types them.",
    unit: "SWITCH",
    standard: true,
    page: "/site/labour",
  },
  {
    key: "site.opt.labour_cost_posting",
    group: "LABOUR",
    label: "Labour cost to budget and Accounts",
    help: "The cost of our gangs and hired labour goes to the budget and to Accounts when the daily labour is approved.",
    unit: "SWITCH",
    standard: true,
    page: "/site/labour",
  },
  {
    key: "site.opt.daily_measure_pm_approval",
    group: "MEASURE",
    label: "Project Manager approves",
    help: "A daily measurement needs the approval of the Project Manager after the check.",
    unit: "SWITCH",
    standard: true,
    page: "/site/measure",
  },
  {
    key: "site.opt.daily_measure_over_plan_pct",
    group: "MEASURE",
    label: "Reason when done above plan by",
    help: "Work done above the plan by more than this needs a reason.",
    unit: "PERCENT",
    standard: 10,
    page: "/site/measure",
  },
  {
    key: "site.measure_min_photos",
    group: "MEASURE",
    label: "Photos for each measured row",
    help: "A daily measurement goes to the check only when every row has this many photos.",
    unit: "COUNT",
    most: 10,
    standard: 1,
    limit: true,
    page: "/site/measure",
  },
  {
    key: "site.opt.hindrance",
    group: "HINDRANCE",
    label: "Hindrance register",
    help: "Records why work stopped, whose cause it was and the days lost. It is the basis for more time and for penalties.",
    unit: "SWITCH",
    standard: true,
    page: "/site/hindrances",
  },
  {
    key: "site.opt.hindrance_to_delay",
    group: "HINDRANCE",
    label: "Draft a delay from a hindrance",
    help: "A client or weather hindrance on a critical activity makes a draft delay in Planning.",
    unit: "SWITCH",
    standard: true,
    page: "/site/hindrances",
  },
  {
    key: "site.hindrance_full_day_hours",
    group: "HINDRANCE",
    label: "Hours of a full day lost",
    help: "A day on which the work stood for this many hours counts as one day lost. A shorter stop counts as half a day.",
    unit: "COUNT",
    most: 24,
    standard: 8,
    limit: true,
    page: "/site/hindrances",
  },
  {
    key: "site.opt.dpr_from_entries",
    group: "REPORT",
    label: "Report fills itself",
    help: "The daily progress report takes the labour, measurement, requisitions, hindrances and photos of the day.",
    unit: "SWITCH",
    standard: true,
    page: "/site/dprs",
  },
  {
    key: "site.opt.productivity",
    group: "OUTPUT",
    label: "Productivity against the norms",
    help: "Compares the output of each gang and machine with the norm of the rate analysis.",
    unit: "SWITCH",
    standard: true,
    page: "/site/productivity",
  },
  {
    key: "site.prod.alert_pct",
    group: "OUTPUT",
    label: "Remind when output is below",
    help: "The Construction Manager and the Project Manager are reminded when a work stays below this share of its norm for three days of work.",
    unit: "PERCENT",
    standard: 80,
    limit: true,
    page: "/site/productivity",
  },
  // Not an option of the list: the limit of the entries saved without signal.
  {
    key: "site.offline_max_days",
    group: "OFFLINE",
    label: "Days back for an entry",
    help: "A record of an earlier day is accepted up to this many days back, also when it was saved on the phone without signal.",
    unit: "DAYS",
    standard: 3,
    limit: true,
  },
];
// One line for the short of a gang against what is needed or committed.
export function shortOf(present, needed) {
  if (!needed) return null;
  const missing = Math.max(0, needed - present);
  return { missing, bp: Math.round((missing * 10000) / needed) };
}
