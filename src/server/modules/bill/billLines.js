// The lines of a bill (ERP-134). The server collects them: every approved measurement
// that no bill has, every achieved stage and milestone, each in the part of the contract
// that is billed that way. The preview and the draft come from the same plan, so a page
// never shows another bill than the one that is saved.
import { holdSources } from "../../../shared/bill.js";
import { bases as billingBases } from "../../../client/modules/proj/billingBasis.js";
import { check } from "../eng/validators.js";
import { own, rows } from "../proj/provision.js";
import { priced, shareOf, sum } from "./calc.js";
import { carriedForward } from "./carried.js";
import { eligibility, holdSourceOf } from "./gates.js";
import { dayOf, listOf, textOf, whole } from "./service.js";
// The states in which the lines of a bill are taken.
const taken = "('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED')",
  json = JSON.stringify,
  parse = JSON.parse,
  twice = (list) => new Set(list).size !== list.length;
export function periodOf(g, b) {
  const from = dayOf(b.periodFrom, "Check the period", { needed: true }),
    to = dayOf(b.periodTo, "Check the period", { needed: true });
  check(from <= to, 422, "Check the period");
  return { period_from: from, period_to: to };
}
// ---------- the parts of the contract ----------
// In the order in which the contract names them. The number of a part never changes, also
// when another one goes: it stands in the numbers of its bills.
export const partsOf = (g) =>
  g.s
    .all("SELECT * FROM proj_payment_parts WHERE company_id=? AND project_id=? ORDER BY rowid", g.s.c, g.projectId)
    .map((p, i) => ({ ...p, prefix: "P" + (i + 1) }))
    .filter((p) => !p.deleted_at);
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
// How a part is paid: as the bills before it were, or as the contract says before the
// first one. Work that was billed by its quantity is never claimed as a stage as well.
const basisKinds = {
  [billingBases.BOQ]: "BOQ",
  [billingBases.STAGE]: "STAGE",
  [billingBases.MILESTONE]: "MILESTONE",
  [billingBases.AREA]: "AREA",
};
export function partWays(g, exceptId = "") {
  const billed = g.s.all(
      `SELECT coalesce(i.part_id,p.id) part,CASE WHEN i.item_kind='EXTRA' THEN 'BOQ' ELSE i.item_kind END kind FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
       LEFT JOIN proj_payment_stages s ON s.id=i.stage_id LEFT JOIN proj_payment_parts p ON p.company_id=i.company_id AND p.project_id=i.project_id AND p.name=s.part AND p.deleted_at IS NULL
       WHERE i.company_id=? AND i.project_id=? AND i.held=0 AND i.item_kind IN ('BOQ','EXTRA','STAGE','MILESTONE') AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>? AND b.state IN ${taken} GROUP BY 1,2`,
      g.s.c,
      g.projectId,
      exceptId,
    ),
    claimed = new Set(
      g.s
        .all(
          "SELECT DISTINCT s.part FROM bill_client_lines l JOIN proj_payment_stages s ON s.id=l.stage_id WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL",
          g.s.c,
          g.projectId,
        )
        .map((r) => r.part),
    );
  return new Map(
    partsOf(g).map((p) => {
      const kinds = new Set(billed.filter((r) => r.part === p.id).map((r) => r.kind));
      return [
        p.id,
        kinds.has("STAGE") || (!kinds.size && claimed.has(p.name))
          ? "STAGE"
          : kinds.has("BOQ")
            ? "BOQ"
            : kinds.has("MILESTONE")
              ? "MILESTONE"
              : (basisKinds[p.basis] ?? "BOQ"),
      ];
    }),
  );
}
// ---------- what earlier bills took ----------
export const entriesOf = (g, itemId) =>
  g.s.all(
    "SELECT * FROM bill_mb_entries WHERE company_id=? AND item_id=? AND deleted_at IS NULL",
    g.s.c,
    itemId,
  );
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
// How much of a stage the ledger and the bills on their way have.
export function claimedOf(g, stageId, exceptId) {
  return (
    g.s.one(
      "SELECT coalesce(sum(claimed_bp),0) n FROM bill_client_lines WHERE company_id=? AND stage_id=? AND deleted_at IS NULL",
      g.s.c,
      stageId,
    ).n +
    g.s.one(
      `SELECT coalesce(sum(i.stage_pct_claimed_bp),0) n FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
       WHERE i.company_id=? AND i.stage_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>?
        AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED')`,
      g.s.c,
      stageId,
      exceptId ?? "",
    ).n
  );
}
const milestoneTaken = (g, recordId, exceptId) =>
  g.s.one(
    `SELECT coalesce(sum(coalesce(i.certified_paise,i.amount_paise)),0) n FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
     WHERE i.company_id=? AND i.milestone_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>? AND b.state IN ${taken}`,
    g.s.c,
    recordId,
    exceptId ?? "",
  ).n;
// A line of a bill that is with the client and that the client recommended at less: it
// is named in the next bill, held, until the certification says what is left of it.
function deferredStages(g) {
  const out = new Map();
  for (const c of g.s.all(
    `SELECT c.id,c.differences_json,b.reference FROM bill_certifications c JOIN bill_bills b ON b.id=c.bill_id
     WHERE c.company_id=? AND c.project_id=? AND b.state='SUBMITTED' AND c.state IN ('RECORDED','SUBMITTED') AND c.stage IN ('RECOMMENDED','CERTIFIED') AND c.deleted_at IS NULL ORDER BY c.created_at`,
    g.s.c,
    g.projectId,
  ))
    for (const d of parse(c.differences_json)) {
      const item = g.s.find("bill_client_bill_items", d.itemId);
      if (item?.stage_id)
        d.certifiedPaise
          ? out.delete(item.stage_id)
          : out.set(item.stage_id, { id: c.id, no: c.reference, reason: "The client has deferred it in an earlier bill" });
    }
  return out;
}
// ---------- the lines ----------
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
const photosIn = (e) => parse(e.photo_ids_json);
// What a line answers to its gates and its hold: the record of Quality first, then the
// hold that a person placed on the same item in this draft.
function withGates(g, opt, line, kept) {
  const gates = eligibility(g, opt, line),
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
// The approved entries of the book. One line for each item, rate and part; what a gate
// holds stands in a line of its own, so the rest of the item is not held with it.
function measuredLines(g, opt, entries, kept, at, carried) {
  const each = entries.map((e) => {
    const extra = e.extra_item_id && g.s.find("bill_extra_items", e.extra_item_id),
      line = { entries: [e], code: e.item_code, wbsCode: e.wbs_code, extra, deferred: carried.hold(e.id), fields: { boq_line_id: e.boq_line_id } };
    return { e, ...withGates(g, opt, line, kept) };
  });
  const groups = Map.groupBy(each, ({ e, hold }) =>
    json([e.boq_line_id ?? e.item_code, e.extra_item_id, e.rate_paise, e.part_id, hold && [hold.gate, hold.no ?? null]]),
  );
  const seen = new Map();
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
          drawing_refs_json: json([...new Set(list.map((x) => x.drawing_ref).filter(Boolean))]),
          photo_ids_json: json([...new Set(list.flatMap(photosIn))]),
        },
      };
    });
}
// The gates of a line that stands for several entries: of each gate the worst answer.
const order = ["HELD", "NOT_CHECKED", "ELIGIBLE", "NOT_NEEDED"];
export const merged = (lists) =>
  lists[0].map((x, i) =>
    lists
      .map((l) => l[i])
      .reduce((a, b) => (order.indexOf(b.word) < order.indexOf(a.word) ? b : a), x),
  );
const leafStages = (g) => {
  const all = rows(g.s, "proj_payment_stages", g.projectId),
    parents = new Set(all.map((x) => x.parent_code).filter(Boolean));
  return { all, leaf: (x) => x.amount_paise > 0 && !parents.has(x.code) };
};
function stageLines(g, opt, claims, kept, exceptId, carried) {
  const parts = partsOf(g),
    { leaf } = leafStages(g);
  check(!twice(claims.map((c) => c?.stageId)), 409, "This stage is in a bill already");
  return claims.map((c) => {
    const stage = own(g, "proj_payment_stages", c?.stageId);
    check(leaf(stage), 422, "Choose a stage that is paid");
    // A held line may name a stage that is still with the client in another bill.
    const before = c.hold || c.deferred ? 0 : claimedOf(g, stage.id, exceptId),
      claimed = c.claimedBp ?? (c.all ? stage.achieved_bp : 10000) - before,
      part = parts.find((p) => p.name === stage.part);
    check(before < 10000, 409, "This stage is in a bill already");
    check(
      Number.isSafeInteger(claimed) && claimed > 0 && before + claimed <= 10000,
      422,
      "Check the share of the stage",
    );
    check(stage.achieved_bp >= before + claimed, 422, "Only an achieved stage is billed");
    check(
      before + claimed === 10000 || opt("stage_part_claim"),
      422,
      "The contract pays a stage only when it is complete",
    );
    const paid = shareOf(stage.amount_paise, before),
      photos = g.s.all(
        "SELECT photo_ids_json FROM bill_mb_entries WHERE company_id=? AND stage_id=? AND state IN ('SUBMITTED','APPROVED') AND deleted_at IS NULL",
        g.s.c,
        stage.id,
      );
    return withGates(
      g,
      opt,
      {
        stage,
        code: stage.code,
        wbsCode: stage.wbs,
        hold: c.hold && readHold(c.hold),
        deferred: c.deferred ? { gate: "CLIENT_DEFERRED", ...c.deferred } : carried.hold(stage.id),
        fields: {
          item_kind: "STAGE",
          part_id: part?.id ?? null,
          stage_id: stage.id,
          item_code: stage.code,
          description: stage.name,
          previous_bp: before,
          stage_pct_claimed_bp: claimed,
          previous_paise: paid,
          amount_paise: shareOf(stage.amount_paise, before + claimed) - paid,
          wbs_code: stage.wbs || null,
          photo_ids_json: json([
            ...new Set([stage.proof_file_id, ...photos.flatMap(photosIn)].filter(Boolean)),
          ]),
        },
      },
      kept,
    );
  });
}
// The milestones of the contract that pay something by themselves (Step 11). The ones
// that only show progress, or whose money a payment stage has, are not billed.
const paidMilestones = (g) =>
  g.s.all(
    `SELECT r.id,r.reference code,r.title name,m.actual,p.amount_paise,p.share_bp,
      (SELECT f.file_id FROM core_record_files f WHERE f.company_id=m.company_id AND f.entity_type='proj_milestones' AND f.entity_id=r.id AND f.kind='MILESTONE' AND f.deleted_at IS NULL ORDER BY f.created_at DESC LIMIT 1) proof
     FROM proj_milestones m JOIN proj_records r ON r.id=m.record_id AND r.kind='MILESTONE' AND r.deleted_at IS NULL JOIN proj_milestone_payments p ON p.record_id=r.id AND p.deleted_at IS NULL
     LEFT JOIN proj_milestone_tracking t ON t.record_id=r.id AND t.deleted_at IS NULL LEFT JOIN ctr_milestones c ON c.id=t.ctr_milestone_id AND c.deleted_at IS NULL
     WHERE m.company_id=? AND m.project_id=? AND m.contractual=1 AND m.payment_linked=1 AND m.deleted_at IS NULL AND t.stage_code IS NULL AND c.billed_on IS NULL ORDER BY r.due_on,r.reference`,
    g.s.c,
    g.projectId,
  );
function milestoneLines(g, { opt, terms }, ids, kept, exceptId, carried) {
  const all = paidMilestones(g),
    owners = partsOf(g).filter((p) => p.basis === billingBases.MILESTONE);
  check(!twice(ids), 409, "This milestone is in a bill already");
  return ids.map((id) => {
    const m = all.find((x) => x.id === id);
    check(m, 422, "Choose a milestone that is paid");
    check(m.actual, 422, "Only an achieved milestone is billed");
    const whole = m.amount_paise ?? shareOf(terms.valuePaise, m.share_bp),
      before = milestoneTaken(g, id, exceptId);
    check(before < whole, 409, "This milestone is in a bill already");
    return withGates(
      g,
      opt,
      {
        milestone: m,
        code: m.code,
        wbsCode: null,
        deferred: carried.hold(id),
        fields: {
          item_kind: "MILESTONE",
          part_id: owners.length === 1 ? owners[0].id : null,
          milestone_id: id,
          item_code: m.code,
          description: m.name,
          previous_paise: before,
          amount_paise: whole - before,
          photo_ids_json: json(m.proof ? [m.proof] : []),
        },
      },
      kept,
    );
  });
}
// What the client left of an earlier line and that no record above brings back (ERP-138):
// the rest of a quantity, a rate, a line of a bill from before the ERP.
function carriedLines(g, opt, rows, kept, at) {
  return rows.map((r) => {
    const before = earlierOf(g, { boqLineId: r.boq_line_id, code: r.item_code }, at);
    return withGates(
      g,
      opt,
      {
        code: r.item_code,
        wbsCode: null,
        boqLineId: r.boq_line_id,
        extra: r.extra_item_id && g.s.find("bill_extra_items", r.extra_item_id),
        deferred: r.hold,
        fields: {
          item_kind: r.extra_item_id ? "EXTRA" : "BOQ",
          part_id: r.part_id,
          boq_line_id: r.boq_line_id,
          extra_item_id: r.extra_item_id,
          item_code: r.item_code,
          description: r.description,
          unit: r.unit,
          rate_paise: r.left_milli ? r.rate_paise : null,
          previous_milli: before.milli,
          this_milli: r.left_milli,
          cumulative_milli: before.milli + r.left_milli,
          previous_paise: before.paise,
          amount_paise: r.amount_paise,
          carried_id: r.id,
        },
      },
      kept,
    );
  });
}
// ---------- what the server collects ----------
const openEntries = (g, to, exceptId) =>
  g.s.all(
    `SELECT e.* FROM bill_mb_entries e LEFT JOIN bill_client_bill_items i ON i.id=e.item_id
     WHERE e.company_id=? AND e.project_id=? AND e.state='APPROVED' AND e.stage_id IS NULL AND e.measured_on<=? AND (e.item_id IS NULL OR i.bill_id=?) AND e.deleted_at IS NULL ORDER BY e.item_code,e.measured_on,e.reference`,
    g.s.c,
    g.projectId,
    to,
    exceptId ?? "",
  );
// Everything up to the last day of the period that no bill has. `left` says what is not
// taken and why, so that nothing is missed in silence.
function collect(g, rules, b, { to, part, exceptId, carried }) {
  const ways = partWays(g, exceptId),
    parts = partsOf(g),
    only = parts.length === 1 ? parts[0] : null,
    off = new Set(listOf(b.leaveOut ?? [], "Check the lines", 500)),
    mine = (id) => !part || id === part.id,
    left = [],
    leave = (reason, row) => !left.push({ reason, ...row });
  const entries = openEntries(g, to, exceptId).filter((e) => {
    const of = e.part_id ?? only?.id ?? null,
      amountPaise = e.rate_paise ? priced(e.quantity_milli, e.rate_paise) : null,
      row = { id: e.id, code: e.item_code, name: e.description, amountPaise };
    if (!mine(of)) return false;
    if (!e.rate_paise) return leave("This item has no rate in the contract", row);
    if (of && ways.get(of) === "STAGE") return leave("This part is paid by its stages", row);
    if (off.has(e.id)) return leave("Left out of this bill", row);
    return true;
  });
  const { all, leaf } = leafStages(g),
    deferred = deferredStages(g),
    claims = [],
    byQuantity = new Map();
  const shares = new Map(listOf(b.claims ?? [], "Check the share of the stage", 200).map((c) => [c?.stageId, c?.claimedBp]));
  for (const x of all.sort((p, q) => p.ordinal - q.ordinal)) {
    const of = parts.find((p) => p.name === x.part);
    if (!leaf(x) || !x.achieved_bp || (x.achieved_on ?? to) > to || !mine(of?.id)) continue;
    const before = claimedOf(g, x.id, exceptId),
      row = { id: x.id, code: x.code, name: x.name, amountPaise: shareOf(x.amount_paise, x.achieved_bp - Math.min(before, x.achieved_bp)) };
    if (of && ways.get(of.id) !== "STAGE") {
      if (before < x.achieved_bp) byQuantity.set(of.name, (byQuantity.get(of.name) ?? 0) + 1);
      continue;
    }
    if (before >= x.achieved_bp) {
      if (deferred.has(x.id)) claims.push({ stageId: x.id, all: true, deferred: deferred.get(x.id) });
      continue;
    }
    if (off.has(x.id)) leave("Left out of this bill", row);
    else if (x.achieved_bp < 10000 && !rules.opt("stage_part_claim"))
      leave("The contract pays a stage only when it is complete", row);
    else claims.push({ stageId: x.id, all: true, claimedBp: shares.get(x.id) });
  }
  for (const [name, count] of byQuantity)
    leave("This part is billed by its measured items, not by its stages", { code: null, name, count, amountPaise: null });
  const milestones = paidMilestones(g)
    .filter((m) => m.actual && m.actual <= to)
    .filter((m) => milestoneTaken(g, m.id, exceptId) < (m.amount_paise ?? shareOf(rules.terms.valuePaise, m.share_bp)))
    .filter(() => !part || parts.find((p) => p.id === part.id)?.basis === billingBases.MILESTONE)
    .filter((m) => !off.has(m.id) || leave("Left out of this bill", { id: m.id, code: m.code, name: m.name, amountPaise: m.amount_paise }));
  const again = carried.own.filter(
    (r) => mine(r.part_id ?? only?.id ?? null) && (!off.has(r.id) || leave("Left out of this bill", { id: r.id, code: r.item_code, name: r.description, amountPaise: r.amount_paise })),
  );
  return { entries, claims, milestones: milestones.map((m) => m.id), again, left };
}
// The entries that a person chose by hand.
const chosenEntries = (g, ids, to) => {
  const chosen = listOf(ids, "Choose the measurements", 500);
  check(!twice(chosen), 409, "This measurement is in a bill already");
  return chosen.map((id) => {
    const e = own(g, "bill_mb_entries", id);
    check(!e.stage_id, 422, "A stage is claimed as a stage");
    check(e.state === "APPROVED", 422, "Only an approved measurement is billed");
    check(e.measured_on <= to, 422, "This measurement is after the period of the bill");
    check(!e.item_id, 409, "This measurement is in a bill already");
    check(e.rate_paise, 422, "This item has no rate in the contract");
    return e;
  });
};
// A line that was carried forward, chosen by hand: a revision keeps the ones of its bill.
const chosenCarried = (carried, ids) =>
  listOf(ids ?? [], "Choose the lines", 200).map((id) => {
    const row = carried.own.find((r) => r.id === id);
    check(row, 409, "This line is in a bill already");
    return row;
  });
export const chosenByHand = (b) => ["mbEntryIds", "stages", "milestoneIds", "carriedIds"].some((k) => b[k] !== undefined);
// Every line of a bill, decided and priced, before anything is written.
// b.mbEntryIds, b.stages, b.milestoneIds: what a person chose. Without them the server
// takes everything that is eligible; b.leaveOut names what stays for a later bill and
// b.claims a smaller share of a stage. kept: the holds that a person placed before.
export function planLines(g, rules, b, { to, part = null, exceptId, kept = new Map() }) {
  const byHand = chosenByHand(b),
    carried = carriedForward(g, exceptId),
    x = byHand
      ? {
          entries: chosenEntries(g, b.mbEntryIds, to),
          claims: listOf(b.stages, "Choose the stages", 200).map((c) => ({ stageId: c?.stageId, claimedBp: c?.claimedBp, hold: c?.hold })),
          milestones: listOf(b.milestoneIds, "Choose the milestones", 100),
          again: chosenCarried(carried, b.carriedIds),
          left: [],
        }
      : collect(g, rules, b, { to, part, exceptId, carried }),
    ways = byHand ? partWays(g, exceptId) : null,
    at = { id: exceptId, to, reference: exceptId && g.s.find("bill_bills", exceptId)?.reference },
    lines = [
      ...stageLines(g, rules.opt, x.claims, kept, exceptId, carried),
      ...measuredLines(g, rules.opt, x.entries, kept, at, carried),
      ...milestoneLines(g, rules, x.milestones, kept, exceptId, carried),
      ...carriedLines(g, rules.opt, x.again, kept, at),
    ];
  for (const { fields: f } of byHand ? lines : []) {
    check(!part || f.part_id === part.id, 422, "Choose the lines of this part");
    // The same work is not paid by its quantity and as a stage.
    check(
      f.item_kind !== "STAGE" || !f.part_id || ways.get(f.part_id) === "STAGE",
      422,
      "This part is billed by its measured items, not by its stages",
    );
  }
  check(lines.every((l) => whole(l.fields.amount_paise, 1)), 422, "Check the amounts");
  return { lines, left: x.left };
}
// A saved line of a bill as the gates read it.
export function lineOfItem(g, item) {
  const proof = item.milestone_id && parse(item.photo_ids_json)[0];
  return {
    entries: entriesOf(g, item.id),
    code: item.item_code,
    wbsCode: item.wbs_code,
    stage: item.stage_id && g.s.find("proj_payment_stages", item.stage_id),
    extra: item.extra_item_id && g.s.find("bill_extra_items", item.extra_item_id),
    milestone: item.milestone_id && { id: item.milestone_id, proof: proof ?? null },
  };
}
