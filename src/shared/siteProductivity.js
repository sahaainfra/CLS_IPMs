// Productivity against the norms: the words and rules that the server and the page
// share. Quantities, days and hours are thousandths, shares are hundredths of a
// per cent.
export const productivityFlag = "ff.site.p0524",
  productivityView = "site.productivity.view",
  productivityPath = "/site/productivity",
  productivityOption = "site.opt.productivity",
  alertOption = "site.prod.alert_pct";
// The gang of a measurement that names no foreman, as a question asks for it.
export const noForeman = "NONE";
// So many days of work in a row below the limit make a reminder.
export const alertDays = 3;
export const groupings = {
  activity: "Activity",
  gang: "Gang",
  subcontractor: "Subcontractor",
  day: "Day",
  month: "Month",
  project: "Project",
};
export const pageParts = {
  output: "Output",
  norms: "Norms",
  machines: "Machine hours",
  concrete: "Concrete supply",
};
// Why a work has no comparison, the nearest step first.
export const gapWords = {
  WAITS: "Waiting for RFI",
  NO_LABOUR: "No labour entered for this work",
  UNDIVIDED: "The labour is not divided between the works",
  NO_NORM: "No norm",
  MANY_NORMS: "Several rate analyses fit. Choose one.",
  NORM_UNIT: "The rate analysis does not give the labour in days",
};
export const normSources = {
  ESTIMATE: "Named in the estimate",
  CHOSEN: "Chosen for this work",
};
const same = {
  m2: "m²",
  sqm: "m²",
  m3: "m³",
  cum: "m³",
  days: "day",
  manday: "day",
  hours: "hour",
  hr: "hour",
  hrs: "hour",
};
// One spelling of a unit. Nothing is converted: kg never meets MT here.
export function unitKey(unit) {
  const plain = String(unit ?? "")
    .toLowerCase()
    .replace(/[\s.-]/g, "");
  return same[plain] ?? plain;
}
// Good from the norm on, low below the limit of the project.
export const toneOf = (bp, alertPct) =>
  bp === null ? undefined : bp >= 10000 ? "good" : bp < alertPct * 100 ? "bad" : "warn";
const report = (key, title) => ({ key, title, logKey: "site-productivity-" + key });
export const productivityReports = [
  report("output", "Productivity against the norms"),
  report("norms", "Norms of the site work"),
  report("machines", "Machine hours by work"),
  report("concrete", "Concrete supply by place"),
];
export const productivityReportKeys = Object.fromEntries(
  productivityReports.map((r) => [r.logKey, productivityView]),
);
