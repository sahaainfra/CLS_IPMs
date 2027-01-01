// Payroll, machinery and the concrete plant in the books (ERP-177): the page, the
// events and the words, once for the server and the browser.
export const payrollPlantPath = "/finance/payroll-plant",
  payrollPlantFlag = "ff.fin.p2336",
  shareEvent = "pay.post.employer_share",
  concreteEvent = "rmc.delivery.accepted",
  provisionOption = "fin.pay.provisions",
  dieselOption = "fin.plant.diesel_diff_pct";
export const payrollPlantTabs = [
  ["", "Payroll"],
  ["machines", "Machines"],
  ["batching-plant", "Batching plant"],
];
// The kinds of papers of a payroll month.
export const payrollKinds = {
  SALARY: "Salaries",
  WAGES: "Wages",
  SETTLEMENT: "Final settlements",
  SHARE: "Employer PF, ESI and other",
  PROVISION: "Gratuity, leave and bonus",
};
// The papers against the books.
export const bookWords = {
  EQUAL: "Equal",
  DIFFERENT: "Different",
  MISSING: "Not in the books",
  WAITS: "Waits for the end of the month",
  NONE: "No paper",
};
// The daily labour that waits for a wage run.
export const labourWords = {
  SETTLED: "Settled by the wage runs",
  OPEN: "Waits for a wage run",
  ABOVE: "Wages above the daily labour",
};
export const rateWords = {
  COVERS: "The rate covers the cost",
  BELOW: "The rate is below the cost",
  OPEN: "Not charged yet",
};
export const dieselWords = {
  EQUAL: "Diesel agrees",
  WITHIN: "Within the limit",
  DIFFERS: "Diesel differs",
  NOT_LOGGED: "Not in the machine log",
  NOT_ISSUED: "No slip of the store",
};
export const plantWords = {
  OPEN: "The month is open",
  EQUAL: "All of its cost is charged",
  UNDER: "Cost above the charges",
  OVER: "Charges above the cost",
  NO_LOADS: "No load is recorded for this month",
  NONE: "No cost in this month",
};
// Why a load of concrete is not charged to the works yet.
export const waitWords = {
  WORK: "The pour names no work (WBS)",
  RATE: "No closed month of the plant before it with this grade",
  PERIOD: "The period is closed in the books",
  NEXT: "Charged in the next minutes",
};
export const poolParts = {
  material: "Material",
  power: "Power",
  staff: "Staff",
  machines: "Machines",
  other: "Other",
};
