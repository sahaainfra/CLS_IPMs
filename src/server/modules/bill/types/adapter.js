// The one interface of a billing type (ERP-146). A part of a client contract is paid one
// way: by the quantity of its items, by its stages, by milestones. Each way is a module in
// its own folder that answers the functions below. The bill, the book, the dashboard and
// the reports call them and never read a table of a type themselves.
// docs/erp/BILLING_TYPES.md says what every function gets and answers.
import { check } from "../../eng/validators.js";
import { priced, shareOf } from "../calc.js";
const registry = new Map();
// What a type must say of itself.
const needed = ["masterOf", "progressOf", "collect", "chosen", "again", "lines", "recordOf", "worthOf", "refresh", "ledgerLine"];
const standard = {
  // The evidence gates of the type itself, after the common gates of gates.js.
  gatesOf: () => [],
  // The type has rows of its own to seed for the demo.
  seedDemo: () => 0,
  loadTemplate: () => check(false, 422, "This billing type has no templates"),
  // Why a measured item is not billed by its quantity in a part of this type.
  ownsPart: null,
  version: 1,
  prompts: [],
};
// Adds a type. The answer takes it away again, which only a test does.
export function registerBillingType(type) {
  check(
    /^[A-Z_]{2,20}$/.test(type?.key ?? "") &&
      type.label &&
      type.basis &&
      type.flag &&
      type.picks &&
      type.kinds?.length &&
      needed.every((k) => typeof type[k] === "function"),
    422,
    "The billing type does not answer the whole interface",
  );
  check(
    !registry.has(type.key) &&
      ![...registry.values()].some((t) => t.basis === type.basis || t.picks === type.picks || t.kinds.some((k) => type.kinds.includes(k))),
    409,
    "This billing type is registered already",
  );
  registry.set(type.key, Object.freeze({ ...standard, ...type }));
  return () => registry.delete(type.key);
}
export const billingTypes = () => [...registry.values()];
export const typeOf = (key) => registry.get(key) ?? null;
// The type that Step 11 names for a part, and the one that made a line of a bill.
export const typeOfBasis = (basis) => billingTypes().find((t) => t.basis === basis) ?? null;
export const typeOfKind = (kind) => billingTypes().find((t) => t.kinds.includes(kind)) ?? null;
// ---------- the common line ----------
const list = (text) => JSON.parse(text ?? "[]");
// Every type makes its lines as { code, wbsCode, fields, entries, gates, hold }, where
// `fields` are the columns of a line of the bill. This is the same line for everybody
// else: money in paise, a quantity in thousandths, a rate in ten-thousandths of a rupee,
// a share in hundredths of a percent.
export function commonLine(g, type, line) {
  const f = line.fields,
    worth = type.worthOf(g, line);
  return {
    kind: f.item_kind,
    refId: f.stage_id ?? f.milestone_id ?? f.extra_item_id ?? f.boq_line_id ?? "code:" + f.item_code,
    code: f.item_code ?? "",
    description: f.description,
    uom: f.unit ?? "%",
    basis: type.key,
    contractValuePaise: worth.contractValuePaise ?? null,
    weightBp: worth.weightBp ?? null,
    rateX4: f.rate_paise == null ? null : f.rate_paise * 100,
    qtyTh: f.this_milli ?? null,
    pctDoneBp: worth.pctDoneBp ?? null,
    prevPaise: f.previous_paise,
    thisPaise: f.amount_paise,
    cumPaise: f.previous_paise + f.amount_paise,
    evidence: list(f.photo_ids_json),
    gates: line.gates,
    drawingRefs: list(f.drawing_refs_json),
    wbsCode: f.wbs_code ?? null,
    // The gate that keeps the line out of the bill, or null.
    held: line.hold ? { gate: line.hold.gate, no: line.hold.no ?? null, reason: line.hold.reason } : null,
  };
}
const money = (n) => Number.isSafeInteger(n) && n >= 0;
// The money of a line as the bill saves it: whole paise, and a measured line is its
// quantity at its rate. The bill asks this of every line of every type.
export const billable = (f) =>
  money(f.previous_paise) &&
  money(f.amount_paise) &&
  f.amount_paise > 0 &&
  (f.rate_paise == null || (money(f.rate_paise) && f.amount_paise === priced(f.this_milli, f.rate_paise)));
// What is wrong with a common line, in words. The contract test of the types asks it.
const keys =
  "kind refId code description uom basis contractValuePaise weightBp rateX4 qtyTh pctDoneBp prevPaise thisPaise cumPaise evidence gates drawingRefs wbsCode".split(" ");
const words = ["ELIGIBLE", "HELD", "NOT_NEEDED", "NOT_CHECKED"];
export function lineProblems(l) {
  const out = [],
    say = (ok, word) => ok || out.push(word);
  say(keys.every((k) => l[k] !== undefined), "A field of the line is missing");
  say(typeOfKind(l.kind)?.key === l.basis, "The kind of the line is not of its type");
  say([l.prevPaise, l.thisPaise, l.cumPaise].every(money), "Money is in whole paise");
  say(l.prevPaise + l.thisPaise === l.cumPaise, "Before and this are the cumulative");
  say(
    l.rateX4 == null || (l.rateX4 % 100 === 0 && priced(l.qtyTh, l.rateX4 / 100) === l.thisPaise),
    "The quantity at the rate is the amount in paise",
  );
  say(
    l.rateX4 != null || l.contractValuePaise == null || l.pctDoneBp == null ||
      shareOf(l.contractValuePaise, l.pctDoneBp) === l.cumPaise,
    "The share of the value is the cumulative in paise",
  );
  say(
    Array.isArray(l.gates) && l.gates.length > 0 &&
      l.gates.every((x) => x.gate && words.includes(x.word) && (x.word !== "HELD" || x.reason)),
    "A gate has a name, a word and a reason",
  );
  say([l.evidence, l.drawingRefs].every(Array.isArray), "Evidence and drawings are lists");
  return out;
}
