// BOQ item rate: a part is paid by the approved quantity of its items at the rate of the
// contract. The approved entries of the measurement book are its work.
import { check } from "../../../eng/validators.js";
import { own } from "../../../proj/provision.js";
import { beyondRate, statementOf, withinLimit } from "../../beyond.js";
import { priced, shareOf, sum } from "../../calc.js";
import { entriesOf, jsonList, merged, photosIn, taken, twice, withGates } from "../../planning.js";
import { listOf } from "../../service.js";
const json = JSON.stringify;
// What earlier bills took of an item, as certified where the client decided.
// The key is the item of the BOQ, the extra item, or the code for a bill from before the
// ERP. What was billed past the limit, or as the balance of a rate, is counted by itself. A
// bill of a later period never counts: a revision of November does not read the draft of
// December.
export function earlierOf(g, { boqLineId, code, extraItemId, rule }, { id, to, reference }) {
  return g.s.one(
    `SELECT coalesce(sum(coalesce(i.certified_milli,i.this_milli)),0) milli,coalesce(sum(coalesce(i.certified_paise,i.amount_paise)),0) paise
     FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
     WHERE i.company_id=? AND i.project_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>? AND b.state IN ${taken}
      AND (b.period_to<? OR b.period_to=? AND (? IS NULL OR b.reference<?))
      AND CASE WHEN i.rate_rule IN ('BEYOND','BALANCE') THEN i.rate_rule ELSE '' END=?
      AND CASE WHEN ? IS NOT NULL THEN i.extra_item_id=? WHEN ? IS NOT NULL THEN i.boq_line_id=? ELSE i.boq_line_id IS NULL AND i.item_kind='BOQ' AND i.item_code=? END`,
    g.s.c,
    g.projectId,
    id ?? "",
    to,
    to,
    reference ?? null,
    reference ?? null,
    ["BEYOND", "BALANCE"].includes(rule) ? rule : "",
    extraItemId ?? null,
    extraItemId ?? null,
    boqLineId ?? null,
    boqLineId ?? null,
    code ?? null,
  );
}
// The entries that no other bill has, or has only up to the limit (ERP-137).
const openEntries = (g, to, exceptId) =>
  g.s.all(
    `SELECT e.*,(e.item_id IS NULL OR i.bill_id=?) main_free,(e.beyond_milli IS NOT NULL AND (e.beyond_item_id IS NULL OR x.bill_id=?)) over_free
     FROM bill_mb_entries e LEFT JOIN bill_client_bill_items i ON i.id=e.item_id LEFT JOIN bill_client_bill_items x ON x.id=e.beyond_item_id
     WHERE e.company_id=? AND e.project_id=? AND e.state='APPROVED' AND e.stage_id IS NULL AND e.measured_on<=? AND (main_free OR over_free) AND e.deleted_at IS NULL ORDER BY e.item_code,e.measured_on,e.reference`,
    exceptId ?? "",
    exceptId ?? "",
    g.s.c,
    g.projectId,
    to,
  );
const idOf = (e) => (e.over ? "over:" : "") + e.id;
// Each measurement on its side of the limit. One that goes over it is two pieces; the
// second one is marked `over`. A part that a bill has keeps its size.
function pieces(g, entries) {
  const limits = new Map(),
    within = (e) => {
      if (!e.boq_line_id || e.extra_item_id) return e.quantity_milli;
      if (!limits.has(e.boq_line_id)) limits.set(e.boq_line_id, withinLimit(g, e.boq_line_id));
      return limits.get(e.boq_line_id).get(e.id) ?? e.quantity_milli;
    };
  return entries.flatMap(({ main_free: main, over_free: over, ...e }) => {
    const all = e.quantity_milli,
      most = e.beyond_milli != null && !(main && over) ? all - e.beyond_milli : within(e);
    if (most <= 0) return main ? [{ ...e, beyond: true }] : [];
    return [
      ...(main ? [{ ...e, beyond: false, quantity_milli: most }] : []),
      ...(most < all && (over || (main && e.beyond_milli == null)) ? [{ ...e, beyond: true, over: true, quantity_milli: all - most }] : []),
    ];
  });
}
// Everything up to the last day of the period that no bill has.
function collect({ g, to, exceptId, parts, off, mine, leave, wayOf }) {
  const only = parts.length === 1 ? parts[0] : null;
  for (const x of waitingExtras(g))
    if (mine(x.part_id ?? only?.id ?? null))
      leave("Held: extra item not approved", { id: x.id, code: x.reference, name: x.description, amountPaise: x.amount_paise });
  return pieces(g, openEntries(g, to, exceptId)).filter((e) => {
    const of = e.part_id ?? only?.id ?? null,
      amountPaise = e.rate_paise ? priced(e.quantity_milli, e.rate_paise) : null,
      row = { id: idOf(e), code: e.item_code, name: e.description, amountPaise };
    if (!mine(of)) return false;
    if (!e.rate_paise) return leave("This item has no rate in the contract", row);
    if (!e.extra_item_id && wayOf(of)?.ownsPart) return leave(wayOf(of).ownsPart, row);
    if (off.has(idOf(e))) return leave("Left out of this bill", row);
    return true;
  });
}
// An extra item that waits for the client and that nobody has measured yet. Measured
// work of it stands in the bill as a held line.
const waitingExtras = (g) =>
  g.s.all(
    `SELECT x.* FROM bill_extra_items x WHERE x.company_id=? AND x.project_id=? AND x.kind<>'CHANGE_OF_SCOPE' AND x.state IN ('DRAFT','SUBMITTED','RETURNED','WITH_CLIENT') AND x.deleted_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM bill_mb_entries e WHERE e.extra_item_id=x.id AND e.state='APPROVED' AND e.deleted_at IS NULL) ORDER BY x.reference`,
    g.s.c,
    g.projectId,
  );
// The entries that a person chose by hand.
function chosen({ g, body, to }) {
  const ids = listOf(body.mbEntryIds, "Choose the measurements", 500);
  check(!twice(ids), 409, "This measurement is in a bill already");
  return pieces(
    g,
    ids.map((id) => {
      const e = own(g, "bill_mb_entries", id),
        main_free = !e.item_id,
        over_free = e.beyond_milli != null && !e.beyond_item_id;
      check(!e.stage_id, 422, "A stage is claimed as a stage");
      check(e.state === "APPROVED", 422, "Only an approved measurement is billed");
      check(e.measured_on <= to, 422, "This measurement is after the period of the bill");
      check(main_free || over_free, 409, "This measurement is in a bill already");
      check(e.rate_paise, 422, "This item has no rate in the contract");
      return { ...e, main_free, over_free };
    }),
  );
}
const noShare = "The contract gives no share for an extra item before its approval";
// The rate that a piece is paid at, and the rule that it follows. An extra item has the
// rate that the client approved; before that the share of ours that the contract allows on
// account. Past the limit it is the rate of the accepted statement.
function rateOf({ g, rules }, e, extra) {
  if (extra)
    return extra.state === "APPROVED"
      ? { rate: extra.approved_rate_paise ?? extra.rate_paise }
      : rules.opt("extra_on_account")
        ? rules.terms.extraOnAccountBp
          ? { rate: shareOf(extra.rate_paise, rules.terms.extraOnAccountBp), rule: "ON_ACCOUNT" }
          : { rate: e.rate_paise, hold: { gate: "EXTRA_NOT_APPROVED", id: extra.id, no: extra.reference, reason: noShare } }
        : { rate: e.rate_paise };
  return e.beyond
    ? { rate: beyondRate(statementOf(g, { boqLineId: e.boq_line_id, code: e.item_code }), e.rate_paise), rule: "BEYOND" }
    : { rate: e.rate_paise };
}
// One line for each item, rate and part; what a gate holds stands in a line of its own,
// so the rest of the item is not held with it.
function lines(ctx, entries) {
  const { g, at, exceptId } = ctx,
    each = entries.map((e) => {
      const extra = e.extra_item_id && g.s.find("bill_extra_items", e.extra_item_id),
        { rate, rule = null, hold = null } = rateOf(ctx, e, extra),
        line = {
          entries: [e], code: e.item_code, wbsCode: e.wbs_code, extra, beyond: e.beyond, billId: exceptId, hold, deferred: ctx.carried.hold(e.id),
          fields: { boq_line_id: e.boq_line_id },
        };
      return { e, rate, rule, ...withGates(ctx, "BOQ", line) };
    }),
    groups = Map.groupBy(each, ({ e, rate, rule, hold }) =>
      json([e.boq_line_id ?? e.item_code, e.extra_item_id, rate, rule, e.part_id, hold && [hold.gate, hold.no ?? null]]),
    ),
    seen = new Map(),
    made = [...groups.values()]
      .sort((a, b) => Number(!!a[0].hold) - Number(!!b[0].hold))
      .map((group) => {
        const [{ e, extra, hold, rate, rule }] = group,
          list = group.map((x) => x.e),
          milli = sum(list, "quantity_milli"),
          of = { boqLineId: e.boq_line_id, code: e.item_code, extraItemId: e.extra_item_id, rule },
          // A second line of the same item goes on where the first one ends.
          before = seen.get(keyOf(of)) ?? earlierOf(g, of, at),
          amount = priced(milli, rate);
        if (!hold) seen.set(keyOf(of), { milli: before.milli + milli, paise: before.paise + amount });
        return {
          entries: list,
          code: e.item_code,
          wbsCode: e.wbs_code,
          extra,
          beyond: e.beyond,
          hold,
          gates: merged(group.map((x) => x.gates)),
          fields: {
            item_kind: e.extra_item_id ? "EXTRA" : "BOQ",
            rate_rule: rule,
            part_id: e.part_id,
            boq_line_id: e.boq_line_id,
            extra_item_id: e.extra_item_id,
            item_code: e.item_code,
            description: e.description,
            unit: e.unit,
            rate_paise: rate,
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
  return [...made, ...balances(ctx)];
}
const keyOf = (x) => [x.extraItemId ?? x.boqLineId ?? "code:" + x.code, ["BEYOND", "BALANCE"].includes(x.rule) ? x.rule : ""].join("|");
// What was paid on account of an extra item at less than the client then approved: the
// same quantity at the difference of the two rates, once.
function balances(ctx) {
  const { g, mine, exceptId, at } = ctx,
    rows = g.s.all(
      `SELECT x.id,i.part_id,i.rate_paise,sum(coalesce(i.certified_milli,i.this_milli)) milli FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id JOIN bill_extra_items x ON x.id=i.extra_item_id AND x.state='APPROVED'
       WHERE i.company_id=? AND i.project_id=? AND i.rate_rule='ON_ACCOUNT' AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>? AND b.state IN ${taken}
        AND NOT EXISTS(SELECT 1 FROM bill_client_bill_items d JOIN bill_bills y ON y.id=d.bill_id WHERE d.extra_item_id=x.id AND d.rate_rule='BALANCE' AND d.held=0 AND d.deleted_at IS NULL AND y.deleted_at IS NULL AND y.id<>? AND y.state IN ${taken})
       GROUP BY 1,2,3 ORDER BY x.reference`,
      g.s.c,
      g.projectId,
      exceptId ?? "",
      exceptId ?? "",
    );
  return rows.flatMap((r) => {
    const extra = g.s.find("bill_extra_items", r.id),
      rate = (extra.approved_rate_paise ?? extra.rate_paise) - r.rate_paise;
    if (rate <= 0 || r.milli <= 0 || !mine(r.part_id)) return [];
    const before = earlierOf(g, { extraItemId: r.id, rule: "BALANCE" }, at);
    return [
      withGates(ctx, "BOQ", {
        entries: [],
        code: extra.reference,
        wbsCode: extra.wbs_code,
        extra,
        beyond: false,
        fields: {
          item_kind: "EXTRA",
          rate_rule: "BALANCE",
          part_id: r.part_id,
          boq_line_id: null,
          extra_item_id: r.id,
          item_code: extra.reference,
          description: extra.description,
          unit: extra.unit,
          rate_paise: rate,
          previous_milli: before.milli,
          this_milli: r.milli,
          cumulative_milli: before.milli + r.milli,
          previous_paise: before.paise,
          amount_paise: priced(r.milli, rate),
          wbs_code: extra.wbs_code,
          photo_ids_json: "[]",
        },
      }),
    ];
  });
}
// What was billed before, read again when the bill leaves. `seen` goes through the bill.
function refresh(g, i, { at, seen }) {
  const of = { boqLineId: i.boq_line_id, code: i.item_code, extraItemId: i.extra_item_id, rule: i.rate_rule },
    before = seen.get(keyOf(of)) ?? earlierOf(g, of, at);
  if (!i.held) seen.set(keyOf(of), { milli: before.milli + i.this_milli, paise: before.paise + i.amount_paise });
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
  if (f.rate_rule) return {};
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
  again: (g, items) => [...new Set(items.flatMap((i) => entriesOf(g, i.id).map((e) => e.id)))],
  masterOf,
  progressOf,
  collect,
  chosen,
  lines,
  refresh,
  worthOf,
  recordOf: (g, item) => ({
    extra: item.extra_item_id && g.s.find("bill_extra_items", item.extra_item_id),
    beyond: item.rate_rule === "BEYOND",
  }),
  ledgerLine: (i) => ({
    kind: "RA",
    boqLineId: i.boq_line_id,
    certifiedMilli: i.certified_milli,
    amountPaise: i.certified_paise,
  }),
};
