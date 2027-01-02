// Receivables from client billing (ERP-168): the page, the rights and the words, once for the
// server and the browser. Every figure comes from Client billing; no rate stands here.
export const arFlag = "ff.fin.p2327",
  // The project ledger has the address /finance/receivables and a right of its own.
  arPath = "/finance/client-receivables",
  arView = "fin.ar.view",
  arCreate = "fin.ar.create";
export const arTabs = [
  ["", "Pipeline"],
  ["ageing", "Ageing"],
  ["short", "Short payments"],
  ["taxes", "Tax cut by clients"],
];
// The four places of the money, in the order of the work.
export const arSteps = {
  UNBILLED: "Work done, not billed",
  UNCERTIFIED: "Billed, not certified",
  CERTIFIED: "Certified, not received",
  SHORT: "Short paid",
};
export const heldKinds = {
  RETENTION: "Retention",
  SECURITY: "Security deposit",
  WITHHELD: "Milestone money withheld",
  ADVICE: "Taken off in a payment advice",
};
export const agedFrom = {
  due: "From the due date",
  certification: "From the certification",
  submission: "From the submission",
};
export const arBands = [
  ["d30", 30, "0 to 30 days"],
  ["d60", 60, "31 to 60 days"],
  ["d90", 90, "61 to 90 days"],
  ["d180", 180, "91 to 180 days"],
  ["over", Infinity, "Over 180 days"],
];
/** The band of a number of days. Before the due day nothing is due. */
export const bandOf = (days) => (days < 0 ? "notDue" : arBands.find(([, most]) => days <= most)[0]);
// DSO: what is open against what was certified in this many days.
export const dsoDays = 90;
export const noAdvice = "No advice";
/** Q1 of 2026-27 is April to June 2026. */
export const quarterOf = (day) => {
  const [y, m] = day.split("-").map(Number),
    from = m > 3 ? y : y - 1;
  return `Q${Math.floor(((m + 8) % 12) / 3) + 1} ${from}-${String(from + 1).slice(2)}`;
};
