// The register of the NCRs, the form that raises one, and the page of one: the work, what
// was found, what is done about it, its cost and who pays, the measured lines that it
// holds, the actions and the messages. The steps stand in ncrWork.js, the cost in
// ncrCost.js, the actions in capa.js.
import {
  closureType,
  concessionType,
  ncrCostView,
  ncrCreate,
  ncrDecide,
  ncrDone,
  ncrFlag,
  ncrLists,
  ncrOrigins,
  ncrStates,
  ncrView,
  requestApprove,
  requestView,
  serious,
  severities,
} from "../../../shared/qa.js";
import { liveNote } from "../ctr/debitSources.js";
import { check, valid } from "../eng/validators.js";
import { textOf } from "../engg/service.js";
import { pageOf } from "../inv/requisitions.js";
import { photosOf as shownPhotos } from "../site/desk.js";
import { activityOf, may, nameOf, photosOf, wbsOf } from "../site/service.js";
import { atomic, store, today } from "../updates/store.js";
import { protocolOf } from "../engg/papers.js";
import { actionsOf, actionView, openActions } from "./capa.js";
import { costPage } from "./ncrCost.js";
import { fromSource, openSources, sourceOf } from "./ncrSource.js";
import { ncrPage, ncrs, paperOf, raiseNcr, rechecks } from "./ncrWork.js";
import { optionOf } from "./options.js";
import { instanceOf, waitingWith } from "./papers.js";
import { budgetLineOf, indiaDay, qaProjects, qaRecord, qaScope } from "./service.js";
// ---------- shared by the list and the page ----------
const days = (from, to) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000)),
  found = (n) => n.found_on ?? indiaDay(n.created_at);
// The date of the closure is the last day that counts.
const daysOpen = (n, day) => days(found(n), n.closed_at ? indiaDay(n.closed_at) : day);
const reviewing = ["CLOSURE_REVIEW", "CONCESSION_REVIEW"];
// Whose work it is, by name.
function whoseOf(s, n) {
  if (["OURS", "PLANT"].includes(n.responsible_type)) {
    const plant = n.responsible_plant_id && s.find("rmc_plants", n.responsible_plant_id);
    return plant ? plant.name : null;
  }
  return s.find("mdm_catalog", n.responsible_id)?.name ?? n.responsible_id;
}
// The measured lines of Subcontracts that stand still because of these NCRs: measured, not
// dropped, and with a quantity that no live bill has. Only an open NCR holds.
const heldSql = `SELECT v.id ncr_id,l.id,m.id measurement_id,m.reference,m.state,o.reference order_no,o.id order_id,l.description,l.location,l.unit,l.rate_paise,l.part_bp,l.amount_paise,l.balance_of,
    (CASE WHEN l.correction_of IS NULL THEN 1 ELSE -1 END)*(l.quantity_milli-coalesce(u.qty,0)) left_milli,i.description item
  FROM ctr_jms_ncrs v JOIN ctr_measurement_lines l ON l.id=v.line_id JOIN ctr_measurements m ON m.id=l.measurement_id AND m.deleted_at IS NULL
  JOIN ctr_work_order_items i ON i.id=l.work_order_item_id JOIN ctr_work_orders o ON o.id=i.work_order_id
  LEFT JOIN (SELECT b.measurement_id,b.work_order_item_id,sum(abs(b.quantity_milli)) qty FROM ctr_bill_lines b JOIN ctr_bills h ON h.id=b.bill_id
    WHERE h.company_id=?1 AND h.state NOT IN ('REJECTED','CANCELLED','WITHDRAWN') AND h.deleted_at IS NULL AND b.deleted_at IS NULL GROUP BY 1,2) u ON u.measurement_id=m.id AND u.work_order_item_id=i.id
  WHERE v.company_id=?1 AND v.id IN (SELECT value FROM json_each(?2)) AND v.status NOT IN ('CLOSED','CONCESSION_APPROVED')
    AND m.state NOT IN ('REJECTED','CANCELLED','WITHDRAWN') AND l.quantity_milli>coalesce(u.qty,0)
  ORDER BY m.reference,l.position,l.id`;
const heldOf = (s, ids) => Map.groupBy(s.all(heldSql, s.c, JSON.stringify(ids)), (x) => x.ncr_id);
const heldView = (money) => (x) => ({
  id: x.id,
  measurementId: x.measurement_id,
  measurement: x.reference,
  order: x.order_no,
  description: x.description || x.item,
  location: x.location,
  unit: x.unit,
  quantityMilli: x.left_milli,
  ...(money && {
    amountPaise: x.balance_of ? x.amount_paise : Math.round((x.rate_paise * x.left_milli * x.part_bp) / 1e7),
  }),
});
// ---------- the register ----------
// GET qa/ncrs?projectId=&list=&severity=&subcontractorId=&month=&q=&page=
const lists = {
  all: "1",
  open: "n.status='OPEN'",
  rectified: "n.status='RECTIFIED'",
  review: "n.status IN ('CLOSURE_REVIEW','CONCESSION_REVIEW')",
  closed: "n.status IN ('CLOSED','CONCESSION_APPROVED')",
  // Raised by me, waiting for my decision, or with an open action of mine.
  mine: `(n.created_by=?3 OR EXISTS(SELECT 1 FROM qa_capa_actions a WHERE a.ncr_id=n.id AND a.owner_id=?3 AND a.state='OPEN' AND a.deleted_at IS NULL)
    OR EXISTS(SELECT 1 FROM wf_instances w JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL AND (t.assignee=?3 OR (t.assignee IS NULL AND EXISTS(SELECT 1 FROM json_each(?8) x WHERE json_extract(x.value,'$.code')=t.role AND coalesce(json_extract(x.value,'$.projectId'),n.project_id)=n.project_id))) WHERE w.company_id=n.company_id AND w.doc_id=n.id AND w.doc_type IN ('${closureType}','${concessionType}') AND w.deleted_at IS NULL))`,
};
export function listNcrs(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, ncrView, ncrFlag),
    s = store(deps, actor),
    day = today(deps),
    { size, skip } = pageOf({ ...q, size: q.size ?? 20 }),
    list = q.list || "all",
    search = textOf(q.q || undefined, "Check the search", { most: 100 });
  check(Object.hasOwn(ncrLists, list), 422, "Choose a list");
  check(!q.severity || Object.hasOwn(severities, q.severity), 422, "Choose the severity");
  check(!q.month || /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month), 422, "Choose a month");
  const codes = JSON.stringify(projects.map((p) => p.code)),
    args = [
      s.c,
      codes,
      actor.userId,
      search ? "%" + search.replace(/[\\%_]/g, "\\$&") + "%" : null,
      q.severity || null,
      q.subcontractorId || null,
      q.month || null,
      JSON.stringify(actor.roles.map(({ code, projectId }) => ({ code, projectId: projectId ?? null }))),
    ],
    where = `n.company_id=?1 AND n.project_id IN (SELECT value FROM json_each(?2)) AND n.deleted_at IS NULL AND ?3 IS NOT NULL AND ?8 IS NOT NULL
      AND (?4 IS NULL OR n.reference LIKE ?4 ESCAPE '\\' OR n.defect LIKE ?4 ESCAPE '\\' OR n.location LIKE ?4 ESCAPE '\\' OR n.wbs_code LIKE ?4 ESCAPE '\\')
      AND (?5 IS NULL OR upper(n.severity)=?5)
      AND (?6 IS NULL OR n.responsible_id=(SELECT partner_id FROM ctr_subcontractors WHERE id=?6 AND company_id=?1))
      AND (?7 IS NULL OR substr(coalesce(n.found_on,n.created_at),1,7)=?7)`,
    rows = s.all(
      `SELECT n.* FROM qa_ncrs n WHERE ${where} AND ${lists[list]}
       ORDER BY n.status IN ('CLOSED','CONCESSION_APPROVED'),coalesce(n.found_on,n.created_at) DESC,n.reference DESC LIMIT ?9 OFFSET ?10`,
      ...args,
      size,
      skip,
    ),
    counts = s.one(
      `SELECT ${Object.entries(lists).map(([k, sql]) => `coalesce(sum(${sql}),0) "${k}"`).join(",")} FROM qa_ncrs n WHERE ${where}`,
      ...args,
    ),
    held = heldOf(s, rows.map((n) => n.id));
  return {
    rows: rows.map((n) => {
      const g = { deps, actor, s, projectId: n.project_id, day },
        cost = may(g, ncrCostView);
      return {
        id: n.id,
        projectId: n.project_id,
        reference: n.reference,
        status: n.status,
        stateWord: ncrStates[n.status],
        severity: n.severity.toUpperCase(),
        kind: n.kind,
        defect: n.defect,
        location: n.location,
        wbsCode: n.wbs_code,
        whose: whoseOf(s, n),
        disposition: n.disposition,
        costOwner: n.cost_owner,
        ...(cost && { costPaise: n.rectification_paise }),
        foundOn: found(n),
        daysOpen: daysOpen(n, day),
        late: !ncrDone.includes(n.status) && !!n.plan_due_on && n.status === "OPEN" && n.plan_due_on < day,
        held: held.get(n.id)?.length ?? 0,
        waitingWith: reviewing.includes(n.status) ? waitingWith(g, paperOf(n), n.id) : [],
      };
    }),
    counts,
    total: counts[list],
    size,
    raiseIn: projects.map((p) => p.code).filter((projectId) => may({ actor, projectId }, ncrCreate)),
    firms: s.all(
      `SELECT DISTINCT f.id,c.name FROM qa_ncrs n JOIN ctr_subcontractors f ON f.partner_id=n.responsible_id AND f.deleted_at IS NULL JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE n.company_id=? AND n.project_id IN (SELECT value FROM json_each(?)) AND n.deleted_at IS NULL ORDER BY c.name`,
      s.c,
      codes,
    ),
    months: s
      .all(
        "SELECT DISTINCT substr(coalesce(found_on,created_at),1,7) month FROM qa_ncrs WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY 1 DESC LIMIT 24",
        s.c,
        codes,
      )
      .map((x) => x.month),
  };
}
// ---------- the form ----------
// GET qa/ncrs/draft?projectId=&originKind=&originId= : nothing is saved.
export function draftNcr(deps, { actor, query: q = {} }) {
  const g = qaScope(deps, actor, q.projectId, ncrCreate, ncrFlag),
    source = q.originId ? fromSource(g, q) : null;
  return {
    sources: openSources(g),
    source: source && {
      ...source.view,
      defect: source.fields.defect ?? null,
      location: source.fields.location,
      wbsCode: source.fields.wbs_code ?? null,
      drawings: JSON.parse(source.fields.drawing_refs_json ?? "[]"),
      severity: source.fields.severity,
      kindOf: source.fields.kind,
    },
    works: g.s.all(
      `SELECT i.id,i.description,o.reference "order",c.name firm FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL
       JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL ORDER BY o.reference,i.position`,
      g.s.c,
      g.projectId,
    ),
    // The places that the inspection plans of the project know.
    places: g.s.all(
      `SELECT p.wbs_code wbsCode,p.activity_id activityId,min(p.location) location,w.name wbsName FROM qa_planned_points p
       LEFT JOIN proj_wbs w ON w.company_id=p.company_id AND w.project_id=p.project_id AND w.code=p.wbs_code AND w.deleted_at IS NULL
       WHERE p.company_id=? AND p.project_id=? AND p.deleted_at IS NULL GROUP BY p.wbs_code,p.location_key,p.activity_id ORDER BY max(p.updated_at) DESC LIMIT 200`,
      g.s.c,
      g.projectId,
    ),
    wbs: g.s.all(
      "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      g.s.c,
      g.projectId,
    ),
  };
}
// POST qa/ncrs : from an inspection or a test the server takes the facts of the source, and
// the person adds the severity, the words and photos. Anything else names its place.
export function openNcr(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, ncrCreate, ncrFlag),
    origin = b.originKind ?? "OTHER";
  check(ncrOrigins.includes(origin), 422, "Choose where the NCR comes from");
  const fromPaper = ["INSPECTION", "TEST"].includes(origin),
    photoIds = photosOf(g, b.photoIds),
    source = fromPaper
      ? fromSource(g, b, { severity: b.severity, defect: textOf(b.defect, "The text is too long", { most: 1000 }) })
      : null,
    activity = fromPaper ? null : activityOf(g, b.activityId),
    wbs = fromPaper ? null : wbsOf(g, b.wbsCode ?? activity?.wbs_code);
  check(
    !b.subcontractorId ||
      (valid(b.subcontractorId) &&
        g.s.one(
          "SELECT 1 FROM ctr_work_orders WHERE company_id=? AND project_id=? AND subcontractor_id=? AND state IN ('APPROVED','ISSUED') AND deleted_at IS NULL",
          g.s.c,
          g.projectId,
          b.subcontractorId,
        )),
    422,
    "Choose a subcontractor of this project",
  );
  return atomic(deps.db, () => {
    const row = raiseNcr(
      g,
      source
        ? { ...source.fields, kind: b.kind ?? source.fields.kind, photoIds }
        : {
            origin_kind: origin,
            kind: b.kind,
            severity: b.severity,
            defect: b.defect,
            location: b.location,
            activity_id: activity?.id ?? null,
            wbs_code: wbs,
            budget_line_id: budgetLineOf(g, wbs),
            work_order_item_id: b.workOrderItemId,
            subcontractor_id: b.subcontractorId,
            photoIds,
          },
      key,
    );
    source?.link(row.id);
    return ncrPage(g, row);
  });
}
// ---------- one NCR ----------
const steps = {
    usual: ["NCR raised", "Decision", "Rectified", "Re-inspected", "Closed"],
    concession: ["NCR raised", "Decision", "Concession", "Closed"],
  },
  at = {
    usual: { RECTIFIED: 3, CLOSURE_REVIEW: 4, CLOSED: 5 },
    concession: { CONCESSION_REVIEW: 2, CONCESSION_APPROVED: 4 },
  };
function stepsOf(row) {
  const way = row.status.startsWith("CONCESSION") ? "concession" : "usual";
  return { steps: steps[way], at: at[way][row.status] ?? (row.disposition ? 2 : 1) };
}
// The history shows the concession where the work stayed as it is.
const paperFor = (row) => (row.disposition === "USE_AS_IS" ? concessionType : closureType);
export function getNcr(deps, r) {
  const { row, ...g } = qaRecord(deps, r.actor, ncrs, r.params?.id, ncrView, ncrFlag),
    { s } = g,
    page = ncrPage(g, row),
    source = sourceOf(g, row),
    money = may(g, ncrCostView),
    item = row.ctr_wo_item_id && s.find("ctr_work_order_items", row.ctr_wo_item_id),
    order = row.work_order_id && s.find("ctr_work_orders", row.work_order_id),
    activity = row.activity_id && s.find("plan_activities", row.activity_id),
    actions = actionsOf(g, row.id).map((a) => actionView(g, a)),
    recheck = row.reinspection_id && s.find("qa_inspection_requests", row.reinspection_id),
    comments = s.all(
      "SELECT c.*,u.name FROM qa_ncr_comments c JOIN iam_users u ON u.id=c.created_by WHERE c.company_id=? AND c.ncr_id=? AND c.deleted_at IS NULL ORDER BY c.created_at,c.rowid",
      s.c,
      row.id,
    ),
    mine = { found: JSON.parse(row.photo_ids_json), repair: JSON.parse(row.repair_photo_ids_json) },
    held = (heldOf(s, [row.id]).get(row.id) ?? []).map(heldView(money)),
    protocol = reviewing.includes(row.status) ? protocolOf(g, paperOf(row), row.id) : null,
    verify = row.status === "RECTIFIED" && may(g, requestApprove),
    changing = ["OPEN", "RECTIFIED"].includes(row.status) && row.backcharge_status !== "POSTED",
    decides = may(g, ncrDecide),
    { resolution, ...rest } = page;
  return {
    ...rest,
    severity: row.severity.toUpperCase(),
    stateWord: ncrStates[row.status],
    ...stepsOf(row),
    daysOpen: daysOpen(row, g.day),
    foundOn: found(row),
    docType: paperFor(row),
    hasPaper: !!instanceOf(g, paperFor(row), row.id),
    // After this decision nobody else is asked.
    lastStep: !protocol?.steps.some((x) => x.state === "PENDING"),
    whose: whoseOf(s, row),
    workOrder: order?.reference ?? null,
    item: item?.description ?? null,
    activity: activity ? { code: activity.code, title: activity.title } : null,
    wbsName:
      row.wbs_code &&
      (s.one(
        "SELECT name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        g.projectId,
        row.wbs_code,
      )?.name ??
        null),
    drawings: JSON.parse(row.drawing_refs_json),
    source,
    repaired: row.rectified_at ? { at: row.rectified_at, words: resolution } : null,
    concession: row.concession_reason && {
      reason: row.concession_reason,
      structural: !!row.structural,
      consultant: row.consultant_state,
      signedAt: row.consultant_at,
      signedBy: nameOf(s, row.consultant_by),
      ...(money && { ratePaise: row.reduced_rate_paise }),
    },
    recheck: recheck && { id: recheck.id, reference: recheck.reference, state: recheck.state, title: recheck.title },
    // What the Quality Engineer may choose from, and the request that waits for a look.
    rechecks: verify ? rechecks(g, row).map(({ finalized_at, ...x }) => ({ ...x, finalizedAt: finalized_at })) : [],
    cost: costPage(g, row),
    tests: s
      .all(
        "SELECT * FROM qa_test_requests WHERE company_id=? AND ncr_id=? AND deleted_at IS NULL ORDER BY reference",
        s.c,
        row.id,
      )
      .map((t) => ({
        id: t.id,
        reference: t.reference,
        title: t.title,
        samples: t.samples,
        dueOn: t.due_on,
        doneOn: t.done_on,
        state: t.state,
        laboratory: t.laboratory_id && (s.find("mdm_catalog", t.laboratory_id)?.name ?? null),
        ...(money && { amountPaise: t.amount_paise }),
      })),
    held,
    actions,
    openActions: openActions(g, row).length,
    needsManager: serious(row.severity) && optionOf(s, g.projectId, "qa.opt.ncr_pm_closure"),
    photoIds: mine,
    photos: shownPhotos(g, [
      ...mine.found,
      ...mine.repair,
      ...(source?.photoIds ?? []),
      ...(source?.lines.flatMap((l) => l.photoIds) ?? []),
      ...actions.flatMap((a) => a.photoIds),
    ]),
    comments: comments.map((c) => ({ id: c.id, by: c.name, at: c.created_at, words: c.words })),
    people: may(g, ncrCreate) && !ncrDone.includes(row.status) ? peopleOf(g) : [],
    costCodes: decides && changing ? codesOf(g) : [],
    can: {
      decide: decides && changing,
      rectify: row.status === "OPEN" && !!row.disposition && may(g, ncrCreate),
      reinspect: row.status === "RECTIFIED" && may(g, requestView),
      verify,
      approve: !!protocol?.canAct.length,
      act: !ncrDone.includes(row.status) && may(g, ncrCreate),
      seeRequests: may(g, requestView),
      seeMeasures: may(g, "ctr.jms.view"),
    },
  };
}
const peopleOf = (g) =>
  g.s
    .all(
      "SELECT DISTINCT u.id,u.name FROM iam_users u WHERE u.company_id=? AND u.deleted_at IS NULL ORDER BY u.name",
      g.s.c,
    )
    .filter((u) => {
      const person = g.s.person(u.id);
      return person && may({ actor: person, projectId: g.projectId }, ncrView);
    });
const codesOf = (g) =>
  g.s.all(
    "SELECT code,name FROM fin_cost_codes WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
    g.s.c,
  );
// GET qa/ncrs/:id/held-lines
export function heldLines(deps, r) {
  const { row, ...g } = qaRecord(deps, r.actor, ncrs, r.params?.id, ncrView, ncrFlag);
  return { rows: (heldOf(g.s, [row.id]).get(row.id) ?? []).map(heldView(may(g, ncrCostView))) };
}
export function addComment(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(deps, actor, ncrs, params?.id, ncrView, ncrFlag),
    words = textOf(b.words, "Write a message", { needed: true, most: 1000 });
  return atomic(deps.db, () => ({
    id: g.s.save("qa_ncr_comments", { project_id: g.projectId, ncr_id: row.id, words }),
  }));
}
// GET qa/ncrs/backcharges?projectId=&status= : the NCRs whose cost comes back from a
// subcontractor, each with its one debit note.
export function listBackcharges(deps, { actor, query: q = {} }) {
  const g = qaScope(deps, actor, q.projectId, ncrView, ncrFlag),
    money = may(g, ncrCostView),
    { size, skip } = pageOf({ ...q, size: q.size ?? 50 }),
    status = q.status || null;
  check([null, "PENDING", "POSTED"].includes(status), 422, "Unknown status");
  return {
    size,
    rows: g.s
      .all(
        `SELECT n.*,c.name firm,count(*) OVER() total FROM qa_ncrs n LEFT JOIN mdm_catalog c ON c.id=n.responsible_id
         WHERE n.company_id=?1 AND n.project_id=?2 AND n.backcharge_status IS NOT NULL AND (?3 IS NULL OR n.backcharge_status=?3) AND n.deleted_at IS NULL ORDER BY n.created_at DESC,n.id LIMIT ?4 OFFSET ?5`,
        g.s.c,
        g.projectId,
        status,
        size,
        skip,
      )
      .map((n) => ({
        id: n.id,
        reference: n.reference,
        status: n.status,
        defect: n.defect,
        location: n.location,
        responsible: n.firm,
        backchargeStatus: n.backcharge_status,
        backchargeReason: n.backcharge_reason,
        debitNote: liveNote(g.s, "NCR", n.id)?.reference ?? null,
        ...(money && { backchargePaise: n.backcharge_paise || n.rectification_paise }),
      })),
  };
}
export const routes = [
  ["get", "/qa/ncrs", ncrView, listNcrs],
  ["post", "/qa/ncrs", ncrCreate, openNcr, 201],
  ["get", "/qa/ncrs/draft", ncrCreate, draftNcr],
  ["get", "/qa/ncrs/backcharges", ncrView, listBackcharges],
  ["get", "/qa/ncrs/:id", ncrView, getNcr],
  ["get", "/qa/ncrs/:id/held-lines", ncrView, heldLines],
  ["post", "/qa/ncrs/:id/comments", ncrView, addComment, 201],
];
