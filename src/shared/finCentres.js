// Cost centres, profit centres and the head office cost: the paths, the rights
// and the words, once for the server and the browser.
export const centresFlag = "ff.fin.p2322",
  centresView = "fin.centre.view",
  // Asks to move a cost from one project to another.
  centresCreate = "fin.centre.create",
  // The head office line by line. Without it a person sees only the share of a project.
  headOfficeView = "fin.pl.view_overheads",
  costCentresPath = "/finance/cost-centres",
  profitCentresPath = "/finance/profit-centres",
  overheadsPath = "/finance/overheads",
  transferType = "FIN_CENTRE_TRANSFER",
  transferEvent = "fin.centre.transferred",
  shareEvent = "bud.overhead.allocated",
  machineEvent = "plant.internal_hire.month",
  shareOption = "fin.opt.cost_centre_ho",
  machineOption = "fin.opt.internal_machine_hire";
export const centreKinds = {
  PROJECT: "Project",
  MACHINE: "Own machine",
  PLANT: "Concrete plant",
  HEAD_OFFICE: "Head office",
};
export const transferKinds = {
  MACHINE: "Machine moved",
  STAFF: "Staff shared",
};
export const transferStates = {
  SUBMITTED: "Waiting",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
// How the head office cost is shared. The CFO approves the rule.
export const shareMethods = {
  REVENUE: "Contract value",
  TURNOVER: "Turnover",
  DIRECT: "Direct cost",
  MONTHS: "Months of work",
  FIXED: "Fixed share",
};
export const meterUnits = { HOUR: "hour", KM: "km" };
/** The first and the last day of a month. */
export const monthDays = (month) => [
  month + "-01",
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0))
    .toISOString()
    .slice(0, 10),
];
/** The first day of the financial year of a day. */
export const yearStart = (day) =>
  (+day.slice(5, 7) > 3 ? +day.slice(0, 4) : day.slice(0, 4) - 1) + "-04-01";
