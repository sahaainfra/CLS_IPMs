// The lines of a bill (ERP-134). The server collects them: every approved measurement
// that no bill has, every achieved stage and milestone, each in the part of the contract
// that is billed that way. The preview and the draft come from the same plan, so a page
// never shows another bill than the one that is saved. What a line is and how it is priced
// stands with its billing type (ERP-146, types/); here the types are only put together.
import { check } from "../eng/validators.js";
import { carriedForward } from "./carried.js";
import { carriedLines, carriedPick, chosenCarried, collectCarried } from "./carriedLines.js";
import { partsOf, partWays, twice } from "./planning.js";
import { dayOf, listOf } from "./service.js";
import { billable, billingTypes, commonLine, typeOf, typeOfKind } from "./types/index.js";
export { claimedOf, claimedStages } from "./types/stage/index.js";
export { entriesOf, freeEntries, gatesOfItem, heldBy, partHasBills, partsOf, partWays, readHold, takeEntry } from "./planning.js";
export function periodOf(g, b) {
  const from = dayOf(b.periodFrom, "Check the period", { needed: true }),
    to = dayOf(b.periodTo, "Check the period", { needed: true });
  check(from <= to, 422, "Check the period");
  return { period_from: from, period_to: to };
}
// ---------- the parts of the contract ----------
// A composite contract whose parts are certified by different engineers has one series
// of bills for each part (NIT 20.1.10). Otherwise one bill carries all parts.
export function seriesOf(g, terms) {
  const ids = [...new Set(terms.certifyingChain.map((s) => s.partId).filter(Boolean))];
  return ids.length > 1
    ? partsOf(g)
        .filter((p) => ids.includes(p.id))
        .map(({ id, name, prefix }) => ({ id, name, prefix }))
    : [];
}
export function seriesPart(g, terms, partId) {
  const series = seriesOf(g, terms);
  if (!series.length) {
    check(!partId, 422, "This contract has one bill for all parts");
    return null;
  }
  const part = series.find((p) => p.id === partId);
  check(part, 422, "Choose the part of the contract");
  return part;
}
// ---------- the lines ----------
// What a billing type gets when it looks for its lines. `leave` notes what is not taken
// and why, so that nothing is missed in silence.
function contextOf(g, rules, body, { to, part = null, exceptId, kept = new Map() }) {
  const ways = partWays(g, exceptId),
    left = [];
  return {
    g,
    rules,
    body,
    to,
    part,
    exceptId,
    kept,
    left,
    ways,
    // What the client left of an earlier bill, and what of it still waits (ERP-138).
    carried: carriedForward(g, exceptId),
    parts: partsOf(g),
    wayOf: (partId) => typeOf(ways.get(partId)),
    off: new Set(listOf(body.leaveOut ?? [], "Check the lines", 500)),
    mine: (id) => !part || id === part.id,
    leave: (reason, row) => !left.push({ reason, ...row }),
    at: { id: exceptId, to, reference: exceptId && g.s.find("bill_bills", exceptId)?.reference },
  };
}
// The records that a line stands for. None of them is in two lines of a bill.
export const recordsOf = (l) =>
  l.entries?.map((e) => (e.over ? "over:" : "") + e.id) ?? [l.fields.carried_id ?? l.fields.stage_id ?? l.fields.milestone_id ?? l.fields.part_id + "|" + l.code];
export const chosenByHand = (b) => [carriedPick, ...billingTypes().map((t) => t.picks)].some((k) => b[k] !== undefined);
// The lines of a bill as a person would choose them again, for its next revision.
export const choiceOf = (g, items) => ({
  ...Object.fromEntries(billingTypes().map((t) => [t.picks, t.again(g, items.filter((i) => !i.carried_id && t.kinds.includes(i.item_kind)))])),
  [carriedPick]: items.filter((i) => i.carried_id).map((i) => i.carried_id),
});
// Every line of a bill, decided and priced, before anything is written.
// b.mbEntryIds, b.stages, b.milestoneIds, b.carriedIds: what a person chose. Without them the server
// takes everything that is eligible; b.leaveOut names what stays for a later bill and
// b.claims a smaller share of a stage. kept: the holds that a person placed before.
export function planLines(g, rules, b, x) {
  const byHand = chosenByHand(b),
    ctx = contextOf(g, rules, b, x),
    types = billingTypes(),
    // Everything is collected before the first line is made.
    picked = types.map((t) => (byHand ? t.chosen(ctx) : t.collect(ctx))),
    again = byHand ? chosenCarried(ctx) : collectCarried(ctx),
    made = types.flatMap((t, i) => t.lines(ctx, picked[i])),
    lines = [...made, ...carriedLines(ctx, again, made)];
  for (const { fields: f } of byHand ? lines : []) {
    check(ctx.mine(f.part_id), 422, "Choose the lines of this part");
    // The same work is not paid by its quantity and as a stage.
    const type = typeOfKind(f.item_kind);
    check(!type.otherWay || !f.part_id || ctx.ways.get(f.part_id) === type.key, 422, type.otherWay);
  }
  check(!twice(lines.flatMap(recordsOf)), 409, "The same work stands in two lines of the bill");
  check(lines.every((l) => billable(l.fields)), 422, "Check the amounts");
  return { lines, left: ctx.left };
}
// ---------- what everybody else reads of a part ----------
// The type that a part is paid by now, or null for a basis that has no module yet.
export const typeOfPart = (g, part) => typeOf(partWays(g).get(part.id));
const dayBefore = (day) => new Date(Date.parse(day + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
// The work done in the unit of the type, up to a day.
export function progressOf(g, part, date) {
  const type = typeOfPart(g, part),
    rows = type?.progressOf(g, part, date, { only: partsOf(g).length === 1 }) ?? [],
    valuePaise = rows.reduce((n, r) => n + r.valuePaise, 0);
  return { type: type?.key ?? null, rows, valuePaise };
}
// The money value of the work of a period: what stands at its last day less what stood
// before its first day, so that two periods next to each other add up to the paisa.
export const workDoneValueOf = (g, part, from, to) =>
  progressOf(g, part, to).valuePaise - progressOf(g, part, dayBefore(from)).valuePaise;
// What the next bill would take of a part, and what a gate holds, as common lines.
export function eligibleLines(g, rules, part, { to, exceptId, kept }) {
  const type = typeOfPart(g, part);
  if (!type) return [];
  const ctx = contextOf(g, rules, {}, { to, exceptId, kept }),
    made = type.lines(ctx, type.collect(ctx));
  return [...made, ...carriedLines(ctx, collectCarried(ctx), made)]
    .filter((l) => (l.fields.part_id ?? part.id) === part.id)
    .map((l) => commonLine(g, typeOfKind(l.fields.item_kind), l));
}
// The tables of a part for a printed bill. A type may bring its own layout.
export function reportTables(g, rules, part, period) {
  const type = typeOfPart(g, part),
    lines = eligibleLines(g, rules, part, period).filter((l) => !l.held);
  return (
    type?.reportTables?.(g, part, lines) ?? [
      {
        key: type?.key ?? "NONE",
        title: part.name,
        columns: ["code", "description", "uom", "qtyTh", "rateX4", "weightBp", "pctDoneBp", "prevPaise", "thisPaise", "cumPaise"],
        rows: lines,
      },
    ]
  );
}
