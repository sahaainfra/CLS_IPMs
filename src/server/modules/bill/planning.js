// What the billing types share when they make their lines (ERP-146): the parts of the
// contract and how each one is paid, the gates and holds of a line, and what the bills
// before it have. billLines.js puts the lines of all types together.
import { holdSources } from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { eligibility, holdSourceOf } from "./gates.js";
import { textOf } from "./service.js";
import { billingTypes, typeOf, typeOfBasis, typeOfKind } from "./types/adapter.js";
// The states in which the lines of a bill are taken.
export const taken = "('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED')";
const json = JSON.stringify,
  parse = JSON.parse;
export const twice = (list) => new Set(list).size !== list.length;
// ---------- the parts of the contract ----------
// In the order in which the contract names them. The number of a part never changes, also
// when another one goes: it stands in the numbers of its bills.
export const partsOf = (g) =>
  g.s
    .all("SELECT * FROM proj_payment_parts WHERE company_id=? AND project_id=? ORDER BY rowid", g.s.c, g.projectId)
    .map((p, i) => ({ ...p, prefix: "P" + (i + 1) }))
    .filter((p) => !p.deleted_at);
// The types of the lines that the bills have of each part.
function billedTypes(g, exceptId = "") {
  const out = new Map(partsOf(g).map((p) => [p.id, new Set()])),
    note = (part, kind) => typeOfKind(kind) && out.get(part)?.add(typeOfKind(kind).key);
  for (const r of g.s.all(
    `SELECT coalesce(i.part_id,p.id) part,i.item_kind kind FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
     LEFT JOIN proj_payment_stages s ON s.id=i.stage_id LEFT JOIN proj_payment_parts p ON p.company_id=i.company_id AND p.project_id=i.project_id AND p.name=s.part AND p.deleted_at IS NULL
     WHERE i.company_id=? AND i.project_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>? AND b.state IN ${taken} GROUP BY 1,2`,
    g.s.c,
    g.projectId,
    exceptId,
  ))
    note(r.part, r.kind);
  return out;
}
// The parts that the ledger of certified bills has a stage of, by their name.
const claimedParts = (g) =>
  new Set(
    g.s
      .all(
        "SELECT DISTINCT s.part FROM bill_client_lines l JOIN proj_payment_stages s ON s.id=l.stage_id WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL",
        g.s.c,
        g.projectId,
      )
      .map((r) => r.part),
  );
// How a part is paid: as the bills before it were, or as the contract says before the
// first one. Work that was billed by its quantity is never claimed as a stage as well.
export function partWays(g, exceptId = "") {
  const billed = billedTypes(g, exceptId),
    claimed = claimedParts(g),
    order = ["STAGE", ...billingTypes().map((t) => t.key)];
  return new Map(
    partsOf(g).map((p) => {
      const kinds = billed.get(p.id);
      return [
        p.id,
        order.find((k) => kinds.has(k)) ?? (claimed.has(p.name) ? "STAGE" : (typeOfBasis(p.basis)?.key ?? null)),
      ];
    }),
  );
}
// What a bill, a draft or the ledger has of a part, a held line too. Its type does not
// change any more. In a contract of one part a line that names no part is of that part.
export function partHasBills(g, part) {
  const only = +(partsOf(g).length === 1);
  return (
    !!g.s.one(
      `SELECT 1 FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id LEFT JOIN proj_payment_stages s ON s.id=i.stage_id
       WHERE i.company_id=? AND i.project_id=? AND (i.part_id=? OR i.part_id IS NULL AND (s.part=? OR ?)) AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state IN ${taken}`,
      g.s.c,
      g.projectId,
      part.id,
      part.name,
      only,
    ) ||
    claimedParts(g).has(part.name) ||
    !!g.s.one(
      "SELECT 1 FROM bill_client_lines WHERE company_id=? AND project_id=? AND (part_id=? OR ?) AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      part.id,
      only,
    )
  );
}
// ---------- the book ----------
// The measurements of a line. One that goes over the limit of its item stands in two lines,
// with its two parts (ERP-137).
export const entriesOf = (g, itemId) =>
  g.s
    .all(
      "SELECT * FROM bill_mb_entries WHERE company_id=? AND (item_id=? OR beyond_item_id=?) AND deleted_at IS NULL",
      g.s.c,
      itemId,
      itemId,
    )
    .map((e) =>
      e.beyond_item_id === itemId
        ? { ...e, over: true, quantity_milli: e.beyond_milli }
        : { ...e, quantity_milli: e.quantity_milli - (e.beyond_milli ?? 0) },
    );
// A line lets its measurements go. The two parts of one come together again when no line
// has either of them.
export function freeEntries(g, itemId) {
  for (const { id, over } of entriesOf(g, itemId)) {
    const e = g.s.find("bill_mb_entries", id),
      alone = over ? !e.item_id : !e.beyond_item_id;
    g.s.save("bill_mb_entries", { ...(over ? { beyond_item_id: null } : { item_id: null }), ...(alone && { beyond_milli: null }) }, e);
  }
}
// Puts a measurement, or the part of it that lies past the limit, into a line.
export const takeEntry = (g, itemId, e, gates) =>
  g.s.save(
    "bill_mb_entries",
    {
      ...(e.over ? { beyond_item_id: itemId, beyond_milli: e.quantity_milli } : { item_id: itemId }),
      eligibility_json: JSON.stringify(gates),
    },
    g.s.find("bill_mb_entries", e.id),
  );
export const photosIn = (e) => parse(e.photo_ids_json);
// The gates of a line that stands for several entries: of each gate the worst answer.
const order = ["HELD", "NOT_CHECKED", "ELIGIBLE", "NOT_NEEDED"];
export const merged = (lists) =>
  lists[0].map((x, i) =>
    lists
      .map((l) => l[i])
      .reduce((a, b) => (order.indexOf(b.word) < order.indexOf(a.word) ? b : a), x),
  );
// ---------- gates and holds ----------
// A hold that a person places: the source, its number and the reason in words.
export function readHold(h) {
  check(Object.hasOwn(holdSources, h?.source ?? ""), 422, "Choose what holds the line");
  return {
    gate: h.source,
    id: null,
    no: textOf(h.no, "Name the record", { most: 60 }),
    reason: textOf(h.reason, "Give a reason", { needed: true, most: 300 }),
  };
}
// The first gate that holds a line, under the source that a bill knows.
export const heldBy = (gates, released = new Set()) =>
  gates
    .filter((x) => x.word === "HELD")
    .map((x) => ({ ...x, gate: holdSourceOf(x.gate) }))
    .find((x) => !released.has(x.gate));
// The common gates of a line, and after them the ones of its own type.
export const gatesOfLine = (g, opt, type, line) => [...eligibility(g, opt, line), ...type.gatesOf(g, opt, line)];
// What a line answers to its gates and its hold: the record of Quality first, then the
// hold that a person placed on the same item in this draft.
export function withGates({ g, rules, kept }, typeKey, line) {
  const gates = gatesOfLine(g, rules.opt, typeOf(typeKey), line),
    placed = stillOpen(g, kept.get(keyOf(line)));
  return {
    ...line,
    gates,
    hold: line.hold ?? heldBy(gates) ?? placed ?? line.deferred ?? null,
  };
}
// A hold that a person placed for an NCR ends when that NCR is closed.
const stillOpen = (g, hold) =>
  hold?.gate === "NCR" &&
  hold.no &&
  g.s.one(
    "SELECT 1 FROM qa_ncrs WHERE company_id=? AND project_id=? AND reference=? AND status IN ('CLOSED','CONCESSION_APPROVED') AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    hold.no,
  )
    ? null
    : hold;
const keyOf = (line) =>
  line.fields.carried_id ?? line.fields.stage_id ?? line.fields.milestone_id ?? line.fields.boq_line_id ?? "code:" + line.code;
// A saved line of a bill as the gates read it.
export function lineOfItem(g, item) {
  const type = typeOfKind(item.item_kind) ?? typeOf("BOQ");
  return {
    entries: entriesOf(g, item.id),
    code: item.item_code,
    wbsCode: item.wbs_code,
    billId: item.bill_id,
    ...type.recordOf(g, item),
  };
}
export const gatesOfItem = (g, opt, item) =>
  gatesOfLine(g, opt, typeOfKind(item.item_kind) ?? typeOf("BOQ"), lineOfItem(g, item));
export const jsonList = (values) => json([...new Set(values.filter(Boolean))]);
