// The register of the requests for inspection: the list with its counts, the work of
// each activity with what is not asked for yet, and the period report. One set of
// rows serves the page, its totals, Excel and PDF.
import { createHash } from "node:crypto";
import {
  cardKinds,
  clearedStates,
  dateBases,
  pointTypes,
  purposes,
  registerReport,
  reportView,
  requestApprove,
  requestFlag,
  requestLists,
  requestStates,
  requestView,
} from "../../../shared/qa.js";
import { fullDate, longDateTime } from "../../../shared/longDate.js";
import { can } from "../../platform/authz/index.js";
import { ownReport } from "../core/ownedReports.js";
import { reportPaper } from "../core/reportPaper.js";
import { auditReport, elementReport } from "../../../shared/qaAdditions.js";
import { auditSheet } from "./audits.js";
import { elementPaper, elementSheet } from "./elementFile.js";
import { check } from "../eng/validators.js";
import { dayOf, textOf } from "../engg/service.js";
import { pageOf } from "../inv/requisitions.js";
import { instant, offset, store, today } from "../updates/store.js";
import { elementsAt, linesAt, partOf, standing } from "./coverage.js";
import { coverSql } from "./handovers.js";
import { quantitiesOf, quantityView } from "./requestPage.js";
import { requestRow, zone } from "./requests.js";
import { elementsOf, midnight, qaProjects } from "./service.js";
const json = JSON.stringify,
  done = json(clearedStates),
  cards = json(cardKinds);
// ---------- the filters ----------
const basisSql = {
  ISSUED: "r.issued_at",
  INSPECTED:
    "(SELECT i.started_at FROM qa_inspections i WHERE i.request_id=r.id AND i.deleted_at IS NULL)",
  FINALIZED: "r.finalized_at",
};
const kinds = {
  all: "1",
  waiting: "r.state IN ('SUBMITTED','INSPECTING')",
  planned: "0",
  approved: "r.state IN ('APPROVED','APPROVED_WITH_COMMENTS')",
  rejected: "r.result='REJECTED'",
  mine: ":me IN (r.created_by,r.inspector_id)",
};
// Who has a request: the one who looks at it, or the one who was named.
const holder =
  "coalesce((SELECT i.inspector_id FROM qa_inspections i WHERE i.request_id=r.id AND i.deleted_at IS NULL),r.inspector_id)";
const under = (column) =>
  `(${column}=:wbs OR substr(${column},1,length(:wbs)+1)=:wbs||'.')`;
const run = (s, method, sql, args) =>
  s.deps.db
    .prepare(sql)
    [method](
      Object.fromEntries(
        Object.entries(args).filter(([k]) => new RegExp(":" + k + "\\b").test(sql)),
      ),
    );
function asked(deps, actor, q) {
  const projects = qaProjects(deps, actor, q.projectId, requestView, requestFlag),
    s = store(deps, actor),
    basis = q.basis || "ISSUED",
    from = dayOf(q.from || undefined, "Check the date"),
    to = dayOf(q.to || undefined, "Check the date"),
    state = q.state || null,
    [element] = elementsOf(q.element ? [q.element] : []),
    search = textOf(q.q || undefined, "Check the search", { most: 100 });
  check(Object.hasOwn(basisSql, basis), 422, "Choose which date counts");
  check(!from || !to || from <= to, 422, "The first day is after the last day");
  check(
    !state || state === "OPEN" || Object.hasOwn(requestStates, state),
    422,
    "Choose a state",
  );
  check(!q.purpose || Object.hasOwn(purposes, q.purpose), 422, "Choose the purpose");
  check(!q.waitingWith || q.waitingWith === "me", 422, "Check the filter");
  const args = {
      c: s.c,
      me: actor.userId,
      now: instant(deps),
      projects: json(projects.map((p) => p.code)),
      wbs: q.wbs || null,
      activity: q.activityId || null,
      purpose: q.purpose || null,
      point: q.pointType || null,
      sub: q.subcontractorId || null,
      element: element ?? null,
      states: state && json(state === "OPEN" ? ["DRAFT", "SUBMITTED", "INSPECTING", "WITNESS"] : [state]),
      like: search ? "%" + search.replace(/[\\%_]/g, "\\$&") + "%" : null,
      from: from ? midnight(from) : null,
      to: to ? midnight(offset(to, 1)) : null,
      // The projects where this person inspects.
      judge: json(
        projects
          .filter((p) => can(actor, requestApprove, { projectId: p.code }))
          .map((p) => p.code),
      ),
    },
    both = (t) =>
      `${t}.company_id=:c AND ${t}.project_id IN (SELECT value FROM json_each(:projects)) AND ${t}.deleted_at IS NULL
       AND (:wbs IS NULL OR ${under(t + ".wbs_code")}) AND (:activity IS NULL OR ${t}.activity_id=:activity) AND (:purpose IS NULL OR ${t}.purpose=:purpose)
       AND (:point IS NULL OR ${t}.point_type=:point)`,
    // Nobody reads the draft of another person.
    where =
      `${both("r")} AND (r.state<>'DRAFT' OR r.created_by=:me) AND (:sub IS NULL OR r.subcontractor_id=:sub)
       AND (:element IS NULL OR EXISTS(SELECT 1 FROM qa_request_lines l WHERE l.request_id=r.id AND l.element=:element AND l.deleted_at IS NULL))
       AND (:states IS NULL OR r.state IN (SELECT value FROM json_each(:states)))
       AND (:like IS NULL OR r.reference LIKE :like ESCAPE '\\' OR r.title LIKE :like ESCAPE '\\' OR r.location LIKE :like ESCAPE '\\' OR r.wbs_code LIKE :like ESCAPE '\\')
       AND (:from IS NULL OR ${basisSql[basis]}>=:from) AND (:to IS NULL OR ${basisSql[basis]}<:to)` +
      (q.waitingWith
        ? ` AND r.state IN ('SUBMITTED','INSPECTING') AND r.created_by<>:me AND (coalesce(${holder},:me)=:me OR ${coverSql(holder, "r.project_id")}) AND r.project_id IN (SELECT value FROM json_each(:judge))`
        : ""),
    // Points with a date that nobody asked for yet. They have no request, so the
    // filters of a request leave them out.
    planned =
      from || to || state || q.waitingWith || q.subcontractorId
        ? "0"
        : `${both("p")} AND p.state='PLANNED' AND p.planned_on IS NOT NULL AND p.kind NOT IN (SELECT value FROM json_each('${cards}'))
           AND (:element IS NULL OR EXISTS(SELECT 1 FROM json_each(p.elements_json) e WHERE e.value=:element))
           AND (:like IS NULL OR p.title LIKE :like ESCAPE '\\' OR p.location LIKE :like ESCAPE '\\' OR p.wbs_code LIKE :like ESCAPE '\\')`;
  return { s, projects, args, where, planned, basis, from, to };
}
const scopeOf = (deps, actor, s, projectId) => ({
  deps,
  actor,
  s,
  projectId,
  day: today(deps),
});
// ---------- one row ----------
const names = (s, sql, ids) =>
  new Map(s.all(sql, s.c, json([...new Set(ids.filter(Boolean))])).map((x) => [x.id, x]));
function rowsOf(deps, actor, s, list) {
  const ids = list.map((r) => r.id),
    lines = Map.groupBy(
      s.all(
        "SELECT * FROM qa_request_lines WHERE company_id=? AND request_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY length(element),element",
        s.c,
        json(ids),
      ),
      (l) => l.request_id,
    ),
    amounts = quantitiesOf({ s }, ids),
    activities = names(
      s,
      "SELECT id,code,title FROM plan_activities WHERE company_id=? AND id IN (SELECT value FROM json_each(?))",
      list.map((r) => r.activity_id),
    ),
    partners = names(
      s,
      "SELECT c.id,p.name FROM ctr_subcontractors c JOIN mdm_catalog p ON p.id=c.partner_id WHERE c.company_id=? AND c.id IN (SELECT value FROM json_each(?))",
      list.map((r) => r.subcontractor_id),
    ),
    earlier = names(
      s,
      "SELECT id,reference FROM qa_inspection_requests WHERE company_id=? AND id IN (SELECT value FROM json_each(?))",
      list.map((r) => r.reinspection_of_id),
    ),
    starts = new Map(
      s
        .all(
          "SELECT request_id,started_at FROM qa_inspections WHERE company_id=? AND request_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
          s.c,
          json(ids),
        )
        .map((x) => [x.request_id, x.started_at]),
    );
  return list.map((r) => {
    const mine = lines.get(r.id) ?? [];
    return {
      ...requestRow(scopeOf(deps, actor, s, r.project_id), r),
      itemKind: "REQUEST",
      activity: activities.get(r.activity_id) ?? null,
      subcontractor: partners.get(r.subcontractor_id)?.name ?? null,
      reinspectionOf: earlier.get(r.reinspection_of_id)?.reference ?? null,
      inspectedAt: starts.get(r.id) ?? null,
      drawings: JSON.parse(r.drawing_refs_json).map((d) => d.drawingNo + " Rev " + d.revision),
      elements: mine.filter((l) => l.element).map((l) => ({
        element: l.element,
        state: l.state,
        decidedAt: l.decided_at,
      })),
      // Some elements are cleared and others are not: the request is not cleared.
      partial: partOf(mine, r.state),
      quantities: (amounts.get(r.id) ?? []).map(quantityView),
    };
  });
}
const pointRow = (p) => ({
  itemKind: "PLANNED",
  id: p.id,
  projectId: p.project_id,
  reference: null,
  title: p.title,
  location: p.location,
  wbsCode: p.wbs_code,
  purpose: p.purpose,
  pointType: p.point_type,
  plannedOn: p.planned_on,
  state: "PLANNED",
  stateWord: "Planned",
});
// ---------- the list ----------
export function listRequests(deps, { actor, query: q = {} }) {
  const kind = q.list || "all",
    { size, skip, page } = pageOf(q);
  check(Object.hasOwn(requestLists, kind), 422, "Choose a list");
  const { s, projects, args, where, planned } = asked(deps, actor, q),
    // What waits stands first, then what is planned, then what is decided.
    both = `SELECT 'R' what,r.id,CASE WHEN r.state IN ('DRAFT','SUBMITTED','INSPECTING','WITNESS') THEN 0 ELSE 2 END place,
        CASE WHEN r.state IN ('DRAFT','SUBMITTED','INSPECTING','WITNESS') THEN r.requested_for END soon,coalesce(r.issued_at,r.created_at) late FROM qa_inspection_requests r WHERE ${where} AND ${kinds[kind]}
      UNION ALL SELECT 'P',p.id,1,p.planned_on,'' FROM qa_planned_points p WHERE ${["all", "planned"].includes(kind) ? planned : "0"}`,
    slice = run(
      s,
      "all",
      `SELECT what,id FROM (${both}) ORDER BY place,soon,late DESC,id LIMIT :size OFFSET :skip`,
      { ...args, size, skip },
    ),
    counts = run(
      s,
      "get",
      `SELECT ${Object.entries(kinds)
        .filter(([k]) => k !== "planned")
        .map(([k, sql]) => `(SELECT count(*) FROM qa_inspection_requests r WHERE ${where} AND ${sql}) "${k}"`)
        .join()},(SELECT count(*) FROM qa_planned_points p WHERE ${planned}) planned`,
      args,
    ),
    of = (table, what) =>
      s.all(
        `SELECT * FROM ${table} WHERE company_id=? AND id IN (SELECT value FROM json_each(?))`,
        s.c,
        json(slice.filter((x) => x.what === what).map((x) => x.id)),
      ),
    made = new Map([
      ...rowsOf(deps, actor, s, of("qa_inspection_requests", "R")).map((r) => [r.id, r]),
      ...of("qa_planned_points", "P").map((p) => [p.id, pointRow(p)]),
    ]);
  counts.all += counts.planned;
  return {
    projects,
    now: instant(deps),
    list: kind,
    counts,
    rows: slice.map((x) => made.get(x.id)),
    total: counts[kind],
    page,
    size,
    // What the filters can offer.
    activities: s.all(
      `SELECT DISTINCT a.id,a.code,a.title,a.project_id projectId FROM qa_planned_points p JOIN plan_activities a ON a.id=p.activity_id WHERE p.company_id=? AND p.project_id IN (SELECT value FROM json_each(?)) AND p.deleted_at IS NULL ORDER BY a.code`,
      s.c,
      args.projects,
    ),
    wbs: s.all(
      `SELECT DISTINCT w.code,w.name FROM qa_planned_points p JOIN proj_wbs w ON w.company_id=p.company_id AND w.project_id=p.project_id AND w.code=p.wbs_code AND w.deleted_at IS NULL WHERE p.company_id=? AND p.project_id IN (SELECT value FROM json_each(?)) AND p.deleted_at IS NULL ORDER BY w.code`,
      s.c,
      args.projects,
    ),
    subcontractors: s.all(
      `SELECT DISTINCT c.id,m.name FROM qa_inspection_requests r JOIN ctr_subcontractors c ON c.id=r.subcontractor_id JOIN mdm_catalog m ON m.id=c.partner_id WHERE r.company_id=? AND r.project_id IN (SELECT value FROM json_each(?)) AND r.deleted_at IS NULL ORDER BY m.name`,
      s.c,
      args.projects,
    ),
    canReport: projects.some((p) => can(actor, reportView, { projectId: p.code })),
  };
}
// ---------- the work of each activity ----------
// What the approved ITPs ask for at each place, one count for each element that a
// point names, or one for a place whose elements nobody listed. A photo, a second
// attempt and an old request add nothing.
export function listActivities(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, requestView, requestFlag),
    s = store(deps, actor),
    now = instant(deps),
    rows = s.all(
      `SELECT p.*,a.code activity_code,a.title activity_title,w.name wbs_name,r.requested_for,r.state request_state FROM qa_planned_points p LEFT JOIN plan_activities a ON a.id=p.activity_id
       LEFT JOIN proj_wbs w ON w.company_id=p.company_id AND w.project_id=p.project_id AND w.code=p.wbs_code AND w.deleted_at IS NULL LEFT JOIN qa_inspection_requests r ON r.id=p.request_id
       WHERE p.company_id=? AND p.project_id IN (SELECT value FROM json_each(?)) AND p.kind NOT IN (SELECT value FROM json_each(?)) AND p.state<>'WAIVED' AND p.deleted_at IS NULL ORDER BY p.project_id,p.wbs_code,p.location,p.sequence`,
      s.c,
      json(projects.map((p) => p.code)),
      cards,
    ),
    lines = linesAt({ s }, rows.map((p) => p.id)),
    out = new Map();
  for (const p of rows) {
    const key = [p.project_id, p.wbs_code, p.activity_id, p.location_key].join("|"),
      named = elementsAt(p),
      x = out.get(key) ?? {
        key,
        projectId: p.project_id,
        wbsCode: p.wbs_code,
        wbsName: p.wbs_name,
        activity: p.activity_id && { id: p.activity_id, code: p.activity_code, title: p.activity_title },
        location: p.location,
        required: 0,
        cleared: 0,
        waiting: 0,
        inspecting: 0,
        rejected: 0,
        overdue: 0,
        unasked: 0,
        points: [],
      };
    out.set(key, x);
    const steps = (named.length ? named : [""]).map((e) => ({
      element: e,
      ...standing(p, lines.get(p.id), e),
    }));
    for (const { state, line } of steps) {
      x.required++;
      if (state === "CLEARED") x.cleared++;
      else if (state === "REJECTED") x.rejected++;
      else if (state === "FREE") x.unasked++;
      else {
        x[line.request_state === "SUBMITTED" ? "waiting" : "inspecting"]++;
        if (line.requested_for < now) x.overdue++;
      }
    }
    const some = (lines.get(p.id) ?? []).some((l) => l.state === "CLEARED"),
      last = steps.find((y) => y.state !== "CLEARED") ?? steps[0];
    x.points.push({
      id: p.id,
      title: p.title,
      purpose: p.purpose,
      pointType: p.point_type,
      plannedOn: p.planned_on,
      state: last.state,
      // Elements of it are cleared, the point is not.
      partial: some && last.state !== "CLEARED",
      request: last.line ? { id: last.line.id, reference: last.line.reference } : null,
    });
  }
  return { rows: [...out.values()] };
}
// ---------- the period report ----------
const most = 2000;
const grade = (x) => [x.material, x.grade].filter(Boolean).join(" ");
// Adds each allocation once: the quantity of the work does not grow with a second
// purpose or a second attempt. Cleared needs the newest attempt of its purpose.
function sums(rows, byPurpose) {
  const out = new Map(),
    seen = new Map();
  for (const r of rows)
    for (const x of r.quantities) {
      if (x.gap) continue;
      const key = (byPurpose ? r.purpose + "|" : "") + x.key,
        state = r.elements.find((e) => e.element === x.element)?.state,
        old = seen.get(key);
      if (!old || old.at < r.issuedAt)
        seen.set(key, { ...x, purpose: byPurpose ? r.purpose : null, at: r.issuedAt, cleared: state === "CLEARED" });
    }
  for (const x of seen.values()) {
    const key = [x.purpose, grade(x), x.unit].join("|"),
      sum = out.get(key) ?? { purpose: x.purpose, material: grade(x), unit: x.unit, milli: 0, clearedMilli: 0 };
    sum.milli += x.milli;
    if (x.cleared) sum.clearedMilli += x.milli;
    out.set(key, sum);
  }
  return [...out.values()].map(({ clearedMilli, ...x }) =>
    byPurpose ? { ...x, clearedMilli } : x,
  );
}
const tally = (rows) => ({
  requests: rows.length,
  elements: new Set(rows.flatMap((r) => r.elements.map((e) => [r.projectId, r.wbsCode, r.location, e.element].join("|")))).size,
  finalized: rows.filter((r) => r.finalizedAt).length,
  decisions: rows.reduce((n, r) => n + (r.elements.filter((e) => e.decidedAt).length || Number(!!r.finalizedAt)), 0),
  approved: rows.filter((r) => clearedStates.includes(r.state)).length,
  rejected: rows.filter((r) => r.result === "REJECTED").length,
  waiting: rows.filter((r) => ["SUBMITTED", "INSPECTING", "WITNESS"].includes(r.state)).length,
});
// One row for each attempt whose date is in the period. A request that is not
// finished has no such date and is counted apart, by the day it was issued.
export function registerData(deps, actor, q = {}) {
  check(q.from && q.to, 422, "Choose the first and the last day");
  const x = asked(deps, actor, q),
    { s, args, where, basis } = x,
    projects = x.projects.filter((p) => can(actor, reportView, { projectId: p.code })),
    allowed = json(projects.map((p) => p.code));
  check(projects.length, 403, "Quality access denied");
  const list = run(
      s,
      "all",
      `SELECT r.* FROM qa_inspection_requests r WHERE ${where} AND r.state<>'DRAFT' ORDER BY r.project_id,r.issued_at,r.reference LIMIT ${most + 1}`,
      { ...args, projects: allowed },
    ),
    openOnes =
      basis === "ISSUED"
        ? null
        : run(
            s,
            "get",
            `SELECT count(*) n FROM qa_inspection_requests r WHERE ${asked(deps, actor, { ...q, basis: "ISSUED" }).where} AND r.state<>'DRAFT' AND ${basisSql[basis]} IS NULL`,
            { ...args, projects: allowed },
          ).n;
  check(list.length <= most, 422, "Choose a shorter period");
  const rows = rowsOf(deps, actor, s, list),
    groups = Map.groupBy(rows, (r) => [r.projectId, r.activity?.id ?? "", r.wbsCode, r.location].join("|"));
  return {
    key: "rfi-register",
    projects,
    basis,
    from: x.from,
    to: x.to,
    zone,
    // The states are those of this moment. A later decision does not change what
    // happened on the days of the period.
    asOf: instant(deps),
    rows,
    openOnes,
    totals: { ...tally(rows), quantities: sums(rows, false) },
    activities: [...groups].map(([key, list]) => ({
      key,
      projectId: list[0].projectId,
      activity: list[0].activity,
      wbsCode: list[0].wbsCode,
      location: list[0].location,
      ...tally(list),
      quantities: sums(list, true),
    })),
  };
}
const filters = ["basis", "from", "to", "purpose", "activityId", "wbs", "element", "subcontractorId", "state", "pointType", "q"];
const text = (key, label, width) => ({ key, label, width });
const amount = (milli, unit) =>
  (milli / 1000).toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + " " + unit;
// The same rows for paper: one line for each element of an attempt.
export function registerSheet(deps, actor, query = {}) {
  const data = registerData(deps, actor, query),
    lineWords = { OPEN: "Waiting", CLEARED: "Cleared", REJECTED: "Rejected", RETAKEN: "Asked again" },
    at = (v) => (v ? longDateTime(v) + " IST" : ""),
    rows = data.rows.flatMap((r) =>
      (r.elements.length ? r.elements : [null]).map((e) => ({
        number: r.reference,
        issued: fullDate(r.issuedOn),
        attempt: r.reinspectionOf ? `${r.attempt} · ${r.reinspectionOf}` : String(r.attempt),
        project: r.projectId,
        work: [r.title, r.location].join(" · "),
        wbs: r.wbsCode,
        activity: r.activity?.code ?? "",
        purpose: [r.purpose && purposes[r.purpose], pointTypes[r.pointType]].filter(Boolean).join(" · "),
        element: e?.element ?? "Whole place",
        quantity: r.quantities
          .filter((x) => x.element === e?.element && !x.gap)
          .map((x) => grade(x) + " " + amount(x.milli, x.unit))
          .join("; "),
        drawing: r.drawings.join(", "),
        asked: at(r.requestedFor),
        inspected: at(r.inspectedAt),
        state: e ? lineWords[e.state] : requestStates[r.state],
        result: requestStates[r.state],
        finalized: at(r.finalizedAt),
        people: [r.raisedBy, ...r.waitingWith].filter(Boolean).join("; "),
      })),
    ),
    t = data.totals,
    result = {
      projectId: query.projectId && query.projectId !== "all" ? query.projectId : "all",
      from: data.from,
      to: data.to,
      asOf: today(deps),
      filters: Object.fromEntries(filters.filter((k) => query[k]).map((k) => [k, String(query[k])])),
      columns: [
        text("number", "RFI", 12),
        text("issued", "RFI date", 13),
        text("attempt", "Attempt", 12),
        text("project", "Project", 10),
        text("work", "Work and place", 34),
        text("wbs", "WBS code", 14),
        text("activity", "Activity", 16),
        text("purpose", "Purpose and point", 26),
        text("element", "Element", 12),
        text("quantity", "Planned quantity", 26),
        text("drawing", "Drawing", 22),
        text("asked", "Asked for", 18),
        text("inspected", "Inspected", 18),
        text("state", "Element state", 14),
        text("result", "Request state", 18),
        text("finalized", "Finalized", 18),
        text("people", "Raised by and with", 22),
      ],
      rows,
      totals: {
        number: t.requests + (t.requests === 1 ? " request" : " requests"),
        element: t.elements + (t.elements === 1 ? " element" : " elements"),
        quantity: t.quantities.map((x) => x.material + " " + amount(x.milli, x.unit)).join("; "),
      },
      notes: [
        `Date that counts: ${dateBases[data.basis]}, ${fullDate(data.from)} to ${fullDate(data.to)}, Indian time.`,
        "Quantities are planned figures of approved sheets. Each one is added once.",
        data.openOnes ? `${data.openOnes} requests of these days have no such date yet.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    };
  return {
    key: "rfi-register",
    logKey: registerReport,
    title: "Register of requests for inspection (RFI)",
    ...result,
    digest: createHash("sha256").update(json(result)).digest("hex"),
  };
}
// The other reports of Quality with one record each: the key of the log, and its sheet.
const sheets = { "qa-element-file": elementSheet, "qa-audit": auditSheet };
ownReport("qa", (deps, actor, key, query) => (sheets[key] ?? registerSheet)(deps, actor, query));
// ERP-113 adds the rest under the same path.
export function getReport(deps, { actor, params, query: q = {} }) {
  check(can(actor, reportView), 403, "Quality access denied");
  if (params?.key === elementReport) return elementPaper(deps, actor, q.id, q);
  if (params?.key === auditReport) {
    check(q.format === "pdf" || q.format === "xlsx", 422, "Choose Excel or PDF");
    return reportPaper(deps, actor, auditSheet(deps, actor, q), { format: q.format, view: q.view, id: q.id });
  }
  check(params?.key === "rfi-register", 404, "Unknown report");
  if (!q.format) return registerData(deps, actor, q);
  check(["xlsx", "pdf"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(deps, actor, registerSheet(deps, actor, q), { format: q.format, view: q.view });
}
export const routes = [
  ["get", "/qa/inspection-requests", requestView, listRequests],
  ["get", "/qa/inspection-requests/activities", requestView, listActivities],
  ["get", "/qa/reports/:key", reportView, getReport],
];
