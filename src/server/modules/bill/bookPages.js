// The measurement book as its pages read it: the list with the state of every gate, one
// entry with the site measurements behind it, and what the next bill may take.
import { clientCheckRecord, entryStates, lineWord, siteSource } from "../../../shared/billBook.js";
import { measureCreate, measureFlag as flag, measureType, measureView } from "../../../shared/bill.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { outsideKind } from "../proj/outsideBoq.js";
import { photosOf as shownPhotos } from "../site/desk.js";
import { sum } from "./calc.js";
import { checksOf, checkView, valueOf } from "./clientChecks.js";
import { sourcesOf } from "./lineGates.js";
import { shown } from "./measurements.js";
import { contractRules } from "./options.js";
import { billScope, recordScope, textOf } from "./service.js";
import { entries, gatesOf, monthOf, refsShown, sourceView } from "./siteBook.js";
const billOf = (g, e) =>
  e.item_id
    ? g.s.one(
        "SELECT b.id,b.reference,b.state,i.held FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE i.id=?",
        e.item_id,
      )
    : null;
function view(g, rules, e) {
  const gates = gatesOf(g, rules, e),
    bill = billOf(g, e);
  return {
    ...shown(e),
    ratePaise: e.rate_paise,
    amountPaise: valueOf(g, e),
    wbsCode: e.wbs_code,
    stage: !!e.stage_id,
    source: e.source_type === siteSource ? "SITE" : e.source === "EARLIER" ? "EARLIER" : "OWN",
    drawings: refsShown(g, JSON.parse(e.drawing_refs_json)),
    drawingRef: e.drawing_ref,
    photoIds: JSON.parse(e.photo_ids_json),
    sentBack: e.sent_back,
    bill: bill && { reference: bill.reference, state: bill.state, held: !!bill.held },
    gates,
    word: lineWord(gates),
  };
}
export function listEntries(deps, { actor, query: q = {} }) {
  const g = billScope(deps, actor, q.projectId, measureView, flag),
    time = monthOf(g, q),
    rules = contractRules(g),
    size = Number(q.size ?? 20),
    page = Number(q.page ?? 1),
    words = textOf(q.q || undefined, "Check the search", { most: 80 })?.toLowerCase() ?? null;
  check(!q.state || Object.hasOwn(entryStates, q.state), 422, "Check the filter");
  check([size, page].every((n) => Number.isSafeInteger(n) && n > 0) && size <= 100, 422, "Check the page");
  const where = `WHERE e.company_id=? AND e.project_id=? AND e.measured_on BETWEEN ? AND ? AND e.deleted_at IS NULL
      AND (? IS NULL OR instr(lower(e.reference||' '||coalesce(e.item_code,'')||' '||e.description||' '||coalesce(e.place,'')),?)>0)`,
    args = [g.s.c, g.projectId, time.from, time.to, words, words],
    counts = Object.fromEntries(
      g.s.all(`SELECT e.state,count(*) n FROM bill_mb_entries e ${where} GROUP BY e.state`, ...args).map((x) => [x.state, x.n]),
    ),
    // What was taken back is only shown when it is asked for.
    state = q.state || null,
    total = state
      ? (counts[state] ?? 0)
      : sum(Object.entries(counts).filter(([k]) => k !== "WITHDRAWN").map(([, n]) => ({ amountPaise: n }))),
    list = g.s.all(
      `SELECT e.* FROM bill_mb_entries e ${where} AND CASE WHEN ? IS NULL THEN e.state<>'WITHDRAWN' ELSE e.state=? END
       ORDER BY CASE e.state WHEN 'DRAFT' THEN 0 WHEN 'SUBMITTED' THEN 1 ELSE 2 END,e.measured_on DESC,e.reference DESC LIMIT ? OFFSET ?`,
      ...args,
      state,
      state,
      size,
      (page - 1) * size,
    );
  return {
    ...time,
    projectId: g.projectId,
    today: g.day,
    page,
    size,
    total,
    counts,
    rows: list.map((e) => view(g, rules, e)),
    can: {
      make: can(actor, measureCreate, { projectId: g.projectId }),
      check: can(actor, clientCheckRecord, { projectId: g.projectId }),
    },
  };
}
export function getEntry(deps, { actor, params }) {
  const { row, ...g } = recordScope(deps, actor, entries, params?.id, measureView, flag),
    rules = contractRules(g),
    rows = sourcesOf(g, [row.id]).map((r) => ({
      ...r,
      ...g.s.one(
        "SELECT a.code activity_code,a.title activity_title,(SELECT p.name FROM ctr_subcontractors f JOIN mdm_catalog p ON p.id=f.partner_id WHERE f.id=?) party FROM plan_activities a WHERE a.id=?",
        r.subcontractor_id,
        r.activity_id,
      ),
    })),
    checks = checksOf(g, [row.id]).get(row.id) ?? [],
    page = view(g, rules, row),
    mine = row.created_by === actor.userId && row.state === "DRAFT" && can(actor, measureCreate, { projectId: g.projectId });
  return {
    ...page,
    projectId: g.projectId,
    today: g.day,
    docType: measureType,
    book: row.book,
    pageNo: row.page_no,
    lineNo: row.line_no,
    maker: g.s.person(row.created_by)?.name ?? null,
    sources: rows.map(sourceView),
    sourcesMilli: sum(rows, "quantity_milli"),
    photos: shownPhotos(g, page.photoIds),
    checks: checks.map((c) => checkView(g, c)),
    can: {
      submit: mine,
      withdraw: mine,
      check: row.state === "APPROVED" && can(actor, clientCheckRecord, { projectId: g.projectId }),
    },
  };
}
// Every line of the period that no bill has, with the word of each gate. The preview of
// a bill (ERP-134) starts from here. Nothing here is certified work.
export function getEligibility(deps, { actor, query: q = {} }) {
  const g = billScope(deps, actor, q.projectId, measureView, flag),
    time = monthOf(g, q),
    rules = contractRules(g),
    list = g.s
      .all(
        "SELECT * FROM bill_mb_entries WHERE company_id=? AND project_id=? AND item_id IS NULL AND state IN ('DRAFT','SUBMITTED','APPROVED') AND measured_on BETWEEN ? AND ? AND deleted_at IS NULL ORDER BY measured_on,reference LIMIT 500",
        g.s.c,
        g.projectId,
        time.from,
        time.to,
      )
      .map((e) => view(g, rules, e)),
    total = (word) => sum(list.filter((x) => x.state === "APPROVED" && x.word === word));
  return {
    ...time,
    projectId: g.projectId,
    rows: list,
    eligiblePaise: total("ELIGIBLE"),
    heldPaise: total("HELD"),
    uncheckedPaise: total("NOT_CHECKED"),
    waiting: list.filter((x) => x.state !== "APPROVED").length,
  };
}
// ---------- the form of an entry that the site did not measure ----------
export function getForm(deps, { actor, query: q = {} }) {
  const g = billScope(deps, actor, q.projectId, measureCreate, flag),
    boq = g.s.all(
      `SELECT b.id,b.unit,b.quantity_milli,coalesce(b.item_code,w.code) code,coalesce(b.item_title,w.name) title FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.state='APPROVED' AND r.deleted_at IS NULL LEFT JOIN proj_wbs w ON w.id=b.wbs_id
       WHERE b.company_id=? AND b.project_id=? AND r.kind<>? AND b.deleted_at IS NULL ORDER BY code LIMIT 1000`,
      g.s.c,
      g.projectId,
      outsideKind,
    );
  check(!q.stageId || valid(q.stageId), 422, "Check the stage");
  return {
    projectId: g.projectId,
    today: g.day,
    items: boq.map((x) => ({ id: x.id, code: x.code, title: x.title, unit: x.unit })),
    stages: g.s
      .all(
        `SELECT p.id,p.code,p.name,p.achieved_bp FROM proj_payment_stages p WHERE p.company_id=? AND p.project_id=? AND p.achieved_bp>0 AND p.amount_paise>0 AND p.deleted_at IS NULL
          AND NOT EXISTS(SELECT 1 FROM bill_mb_entries e WHERE e.stage_id=p.id AND e.state<>'WITHDRAWN' AND e.deleted_at IS NULL)
          AND NOT EXISTS(SELECT 1 FROM bill_client_lines c WHERE c.stage_id=p.id AND c.deleted_at IS NULL)
          AND NOT EXISTS(SELECT 1 FROM proj_payment_stages c WHERE c.company_id=p.company_id AND c.project_id=p.project_id AND c.parent_code=p.code AND c.deleted_at IS NULL) ORDER BY p.ordinal,p.code`,
        g.s.c,
        g.projectId,
      )
      .map((x) => ({ id: x.id, code: x.code, title: x.name, achievedBp: x.achieved_bp })),
  };
}
export const routes = [
  ["get", "/bill/mb-entries", measureView, listEntries],
  ["get", "/bill/mb-entries/eligibility", measureView, getEligibility],
  ["get", "/bill/mb-entries/form", measureCreate, getForm],
  ["get", "/bill/mb-entries/:id", measureView, getEntry],
];
