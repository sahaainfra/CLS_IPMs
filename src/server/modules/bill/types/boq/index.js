// BOQ item rate: a part is paid by the approved quantity of its items at the rate of the
// contract. The approved entries of the measurement book are its work.
import { check } from "../../../eng/validators.js";
import { own } from "../../../proj/provision.js";
import { priced, sum } from "../../calc.js";
import { entriesOf, jsonList, merged, photosIn, taken, twice, withGates } from "../../planning.js";
import { listOf } from "../../service.js";
const json = JSON.stringify;
// What earlier bills took of an item, as certified where the client decided.
// The key is the item of the BOQ, or its code for a bill from before the ERP. A bill of a
// later period never counts: a revision of November does not read the draft of December.
export function earlierOf(g, { boqLineId, code }, { id, to, reference }) {
  return g.s.one(
    `SELECT coalesce(sum(coalesce(i.certified_milli,i.this_milli)),0) milli,coalesce(sum(coalesce(i.certified_paise,i.amount_paise)),0) paise
     FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
     WHERE i.company_id=? AND i.project_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>? AND b.state IN ${taken}
      AND (b.period_to<? OR b.period_to=? AND (? IS NULL OR b.reference<?))
      AND CASE WHEN ? IS NOT NULL THEN i.boq_line_id=? ELSE i.boq_line_id IS NULL AND i.item_kind='BOQ' AND i.item_code=? END`,
    g.s.c,
    g.projectId,
    id ?? "",
    to,
    to,
    reference ?? null,
    reference ?? null,
    boqLineId ?? null,
    boqLineId ?? null,
    code ?? null,
  );
}
const openEntries = (g, to, exceptId) =>
  g.s.all(
    `SELECT e.* FROM bill_mb_entries e LEFT JOIN bill_client_bill_items i ON i.id=e.item_id
     WHERE e.company_id=? AND e.project_id=? AND e.state='APPROVED' AND e.stage_id IS NULL AND e.measured_on<=? AND (e.item_id IS NULL OR i.bill_id=?) AND e.deleted_at IS NULL ORDER BY e.item_code,e.measured_on,e.reference`,
    g.s.c,
    g.projectId,
    to,
    exceptId ?? "",
  );
// Everything up to the last day of the period that no bill has.
function collect({ g, to, exceptId, parts, off, mine, leave, wayOf }) {
  const only = parts.length === 1 ? parts[0] : null;
  return openEntries(g, to, exceptId).filter((e) => {
    const of = e.part_id ?? only?.id ?? null,
      amountPaise = e.rate_paise ? priced(e.quantity_milli, e.rate_paise) : null,
      row = { id: e.id, code: e.item_code, name: e.description, amountPaise };
    if (!mine(of)) return false;
    if (!e.rate_paise) return leave("This item has no rate in the contract", row);
    if (wayOf(of)?.ownsPart) return leave(wayOf(of).ownsPart, row);
    if (off.has(e.id)) return leave("Left out of this bill", row);
    return true;
  });
}
// The entries that a person chose by hand.
function chosen({ g, body, to }) {
  const ids = listOf(body.mbEntryIds, "Choose the measurements", 500);
  check(!twice(ids), 409, "This measurement is in a bill already");
  return ids.map((id) => {
    const e = own(g, "bill_mb_entries", id);
    check(!e.stage_id, 422, "A stage is claimed as a stage");
    check(e.state === "APPROVED", 422, "Only an approved measurement is billed");
    check(e.measured_on <= to, 422, "This measurement is after the period of the bill");
    check(!e.item_id, 409, "This measurement is in a bill already");
    check(e.rate_paise, 422, "This item has no rate in the contract");
    return e;
  });
}
// One line for each item, rate and part; what a gate holds stands in a line of its own,
// so the rest of the item is not held with it.
function lines(ctx, entries) {
  const { g, at } = ctx,
    each = entries.map((e) => {
      const extra = e.extra_item_id && g.s.find("bill_extra_items", e.extra_item_id),
        line = { entries: [e], code: e.item_code, wbsCode: e.wbs_code, extra, fields: { boq_line_id: e.boq_line_id } };
      return { e, ...withGates(ctx, "BOQ", line) };
    }),
    groups = Map.groupBy(each, ({ e, hold }) =>
      json([e.boq_line_id ?? e.item_code, e.extra_item_id, e.rate_paise, e.part_id, hold && [hold.gate, hold.no ?? null]]),
    ),
    seen = new Map();
  return [...groups.values()]
    .sort((a, b) => Number(!!a[0].hold) - Number(!!b[0].hold))
    .map((group) => {
      const [{ e, extra, hold }] = group,
        list = group.map((x) => x.e),
        milli = sum(list, "quantity_milli"),
        id = e.boq_line_id ?? "code:" + e.item_code,
        // A second line of the same item goes on where the first one ends.
        before = seen.get(id) ?? earlierOf(g, { boqLineId: e.boq_line_id, code: e.item_code }, at),
        amount = priced(milli, e.rate_paise);
      if (!hold) seen.set(id, { milli: before.milli + milli, paise: before.paise + amount });
      return {
        entries: list,
        code: e.item_code,
        wbsCode: e.wbs_code,
        extra,
        hold,
        gates: merged(group.map((x) => x.gates)),
        fields: {
          item_kind: e.extra_item_id ? "EXTRA" : "BOQ",
          part_id: e.part_id,
          boq_line_id: e.boq_line_id,
          extra_item_id: e.extra_item_id,
          item_code: e.item_code,
          description: e.description,
          unit: e.unit,
          rate_paise: e.rate_paise,
          previous_milli: before.milli,
          this_milli: milli,
          cumulative_milli: before.milli + milli,
          previous_paise: before.paise,
          amount_paise: amount,
          wbs_code: e.wbs_code,
          drawing_refs_json: jsonList(list.map((x) => x.drawing_ref)),
          photo_ids_json: jsonList(list.flatMap(photosIn)),
        },
      };
    });
}
// What was billed before, read again when the bill leaves. `seen` goes through the bill.
function refresh(g, i, { at, seen }) {
  const item = i.boq_line_id ?? "code:" + i.item_code,
    before = seen.get(item) ?? earlierOf(g, { boqLineId: i.boq_line_id, code: i.item_code }, at);
  if (!i.held) seen.set(item, { milli: before.milli + i.this_milli, paise: before.paise + i.amount_paise });
  return before.milli === i.previous_milli && before.paise === i.previous_paise
    ? null
    : {
        previous_milli: before.milli,
        cumulative_milli: before.milli + i.this_milli,
        previous_paise: before.paise,
        cumulative_paise: before.paise + i.amount_paise,
      };
}
// The approved BOQ of the project. Which item belongs to which part comes with the
// module of this type (ERP-147); until then the part shows the BOQ it is paid by.
function masterOf(g, part) {
  const version = g.s.one(
      "SELECT r.* FROM proj_records r WHERE r.company_id=? AND r.project_id=? AND r.kind='VERSION' AND r.state='APPROVED' AND r.deleted_at IS NULL ORDER BY r.created_at DESC,r.rowid DESC LIMIT 1",
      g.s.c,
      g.projectId,
    ),
    rows = version
      ? g.s.all(
          `SELECT b.quantity_milli,b.rate_paise,b.unit,coalesce(b.item_code,w.code) code,coalesce(b.item_title,w.name) title FROM proj_boq_lines b LEFT JOIN proj_wbs w ON w.id=b.wbs_id
           WHERE b.company_id=? AND b.record_id=? AND b.deleted_at IS NULL ORDER BY b.rowid`,
          g.s.c,
          version.id,
        )
      : [];
  return {
    kind: "BOQ",
    name: version?.reference ?? null,
    valuePaise: part.amount_paise,
    count: rows.length,
    lines: rows.map((r) => ({
      code: r.code,
      description: r.title,
      uom: r.unit,
      rateX4: r.rate_paise * 100,
      qtyTh: r.quantity_milli,
      valuePaise: priced(r.quantity_milli, r.rate_paise),
      weightBp: null,
    })),
  };
}
// The approved quantity of every item up to a day, at its rate. A draft, a quantity of
// the plan or a measurement of the site that is not in the book never counts.
function progressOf(g, part, date, { only }) {
  const rows = g.s.all(
    `SELECT coalesce(boq_line_id,item_code) item,item_code code,unit,rate_paise,sum(quantity_milli) milli FROM bill_mb_entries
     WHERE company_id=? AND project_id=? AND state='APPROVED' AND stage_id IS NULL AND rate_paise>0 AND measured_on<=? AND (part_id=? OR part_id IS NULL AND ?) AND deleted_at IS NULL
     GROUP BY 1,2,3,4 ORDER BY code,rate_paise`,
    g.s.c,
    g.projectId,
    date,
    part.id,
    +only,
  );
  return rows.map((r) => ({
    code: r.code,
    uom: r.unit,
    qtyTh: r.milli,
    pctDoneBp: null,
    valuePaise: priced(r.milli, r.rate_paise),
  }));
}
function worthOf(g, { fields: f }) {
  const line = f.boq_line_id && g.s.find("proj_boq_lines", f.boq_line_id);
  return { contractValuePaise: line ? priced(line.quantity_milli, f.rate_paise) : null };
}
export const boq = {
  key: "BOQ",
  label: "BOQ item rate",
  basis: "BOQ item rate",
  word: "BOQ",
  flag: "ff.bill.p2214",
  prompts: ["ERP-130", "ERP-133", "ERP-134", "ERP-146"],
  // The kinds of a line that this type makes, and the kind of a bill that has only them.
  kinds: ["BOQ", "EXTRA"],
  billKind: "RA",
  // Where a request names what a person chose, and the same of the lines of a bill.
  picks: "mbEntryIds",
  again: (g, items) => items.flatMap((i) => entriesOf(g, i.id).map((e) => e.id)),
  masterOf,
  progressOf,
  collect,
  chosen,
  lines,
  refresh,
  worthOf,
  recordOf: (g, item) => ({ extra: item.extra_item_id && g.s.find("bill_extra_items", item.extra_item_id) }),
  ledgerLine: (i) => ({
    kind: "RA",
    boqLineId: i.boq_line_id,
    certifiedMilli: i.certified_milli,
    amountPaise: i.certified_paise,
  }),
};
