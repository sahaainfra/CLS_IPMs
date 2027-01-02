// The client's measurement book from the measurements of the site (ERP-133). One
// entry for each BOQ line, place and drawing: the approved rows of the site are added
// up, and each row stands in one entry only. Nobody types a quantity again. What a
// subcontractor is certified for is never read here.
import { siteSource } from "../../../shared/billBook.js";
import {
  measureCreate,
  measureFlag as flag,
  measurePath,
  measureType,
  measureView,
} from "../../../shared/bill.js";
import { can } from "../../platform/authz/index.js";
import {
  attachDrawingRefs,
  refStates,
  registerDrawingUseSource,
  shownRefs,
} from "../engg/drawingRefs.js";
import { check, valid } from "../eng/validators.js";
import { outsideKind } from "../proj/outsideBoq.js";
import { photosOf as shownPhotos } from "../site/desk.js";
import { rowHolds } from "../site/measures.js";
import { placeKey } from "../qa/service.js";
import { atomic, instant } from "../updates/store.js";
import { priced, sum } from "./calc.js";
import { gatesOfLine } from "./planning.js";
import { contractRules } from "./options.js";
import {
  billScope,
  dayOf,
  listOf,
  nextNumber,
  online,
  recordScope,
} from "./service.js";
import { partOfLine } from "./types/boq/items.js";
import { typeOf } from "./types/index.js";
export const entries = "bill_mb_entries";
const sources = "bill_mb_sources",
  json = JSON.stringify,
  parse = JSON.parse;
// "2026-12", or a first and a last day. Nothing named: the month of today.
export function monthOf(g, q = {}) {
  const month = q.period || (!q.from && !q.to ? g.day.slice(0, 7) : null);
  if (month) {
    check(/^\d{4}-(0[1-9]|1[0-2])$/.test(month), 422, "Check the period");
    const [y, m] = month.split("-").map(Number);
    return {
      period: month,
      from: month + "-01",
      to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
    };
  }
  const from = dayOf(q.from, "Check the period", { needed: true }),
    to = dayOf(q.to, "Check the period", { needed: true });
  check(from <= to, 422, "Check the period");
  return { period: null, from, to };
}
// ---------- the rows of the site ----------
const siteRows = (g, where, ...args) =>
  g.s.all(
    `SELECT m.*,h.reference sheet_no,h.approved_at,a.code activity_code,a.title activity_title,p.name party,i.source item_source,i.source_id item_source_id,
      (SELECT e.reference FROM bill_mb_sources x JOIN bill_mb_entries e ON e.id=x.entry_id WHERE x.company_id=m.company_id AND x.source_type='SITE_MEASUREMENT' AND x.source_id=m.id AND x.deleted_at IS NULL) used_in
     FROM site_daily_measures m JOIN site_daily_measure_sheets h ON h.id=m.sheet_id AND h.state='APPROVED' AND h.deleted_at IS NULL
     LEFT JOIN plan_activities a ON a.id=m.activity_id LEFT JOIN ctr_subcontractors f ON f.id=m.subcontractor_id LEFT JOIN mdm_catalog p ON p.id=f.partner_id LEFT JOIN site_work_items i ON i.id=m.work_item_id
     WHERE m.company_id=? AND m.project_id=? AND m.state='APPROVED' AND m.quantity_milli>0 AND m.deleted_at IS NULL AND ${where} ORDER BY m.day,h.reference,m.rowid`,
    g.s.c,
    g.projectId,
    ...args,
  );
// The item of the contract that a row was measured for.
const boqOf = (g, id) =>
  g.s.one(
    `SELECT b.id,b.unit,b.quantity_milli,b.rate_paise,coalesce(b.item_code,w.code) code,coalesce(b.item_title,w.name) title,coalesce(b.wbs_code,w.code) wbs,r.state,r.kind FROM proj_boq_lines b
     JOIN proj_records r ON r.id=b.record_id LEFT JOIN proj_wbs w ON w.id=b.wbs_id WHERE b.company_id=? AND b.project_id=? AND b.id=? AND b.deleted_at IS NULL`,
    g.s.c,
    g.projectId,
    id,
  );
// The drawings of a row: the same drawings, whatever revision was used that day.
const drawingsOf = (row) => parse(row.drawing_refs_json);
const groupKey = (row) =>
  json([
    row.boq_line_id,
    placeKey(row.location),
    drawingsOf(row).map((d) => d.drawingId).sort(),
  ]);
// One entry that these rows would make. `stop` says why it can not be made.
function proposal(g, rows, waits) {
  const [first] = rows,
    boq = boqOf(g, first.boq_line_id),
    units = [...new Set(rows.map((r) => r.unit))],
    quantity = sum(rows, "quantity_milli"),
    waiting = rows.map((r) => waits.get(r.id)).find(Boolean),
    fits = boq && units.length === 1 && units[0] === boq.unit;
  return {
    boq,
    rows,
    quantity,
    stop:
      boq?.state !== "APPROVED"
        ? "The item is not in the approved BOQ any more"
        : boq.kind === outsideKind
          ? "This work is outside the contract"
        : !fits
          ? "The site measured in another unit than the contract"
          : waiting
            ? "Waiting for RFI"
            : null,
    amount: fits ? priced(quantity, boq.rate_paise) : null,
  };
}
function proposals(g, rows) {
  const waits = rowHolds(g, rows);
  return [...Map.groupBy(rows, groupKey).values()].map((list) => proposal(g, list, waits));
}
const partyOf = (row) => row.party ?? "Our gang";
// A row with everything that says where its quantity comes from.
export const sourceView = (row) => ({
  id: row.id,
  day: row.day,
  sheetId: row.sheet_id,
  sheetNo: row.sheet_no,
  activity: row.activity_title ? row.activity_code + " · " + row.activity_title : null,
  party: partyOf(row),
  quantityMilli: row.quantity_milli,
  unit: row.unit,
  photoIds: parse(row.proof_files),
  elements: parse(row.elements_json).map((e) => ({
    code: e.code ?? e.id,
    drawingNo: e.drawingNo ?? null,
    revision: e.revision ?? null,
  })),
  drawings: drawingsOf(row).map((d) => d.drawingNo + " Rev " + d.revision),
});
// The approved measurements that no entry has yet.
export function getSiteRows(deps, { actor, query: q = {} }) {
  const g = billScope(deps, actor, q.projectId, measureView, flag),
    time = monthOf(g, q),
    rows = siteRows(g, "m.day BETWEEN ? AND ?", time.from, time.to).filter((r) => !r.used_in),
    rules = contractRules(g),
    list = proposals(g, rows).map((x) => {
      const [r] = x.rows,
        photoIds = x.rows.flatMap((m) => parse(m.proof_files)),
        gates = gatesOfLine(g, rules.opt, typeOf("BOQ"), { rows: x.rows, boqLineId: r.boq_line_id });
      return {
        key: r.id,
        rowIds: x.rows.map((m) => m.id),
        itemCode: x.boq?.code ?? null,
        description: x.boq?.title ?? null,
        place: r.location,
        wbsCode: r.wbs_code,
        unit: r.unit,
        contractUnit: x.boq?.unit ?? null,
        quantityMilli: x.quantity,
        ratePaise: x.boq?.rate_paise ?? null,
        amountPaise: x.amount,
        from: r.day,
        to: x.rows.at(-1).day,
        parties: [...new Set(x.rows.map(partyOf))],
        photoIds,
        photos: shownPhotos(g, photoIds.slice(0, 4)),
        drawings: refsShown(g, uniqueRefs(x.rows)),
        rows: x.rows.map(sourceView),
        stop: x.stop,
        gates,
      };
    });
  return {
    ...time,
    projectId: g.projectId,
    rows: list,
    ready: list.filter((x) => !x.stop).length,
    amountPaise: sum(list.filter((x) => !x.stop)),
    stages: stagesOf(g, time.to),
    can: { make: can(actor, measureCreate, { projectId: g.projectId }) },
  };
}
const uniqueRefs = (rows) => [
  ...new Map(rows.flatMap(drawingsOf).map((d) => [d.revisionId, d])).values(),
];
export const refsShown = (g, refs) =>
  shownRefs({ deps: g.deps, actor: g.actor, projectId: g.projectId, refs });
// The approved measurements up to a day that no entry has, in short, for the preview of a
// bill: they are not in it until they stand in the book.
export function openSite(g, to) {
  const list = proposals(g, siteRows(g, "m.day<=?", to).filter((r) => !r.used_in));
  return list.map((x) => ({
    itemCode: x.boq?.code ?? null,
    description: x.boq?.title ?? null,
    place: x.rows[0].location,
    unit: x.rows[0].unit,
    quantityMilli: x.quantity,
    amountPaise: x.amount,
    stop: x.stop,
  }));
}
// ---------- making the entries ----------
// rowIds: the rows of the site that the Quantity Surveyor chose. The server groups and
// adds up again; a quantity in the request is not read.
export function fromSite(deps, { actor, body: b = {} }, key) {
  online(b);
  const g = billScope(deps, actor, b.projectId, measureCreate, flag),
    { contract } = contractRules(g),
    ids = listOf(b.rowIds, "Choose the measurements", 500);
  check(ids.length && ids.every(valid), 422, "Choose the measurements");
  check(new Set(ids).size === ids.length, 409, "This measurement is chosen twice");
  const rows = siteRows(g, "m.id IN (SELECT value FROM json_each(?))", json(ids)),
    used = rows.find((r) => r.used_in);
  check(rows.length === ids.length, 422, "Only approved measurements of this project can be used");
  check(!used, 409, "Already in MB entry " + used?.used_in);
  const made = proposals(g, rows),
    stopped = made.find((x) => x.stop);
  check(!stopped, 422, stopped?.stop + ": " + (stopped?.boq?.code ?? stopped?.rows[0].location));
  return atomic(deps.db, () => {
    const out = made.map((x, n) => {
      const [first] = x.rows,
        one = (field) => {
          const all = [...new Set(x.rows.map((r) => r[field]))];
          return all.length === 1 ? all[0] : null;
        },
        reference = nextNumber(g, "BILL_MB", key + "-" + n),
        id = g.s.save(entries, {
          project_id: g.projectId,
          contract_id: contract.id,
          reference,
          boq_line_id: x.boq.id,
          part_id: partOfLine(g, x.boq.id),
          item_code: x.boq.code,
          description: x.boq.title ?? "",
          unit: x.boq.unit,
          rate_paise: x.boq.rate_paise,
          wbs_code: first.wbs_code,
          place: first.location,
          measured_on: x.rows.at(-1).day,
          template: "QTY",
          quantity_milli: x.quantity,
          activity_id: one("activity_id"),
          dpr_work_id: one("work_item_id"),
          wa_id: one("item_source") === "WORK_AUTHORISATION" ? one("item_source_id") : null,
          source_type: siteSource,
          source_ids_json: json(x.rows.map((r) => r.id)),
          photo_ids_json: json([...new Set(x.rows.flatMap((r) => parse(r.proof_files)))]),
        });
      for (const r of x.rows)
        g.s.save(sources, {
          project_id: g.projectId,
          entry_id: id,
          source_id: r.id,
          quantity_milli: r.quantity_milli,
        });
      nameDrawings(g, id, {
        wbsCode: first.wbs_code,
        activityId: one("activity_id"),
        locationId: first.location,
      }, uniqueRefs(x.rows));
      const row = g.s.find(entries, id),
        rfi = gatesOf(g, contractRules(g), row).find((y) => y.gate === "RFI");
      if (rfi?.word === "ELIGIBLE" && rfi.id) g.s.save(entries, { ir_id: rfi.id }, row);
      return { id, reference };
    });
    return { entries: out };
  });
}
// A draft whose drawing gets a new revision comes back to its maker.
registerDrawingUseSource(
  "bill",
  measureType,
  ({ s, docId }) => {
    const e = s.find(entries, docId);
    return (
      e?.state === "DRAFT" && {
        makerId: e.created_by,
        holders: [],
        revisionIds: parse(e.drawing_refs_json).map((d) => d.revisionId),
      }
    );
  },
  { name: "MB entry", link: ({ docId, projectId }) => `${measurePath}?id=${docId}&project=${projectId}` },
);
// The released revisions in force for the work, as every record names them. The drawings
// that the site measured on (`used`) come along, each in the revision of today: what was
// used on the day stays on the row of the site, and the gate compares the two.
export function nameDrawings(g, id, work, used = []) {
  const row = g.s.find(entries, id),
    states = used.length ? refStates(g.s, g.projectId, used) : new Map(),
    now = new Map(
      used.map((d) => [
        d.drawingId,
        { drawingId: d.drawingId, revisionId: states.get(d.revisionId)?.inForceId ?? d.revisionId },
      ]),
    ),
    refs = attachDrawingRefs({
      refs: [...now.values()],
      deps: g.deps,
      actor: g.actor,
      projectId: g.projectId,
      work,
      source: { module: "bill", docType: measureType, docId: id, docNo: row.reference, fresh: true },
    });
  g.s.save(
    entries,
    {
      drawing_refs_json: json(refs),
      drawing_id: refs[0]?.drawingId ?? null,
      drawing_ref:
        refs.map((d) => d.drawingNo + " Rev " + d.revision).join(", ").slice(0, 80) || row.drawing_ref,
    },
    row,
  );
}
// The gates of one entry. The stage or the item of a client's change goes with it.
export const gatesOf = (g, rules, e) =>
  gatesOfLine(g, rules.opt, typeOf(e.stage_id ? "STAGE" : "BOQ"), {
    entries: [e],
    code: e.item_code,
    wbsCode: e.wbs_code,
    stage: e.stage_id && g.s.find("proj_payment_stages", e.stage_id),
    extra: e.extra_item_id && g.s.find("bill_extra_items", e.extra_item_id),
  });
// Its maker takes a draft back. The rows of the site are free for another entry.
export function withdrawEntry(deps, r) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, entries, r.params.id, measureCreate, flag);
  check(row.state === "DRAFT", 409, "Only a draft can be taken back");
  check(row.created_by === r.actor.userId, 403, "Only its maker changes a draft");
  check(r.body?.version === row.version, 409, "Record changed");
  return atomic(deps.db, () => {
    for (const x of g.s.all(
      "SELECT * FROM bill_mb_sources WHERE company_id=? AND entry_id=? AND deleted_at IS NULL",
      g.s.c,
      row.id,
    ))
      g.s.save(sources, { deleted_at: instant(deps) }, x);
    g.s.save(entries, { state: "WITHDRAWN" }, row);
    return { id: row.id, state: "WITHDRAWN" };
  });
}
// ---------- the stages ----------
// Of a contract that pays by stages: what is achieved and not claimed yet, with its
// record in the book, and what the plan wants in this period and is not achieved.
function stagesOf(g, to) {
  const all = g.s.all(
      `SELECT p.*,(SELECT e.id FROM bill_mb_entries e WHERE e.stage_id=p.id AND e.state<>'WITHDRAWN' AND e.deleted_at IS NULL LIMIT 1) entry_id,
        EXISTS(SELECT 1 FROM bill_client_lines c WHERE c.stage_id=p.id AND c.deleted_at IS NULL) OR EXISTS(SELECT 1 FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE i.stage_id=p.id AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state IN ('IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED')) billed
       FROM proj_payment_stages p WHERE p.company_id=? AND p.project_id=? AND p.amount_paise>0 AND p.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM proj_payment_stages c WHERE c.company_id=p.company_id AND c.project_id=p.project_id AND c.parent_code=p.code AND c.deleted_at IS NULL) ORDER BY p.ordinal,p.code`,
      g.s.c,
      g.projectId,
    ),
    open = all.filter(
      (x) => x.achieved_bp && (x.achieved_on ?? to) <= to && !x.billed && !x.entry_id,
    ),
    next = all.filter((x) => !x.achieved_bp && x.target_on && x.target_on <= to);
  // What is not achieved first: it needs somebody. The form of an entry has them all.
  return [...next, ...open].slice(0, 40).map((x) => ({
    id: x.id,
    code: x.code,
    name: x.name,
    amountPaise: x.amount_paise,
    achievedBp: x.achieved_bp,
    achievedOn: x.achieved_on,
    targetOn: x.target_on,
  }));
}
export const routes = [
  ["get", "/bill/mb-entries/from-site", measureView, getSiteRows],
  ["post", "/bill/mb-entries/from-site", measureCreate, fromSite, 201],
  ["post", "/bill/mb-entries/:id/withdraw", measureCreate, withdrawEntry],
];
