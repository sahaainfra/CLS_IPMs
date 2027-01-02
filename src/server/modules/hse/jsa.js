// The job safety analysis of a task: filled from the work desk with its place, WBS code,
// drawings, the hazards of the HIRA and the crew, completed by the supervisor, released by
// the Safety Engineer (and the Safety Manager for work of high risk), and read to the crew.
import { randomUUID } from "node:crypto";
import { jsaCreate, jsaType, riskCreate, riskFlag, riskView } from "../../../shared/hse.js";
import { briefWays } from "../../../shared/hseRisk.js";
import { attachDrawingRefs, shownRefs } from "../engg/drawingRefs.js";
import { listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { atPart } from "../qa/contractRules.js";
import { activityOf, may, offlineFacts, orderItemOf, photosOf, wbsOf } from "../site/service.js";
import { openItem } from "../site/workItems.js";
import { atomic, instant } from "../updates/store.js";
import { hiraOf, permitNeeds } from "./needs.js";
import { isHighRisk } from "./permitTypes.js";
import { ownDraft, page } from "./risk.js";
import { firmName, hseRecord, hseScope, linkPaper, nextNumber, oneOf, partyOf } from "./service.js";
import { faultsOf, papersOf, workersOf } from "./workers.js";
export const jsas = "hse_jsa",
  crews = "hse_jsa_crew";
// A released JSA that covers this work: of the item, or else of the same activity or WBS
// code. The newest counts.
export const jsaFor = (g, { workItemId, activityId, wbsCode }) =>
  g.s.one(
    `SELECT * FROM hse_jsa WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL
       AND ((work_item_id IS NOT NULL AND work_item_id=?) OR (activity_id IS NOT NULL AND activity_id=?) OR (work_item_id IS NULL AND activity_id IS NULL AND wbs_code=?))
     ORDER BY coalesce(work_item_id,'')<>? ,approved_at DESC,id LIMIT 1`,
    g.s.c,
    g.projectId,
    workItemId ?? "",
    activityId ?? "",
    wbsCode ?? "",
    workItemId ?? "",
  ) ?? null;
// ---------- the work that it is for ----------
function workOf(g, b) {
  const { item } = b.workItemId ? openItem(g.deps, g.actor, b.workItemId) : {};
  check(!item || item.project_id === g.projectId, 404, "Record not found");
  const activity = activityOf(g, b.activityId ?? item?.activity_id),
    order = item?.work_order_item_id ? orderItemOf(g, item.work_order_item_id)?.order : null,
    work = { item, activityId: activity?.id, wbsCode: wbsOf(g, b.wbsCode ?? item?.wbs_code ?? activity?.wbs_code) },
    base = hiraOf(g, work);
  check(work.wbsCode, 422, "Check the WBS code");
  check(base, 422, "Approve the HIRA of this activity first");
  return { ...work, activity, base, firm: partyOf(g, { workOrderId: order?.id }).firm, types: permitNeeds(g, work).types };
}
const singular = (trade) => trade.trim().toLowerCase().replace(/s$/, "");
// The crew of the work: what the last daily labour says, and the workers of that party.
// Picked are the people of the last permit or JSA of the same work, or else those of the
// trade that the daily labour names, as many as it counted.
// asked: also those whom the last permit refused; the form of a permit says why again.
export function crewOfWork(g, { item, activityId, firm, asked = false }) {
  const labour = g.s
      .all(
        `SELECT d.day,l.trade,l.headcount,l.foreman_name FROM site_daily_labour_lines l JOIN site_daily_labour d ON d.id=l.labour_id AND d.deleted_at IS NULL
         WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND l.headcount>0 AND d.day<=?
           AND CASE WHEN ? IS NULL THEN l.category IN ('OWN_GANG','HIRED') AND (? IS NULL OR l.foreman_name=?) ELSE l.subcontractor_id=? END
         ORDER BY d.day DESC,l.position LIMIT 20`,
        g.s.c,
        g.projectId,
        g.day,
        firm?.id ?? null,
        item?.foreman_name ?? null,
        item?.foreman_name ?? null,
        firm?.id ?? null,
      )
      .filter((x, _, all) => x.day === all[0].day)
      .map((x) => ({ day: x.day, trade: x.trade, count: x.headcount, foreman: x.foreman_name })),
    people = g.s.all(
      `SELECT * FROM hse_workers WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL AND coalesce(subcontractor_id,'')=? ORDER BY code LIMIT 300`,
      g.s.c,
      g.projectId,
      firm?.id ?? "",
    ),
    before = new Set(
      g.s
        .all(
          `SELECT worker_id FROM hse_permit_workers WHERE company_id=? AND (state='NAMED' OR ?) AND deleted_at IS NULL AND permit_id=(
             SELECT id FROM hse_permits WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND (work_item_id=? OR (activity_id IS NOT NULL AND activity_id=?)) ORDER BY valid_from DESC,id LIMIT 1)`,
          g.s.c,
          Number(asked),
          g.s.c,
          g.projectId,
          item?.id ?? "",
          activityId ?? "",
        )
        .map((x) => x.worker_id),
    ),
    left = new Map(labour.map((x) => [singular(x.trade), x.count])),
    byTrade = (w) => {
      const n = left.get(singular(w.trade)) ?? 0;
      left.set(singular(w.trade), n - 1);
      return n > 0;
    };
  return {
    labour,
    people: people.map((w) => ({ row: w, picked: before.size ? before.has(w.id) : byTrade(w) })),
  };
}
const workerShown = (w, faults) => ({
  id: w.id,
  code: w.code,
  name: w.name,
  trade: w.trade,
  words: faults.get(w.id).map((x) => x.words),
});
// The methods of the project that are in force, those of this part of the work first.
const methodsFor = (g, wbsCode) =>
  g.s
    .all(
      "SELECT id,reference,revision,title,wbs_code FROM qa_method_statements WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY reference LIMIT 200",
      g.s.c,
      g.projectId,
    )
    .map((m) => ({ id: m.id, reference: m.reference, revision: m.revision, title: m.title, here: !!m.wbs_code && atPart(m.wbs_code, wbsCode) }))
    .sort((a, b) => Number(b.here) - Number(a.here));
const ownRefs = (item) =>
  item ? JSON.parse(item.drawing_refs_json).map(({ drawingId, revisionId }) => ({ drawingId, revisionId })) : undefined;
const hazardSteps = (base) =>
  JSON.parse(base.hazards_json).map((h) => ({ step: h.hazard, controls: h.controls, own: false }));
// The filled form, with nothing saved.
export function jsaDraft(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, jsaCreate, riskFlag),
    work = workOf(g, q),
    { labour, people } = crewOfWork(g, work),
    rows = people.map((p) => p.row),
    faults = faultsOf(g, rows, null, g.day);
  return {
    projectId: g.projectId,
    workItemId: work.item?.id ?? null,
    workItem: work.item?.reference ?? null,
    title: work.item?.title ?? work.activity?.title ?? null,
    location: work.item?.location ?? null,
    wbsCode: work.wbsCode,
    activity: work.activity ? { code: work.activity.code, title: work.activity.title } : null,
    party: firmName(g, work.firm?.id),
    hira: { reference: work.base.reference, title: work.base.title },
    types: work.types,
    highRisk: work.types.some((code) => isHighRisk(g, code)),
    steps: hazardSteps(work.base),
    drawings: shownRefs({ deps, actor, projectId: g.projectId, refs: JSON.parse(work.item?.drawing_refs_json ?? "[]") }),
    methods: methodsFor(g, work.wbsCode),
    labour,
    crew: people.map((p) => ({ ...workerShown(p.row, faults), picked: p.picked })).sort((a, b) => Number(b.picked) - Number(a.picked)),
  };
}
// The open work of the project that a JSA can be made for, and whether its HIRA is there.
export function jsaWork(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, jsaCreate, riskFlag),
    search = "%" + String(q.search ?? "").slice(0, 80).replace(/[\\%_]/g, "\\$&") + "%";
  return {
    rows: g.s
      .all(
        `SELECT * FROM site_work_items WHERE company_id=? AND project_id=? AND kind IN ('PLAN','TASK') AND wbs_code IS NOT NULL AND state NOT IN ('CLOSED','REJECTED') AND deleted_at IS NULL
           AND (title LIKE ? ESCAPE '\\' OR reference LIKE ? ESCAPE '\\') ORDER BY due_on,reference LIMIT 50`,
        g.s.c,
        g.projectId,
        search,
        search,
      )
      .filter((item) => {
        try {
          return !!openItem(deps, actor, item.id);
        } catch (e) {
          // The work of somebody else is not in the list of a supervisor.
          if (e.status === 404 || e.status === 403) return false;
          throw e;
        }
      })
      .map((item) => {
        const needs = permitNeeds(g, { item });
        return {
          id: item.id,
          reference: item.reference,
          title: item.title,
          location: item.location,
          dueOn: item.due_on,
          hira: needs.hira,
          types: needs.types,
        };
      }),
  };
}
// ---------- making it ----------
const ownSteps = (b) =>
  listOf(b.steps, "Check the steps", 60).map((x) => ({
    step: textOf(x?.step, "Check the steps", { needed: true, most: 300 }),
    controls: textOf(x?.controls, "Write what is done against each hazard", { needed: true, most: 500 }),
    own: true,
  }));
function fieldsOf(g, b, work, id, reference, fresh) {
  const { item, activity, base } = work,
    location = textOf(b.location ?? item?.location, "Name the place", { needed: true }),
    method = b.methodStatementId ? g.s.find("qa_method_statements", String(b.methodStatementId)) : null;
  check(!b.methodStatementId || (method?.project_id === g.projectId && method.state === "APPROVED"), 422, "Choose an approved method statement");
  return {
    hira_id: base.id,
    title: textOf(b.title ?? item?.title ?? activity?.title, "Write the title", { needed: true }),
    location,
    activity_id: activity?.id ?? null,
    wbs_code: work.wbsCode,
    work_item_id: item?.id ?? null,
    method_statement_id: method?.id ?? null,
    steps_json: JSON.stringify([...hazardSteps(base), ...ownSteps(b)]),
    drawing_refs_json: JSON.stringify(
      attachDrawingRefs({
        deps: g.deps,
        actor: g.actor,
        projectId: g.projectId,
        work: { wbsCode: work.wbsCode, activityId: activity?.id, locationId: location },
        refs: b.drawingRefs ?? ownRefs(item),
        removed: b.removedDrawings,
        source: { module: "hse", docType: jsaType, docId: id, docNo: reference, fresh },
      }),
    ),
    high_risk: Number(work.types.some((code) => isHighRisk(g, code))),
  };
}
const crewRows = (g, id) =>
  g.s.all("SELECT * FROM hse_jsa_crew WHERE company_id=? AND jsa_id=? AND deleted_at IS NULL", g.s.c, id);
function nameCrew(g, id, ids) {
  const before = crewRows(g, id),
    wanted = new Set(ids.length ? workersOf(g, ids).map((w) => w.id) : []);
  for (const row of before.filter((x) => !wanted.has(x.worker_id))) g.s.save(crews, { deleted_at: instant(g.deps) }, row);
  for (const worker of wanted)
    if (!before.some((x) => x.worker_id === worker)) g.s.save(crews, { project_id: g.projectId, jsa_id: id, worker_id: worker });
}
export function createJsa(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, jsaCreate, riskFlag),
    work = workOf(g, b),
    ids = b.workerIds
      ? listOf(b.workerIds, "Name the workers", 300)
      : work.item
        ? crewOfWork(g, work)
            .people.filter((p) => p.picked)
            .map((p) => p.row.id)
        : [];
  return atomic(deps.db, () => {
    const id = randomUUID(),
      reference = nextNumber(g, "JSA", key);
    g.s.save(jsas, { project_id: g.projectId, reference, ...fieldsOf(g, b, work, id, reference, true) }, null, id);
    nameCrew(g, id, ids);
    return page(g, jsas, id);
  });
}
export function updateJsa(deps, { actor, params, body: b }) {
  const { row, ...g } = ownDraft(deps, actor, jsas, params?.id, b),
    work = workOf(g, { workItemId: row.work_item_id, activityId: row.activity_id, wbsCode: row.wbs_code });
  return atomic(deps.db, () => {
    g.s.save(
      jsas,
      fieldsOf(g, { ...b, drawingRefs: b.drawingRefs ?? JSON.parse(row.drawing_refs_json) }, work, row.id, row.reference, false),
      row,
    );
    if (b.workerIds) nameCrew(g, row.id, listOf(b.workerIds, "Name the workers", 300));
    return page(g, jsas, row.id);
  });
}
// ---------- reading ----------
export function jsaExtra(g, row) {
  const crew = g.s.all(
      `SELECT w.*,c.briefed_at,c.how FROM hse_jsa_crew c JOIN hse_workers w ON w.id=c.worker_id WHERE c.company_id=? AND c.jsa_id=? AND c.deleted_at IS NULL ORDER BY w.code`,
      g.s.c,
      row.id,
    ),
    faults = faultsOf(g, crew, null, g.day, papersOf(g, crew.map((w) => w.id))),
    base = g.s.find("hse_hira", row.hira_id),
    item = row.work_item_id && g.s.find("site_work_items", row.work_item_id),
    activity = row.activity_id && g.s.find("plan_activities", row.activity_id),
    method = row.method_statement_id && g.s.find("qa_method_statements", row.method_statement_id);
  return {
    // A newer revision of the HIRA may name other hazards than these steps.
    hira: { id: base.id, reference: base.reference, revision: base.revision, title: base.title, replaced: base.state === "REPLACED" },
    workItem: item ? { id: item.id, reference: item.reference } : null,
    activity: activity ? { code: activity.code, title: activity.title } : null,
    method: method ? { id: method.id, reference: method.reference, revision: method.revision, title: method.title } : null,
    permitTypes: JSON.parse(base.permit_types_json),
    drawings: shownRefs({ deps: g.deps, actor: g.actor, projectId: row.project_id, refs: JSON.parse(row.drawing_refs_json) }),
    crew: crew.map((w) => ({ ...workerShown(w, faults), briefedAt: w.briefed_at, how: w.how })),
    signed: crew.filter((w) => w.briefed_at).length,
    canBrief: row.state === "APPROVED" && (may(g, jsaCreate) || may(g, riskCreate)),
  };
}
// ---------- the crew is briefed ----------
// Each step that was explained, and each worker who said so with the own card or a
// signature. It adds to what is there, so that two phones and a late entry lose nothing.
export function briefCrew(deps, { actor, params, body: b }) {
  const { row, ...g } = hseRecord(deps, actor, jsas, params?.id, riskView, riskFlag),
    late = offlineFacts(g, b?.offline),
    at = late.entered_offline ? late.made_at : instant(deps),
    steps = JSON.parse(row.steps_json),
    told = new Set(JSON.parse(row.briefed_json)),
    asked = listOf(b?.crew, "Name the workers", 300),
    signed = photosOf(g, b?.photoIds);
  check(may(g, jsaCreate) || may(g, riskCreate), 403, "Safety access denied");
  check(row.state === "APPROVED", 409, "The crew is briefed on a released JSA");
  for (const n of listOf(b?.steps, "Check the steps", 120)) {
    check(Number.isInteger(n) && n >= 0 && n < steps.length, 422, "Check the steps");
    told.add(n);
  }
  check(!asked.length || told.size === steps.length, 422, "Explain and tick every step first");
  const known = asked.length
      ? g.s.all(
          "SELECT id,code FROM hse_workers WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL AND code IN (SELECT value FROM json_each(?))",
          g.s.c,
          g.projectId,
          JSON.stringify(asked.map((x) => String(x?.code))),
        )
      : [],
    list = asked.map((x) => {
      const worker = known.find((w) => w.code === x?.code),
        how = oneOf(x?.how, briefWays, "The worker confirms by card or signature"),
        file = how === "SIGN" ? signed[x.signature] : null;
      check(worker, 422, `This card is not known here: ${x?.code}`);
      check(how !== "SIGN" || (file && valid(file)), 422, worker.code + ": the worker signs first");
      return { worker, how, file };
    });
  check(new Set(list.map((x) => x.worker.id)).size === list.length, 422, "Name each worker once");
  return atomic(deps.db, () => {
    g.s.save(jsas, { briefed_json: JSON.stringify([...told].sort((a, z) => a - z)) }, row);
    const rows = crewRows(g, row.id);
    for (const { worker, how, file } of list) {
      const old = rows.find((x) => x.worker_id === worker.id) ?? null;
      if (old?.briefed_at) continue;
      const id = g.s.save(crews, { project_id: g.projectId, jsa_id: row.id, worker_id: worker.id, briefed_at: at, how, signature_file_id: file }, old);
      if (file) linkPaper(g, crews, old?.id ?? id, file, "SIGNATURE");
    }
    return page(g, jsas, row.id);
  });
}
export const routes = [
  ["get", "/hse/jsa-work", jsaCreate, jsaWork],
  ["get", "/hse/jsa-draft", jsaCreate, jsaDraft],
  ["post", "/hse/jsa", jsaCreate, createJsa, 201],
  ["put", "/hse/jsa/:id", jsaCreate, updateJsa],
  ["post", "/hse/jsa/:id/brief", riskView, briefCrew],
];
