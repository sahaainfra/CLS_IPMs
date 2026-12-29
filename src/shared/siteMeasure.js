// The daily measurement: names, words and rules that the server and the pages
// share.
export const measurePath = "/site/measure";
export const measureStates = {
  DRAFT: "Draft",
  SUBMITTED: "Sent",
  APPROVED: "Approved",
};
export const doneByWords = { OWN: "Our gang", SUBCONTRACTOR: "Subcontractor" };
// How the done quantity stands against a list.
export const measureGroups = {
  day: "By day",
  activity: "By activity",
  location: "By location",
  subcontractor: "By subcontractor",
};
// What the server says of a row. The first two need a reason, so does more than
// the plan allows.
export const checkWords = {
  BEYOND_ORDER: "Beyond the work order",
  BEYOND_BUDGET: "Beyond the budget quantity",
  ABOVE_PLAN: "Above plan",
  BELOW_PLAN: "Below plan",
  NCR: "Under NCR",
  WAITS: "Waiting for RFI",
};
export const needsReason = ["BEYOND_ORDER", "BEYOND_BUDGET", "ABOVE_PLAN"];
// The dimensions that a unit is worked out from: a length for metres, an area, a
// volume, or bars for steel. Every other unit is counted.
export function dimensionsOf(unit) {
  const u = String(unit ?? "").toLowerCase();
  if (["mt", "kg"].includes(u)) return ["mark", "diameter", "bars", "length"];
  const n = { m: 1, "m²": 2, m2: 2, "m³": 3, m3: 3 }[u];
  return n
    ? [
        "description",
        "number",
        ...["length", "breadth", "depth"].slice(0, n),
        "deduct",
      ]
    : null;
}
export const dimensionWords = {
  mark: "Bar mark",
  diameter: "Diameter, mm",
  bars: "Number of bars",
  description: "Description",
  number: "Number",
  length: "Length, m",
  breadth: "Breadth, m",
  depth: "Depth, m",
  deduct: "Deduction",
};
// The quantity of the dimensions while they are typed, in thousandths, or null while
// something is missing. The server works it out again and its figure is saved.
export function workedMilli(unit, rows, weights) {
  const keys = dimensionsOf(unit);
  if (!keys || !rows.length) return null;
  let sum = 0;
  for (const r of rows) {
    const parts = keys
      .filter((k) => !["mark", "description", "deduct"].includes(k))
      .map((k) => (k === "diameter" ? weights[r[k]] : Number(r[k])));
    if (parts.some((n) => !(n > 0))) return null;
    sum += (r.deduct ? -1 : 1) * parts.reduce((a, b) => a * b, 1);
  }
  const by = { mt: 1e6, kg: 1000 }[unit.toLowerCase()] ?? 1,
    milli = Math.round((sum / by) * 1000);
  return milli > 0 ? milli : null;
}
// Above the plan by more than the option allows, as the server counts it.
export const overPlan = (done, planned, pct) =>
  !!planned && done * 100 > planned * (100 + pct);
export const shareOf = (done, planned) =>
  planned ? Math.round((done * 10000) / planned) : null;
