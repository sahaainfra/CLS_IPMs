// Incidents as their pages show them: one with its investigation, papers, cost and steps,
// the list with its figures, and the short form of the phone.
import {
  costView,
  incidentCreate,
  incidentFlag,
  incidentInvestigate,
  incidentKinds,
  incidentStates,
  incidentType,
  incidentView,
  medicalView,
  penaltyApprove,
  rulesEdit,
  stopKinds,
} from "../../../shared/hse.js";
import { backchargeStates, incidentLift, incidentLists } from "../../../shared/hseIncidents.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { instanceOf, waitingWith } from "../qa/papers.js";
import { midnight } from "../qa/service.js";
import { photosShown } from "../qa/testFiles.js";
import { may, nameOf } from "../site/service.js";
import { instant } from "../updates/store.js";
import { papersFor } from "./incidentRules.js";
import { partiesOf } from "./inspections.js";
import { ratesOf, siteKpi } from "./kpi.js";
import { firmName, hseProjects, hseScope } from "./service.js";
export const incidents = "hse_incidents",
  actions = "hse_incident_actions";
const list = (x) => JSON.parse(x);
export const actionsOf = (g, id) =>
  g.s.all(
    "SELECT a.*,u.name owner FROM hse_incident_actions a JOIN iam_users u ON u.id=a.owner_id WHERE a.company_id=? AND a.incident_id=? AND a.deleted_at IS NULL ORDER BY a.due_on,a.created_at",
    g.s.c,
    id,
  );
export const incidentRow = (g, row) => ({
  id: row.id,
  version: row.version,
  projectId: row.project_id,
  reference: row.reference,
  happenedAt: row.happened_at,
  kind: row.kind,
  kindWord: incidentKinds[row.kind],
  words: row.words,
  location: row.location,
  party: firmName(g, row.subcontractor_id),
  state: row.state,
  stateWord: incidentStates[row.state],
  lesson: row.lesson,
  // Nothing goes on at the place.
  stopped: stopKinds.includes(row.kind) && !row.lifted_at,
  waitingWith: row.state === "CLOSURE_REVIEW" ? waitingWith(g, incidentType, row.id) : [],
});
function canOf(g, row) {
  const mine = may(g, incidentInvestigate),
    open = row.state === "INVESTIGATING";
  return {
    see: may(g, incidentView),
    classify: mine && ["REPORTED", "INVESTIGATING"].includes(row.state),
    investigate: mine && open,
    lift: may(g, incidentLift) && stopKinds.includes(row.kind) && !row.lifted_at && !!row.cause,
    askBack: mine && open && !!row.subcontractor_id && row.cost_paise > 0 && [null, "REFUSED"].includes(row.backcharge_state),
    decideBack: row.backcharge_state === "ASKED" && may(g, penaltyApprove) && row.backcharge_by !== g.actor.userId,
    decide: row.state === "CLOSURE_REVIEW" && !!workflow(g.deps).protocol(g.actor, { docType: incidentType, docId: row.id })?.canAct?.includes("approve"),
    rules: may(g, rulesEdit),
  };
}
// Reported, taken up, lifted, the steps of the closure: who, when, and as what.
function stepsOf(g, row) {
  const paper = instanceOf(g, incidentType, row.id) ? workflow(g.deps).protocol(g.actor, { docType: incidentType, docId: row.id }) : null;
  return [
    { label: "Reported", by: nameOf(g.s, row.created_by), at: row.made_at ?? row.created_at, online: !row.entered_offline },
    { label: "Taken up", by: nameOf(g.s, row.investigator_id), at: null },
    ...(stopKinds.includes(row.kind) ? [{ label: "Stop lifted", by: nameOf(g.s, row.lifted_by), at: row.lifted_by ? row.lifted_at : null }] : []),
    ...(paper?.instanceId ? [{ label: "Sent for closure", by: paper.generatedBy?.name ?? null, at: paper.generatedBy?.at ?? null }] : []),
    ...(paper?.steps ?? []).filter((x) => x.state !== "SKIPPED").map((x) => ({ label: x.label, by: x.by ?? null, at: x.at ?? null, remark: x.remark ?? null })),
    { label: "Closed", by: null, at: row.closed_at },
  ];
}
// Who can have an action of this incident: the people of the project who may open it.
const ownersOf = (g) =>
  g.s
    .all(
      "SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id AND a.deleted_at IS NULL AND (a.project_id IS NULL OR a.project_id=?) WHERE u.company_id=? AND u.deleted_at IS NULL ORDER BY u.name",
      g.projectId,
      g.s.c,
    )
    .filter((u) => can(g.s.person(u.id), incidentView, { projectId: g.projectId }))
    .map((u) => ({ ...u }));
export function incidentPage(g, row) {
  const find = (table, id) => (id ? g.s.find(table, id) : null),
    // Who was hurt is a matter of health: the name only for those who hold the medicals.
    names = may(g, medicalView),
    workers = list(row.workers_json).map((id) => {
      const w = g.s.find("hse_workers", id);
      return { id, code: w.code, trade: w.trade, ...(names && { name: w.name }) };
    }),
    papers = list(row.statutory_json),
    asked = papersFor(g, row),
    money = may(g, costView) || may(g, penaltyApprove),
    photos = list(row.photo_ids_json);
  return {
    ...incidentRow(g, row),
    today: g.day,
    wbsCode: row.wbs_code,
    permit: find("hse_permits", row.permit_id)?.reference ?? null,
    permitId: row.permit_id,
    workItem: find("site_work_items", row.work_item_id)?.reference ?? null,
    workItemId: row.work_item_id,
    workOrder: find("ctr_work_orders", row.work_order_id)?.reference ?? null,
    metres: row.geo_distance_m,
    workerIds: workers.map((w) => w.id),
    workers,
    people: row.people_note,
    firstAid: row.first_aid,
    photoIds: photos,
    photos: photosShown(g, photos),
    voice: row.voice_file_id ? (photosShown(g, [row.voice_file_id])[0] ?? null) : null,
    reportedBy: nameOf(g.s, row.created_by),
    reportedAt: row.made_at ?? row.created_at,
    told: list(row.told_json).map((id) => nameOf(g.s, id)),
    investigator: nameOf(g.s, row.investigator_id),
    investigatorId: row.investigator_id,
    cause: row.cause,
    whys: list(row.whys_json),
    timeline: list(row.timeline_json),
    statements: list(row.statements_json),
    lostDays: row.lost_days,
    liftedAt: row.lifted_by ? row.lifted_at : null,
    liftedBy: nameOf(g.s, row.lifted_by),
    liftNote: row.lift_note,
    // The permits that this incident stopped.
    permitsStopped: g.s.all("SELECT id,reference FROM hse_permits WHERE company_id=? AND incident_id=? AND state='SUSPENDED' AND deleted_at IS NULL ORDER BY reference", g.s.c, row.id).map((p) => ({ ...p })),
    statutory: papers.map((p) => ({ ...p, late: !p.sentOn && !!p.dueOn && p.dueOn < g.day, file: p.fileId ? (photosShown(g, [p.fileId])[0] ?? null) : null })),
    // Asked for by the state and not on the list yet.
    papersMissing: asked.filter((r) => !papers.some((p) => p.ruleId === r.id)),
    insuranceClaim: row.insurance_claim_ref,
    insurer: row.insurer,
    hasCost: row.cost_paise !== null,
    ...(money && {
      costPaise: row.cost_paise,
      costs: list(row.costs_json),
      postedPaise: row.posted_cost_paise,
      insurancePaise: row.insurance_paise,
      backPaise: row.backcharge_paise,
    }),
    back: row.backcharge_state && {
      state: row.backcharge_state,
      word: backchargeStates[row.backcharge_state],
      clause: row.backcharge_clause,
      note: row.backcharge_note,
      debitNote: find("ctr_debit_notes", row.debit_note_id)?.reference ?? null,
    },
    sentBack: row.sent_back,
    closedAt: row.closed_at,
    offline: !!row.entered_offline,
    docType: incidentType,
    can: canOf(g, row),
    steps: stepsOf(g, row),
    owners: may(g, incidentInvestigate) && row.state === "INVESTIGATING" ? ownersOf(g) : [],
    actions: actionsOf(g, row.id).map((a) => ({
      id: a.id,
      kind: a.kind,
      words: a.words,
      owner: a.owner,
      dueOn: a.due_on,
      doneAt: a.done_at,
      doneNote: a.done_note,
      late: !a.done_at && a.due_on < g.day,
      canFinish: !a.done_at && (a.owner_id === g.actor.userId || may(g, incidentInvestigate)),
    })),
  };
}
// ---------- the list ----------
const late = "EXISTS (SELECT 1 FROM hse_incident_actions a WHERE a.incident_id=i.id AND a.done_at IS NULL AND a.due_on<@day AND a.deleted_at IS NULL)",
  tests = {
    month: "i.happened_at>=@start",
    investigating: "i.state='INVESTIGATING'",
    overdue: late,
    near: "i.kind='NEAR_MISS'",
    lessons: "i.lesson IS NOT NULL",
    all: "1",
  };
export function listIncidents(deps, { actor, query: q = {} }) {
  const projects = hseProjects(deps, actor, q.projectId, incidentView, incidentFlag),
    scopes = new Map(projects.map((p) => [p.code, hseScope(deps, actor, p.code, incidentView, incidentFlag)])),
    g = scopes.get(projects[0].code),
    { size, skip } = pageOf(q),
    wanted = q.list || "all",
    search = "%" + String(q.q ?? "").slice(0, 80).replace(/[\\%_]/g, "\\$&") + "%",
    from = `FROM hse_incidents i WHERE i.company_id=@c AND i.project_id IN (SELECT value FROM json_each(@projects)) AND i.deleted_at IS NULL`,
    facts = { c: g.s.c, projects: JSON.stringify(projects.map((p) => p.code)), day: g.day, start: midnight(g.day.slice(0, 8) + "01") };
  check(Object.hasOwn(incidentLists, wanted), 422, "Choose a list");
  // A figure that a query does not use may not be given to it.
  const run = (sql, more = {}) => deps.db.prepare(sql).all(Object.fromEntries(Object.entries({ ...facts, ...more }).filter(([k]) => sql.includes("@" + k)))),
    counts = run(`SELECT ${Object.entries(tests).map(([k, sql]) => `coalesce(sum(${sql}),0) "${k}"`).join()} ${from}`)[0],
    where = `${from} AND ${tests[wanted]} AND (i.words LIKE @search ESCAPE '\\' OR i.reference LIKE @search ESCAPE '\\' OR i.location LIKE @search ESCAPE '\\' OR coalesce(i.lesson,'') LIKE @search ESCAPE '\\')`,
    rows = run(`SELECT i.*,count(*) OVER() total ${where} ORDER BY i.happened_at DESC,i.id LIMIT @size OFFSET @skip`, { search, size, skip });
  return {
    rows: rows.map((r) => incidentRow(scopes.get(r.project_id), r)),
    total: rows[0]?.total ?? 0,
    size,
    counts: { ...counts },
    projects,
    canReport: projects.some((p) => may(scopes.get(p.code), incidentCreate)),
  };
}
// The figures of the sites: each one, and together where there are more.
export function incidentStats(deps, { actor, query: q = {} }) {
  const projects = hseProjects(deps, actor, q.projectId, incidentView, incidentFlag),
    sites = projects.map((p) => {
      const g = hseScope(deps, actor, p.code, incidentView, incidentFlag),
        k = siteKpi(g);
      return { code: p.code, name: p.name, day: g.day, month: { ...ratesOf([k.month]), lost: k.month.lost, firstAid: k.month.firstAid, partly: k.month.partly }, year: k.year, rates: ratesOf([k.year]), safeHours: k.safeHours, since: k.since };
    });
  return {
    day: sites[0].day,
    sites: sites.map(({ year, day: _, ...x }) => ({ ...x, partly: year.partly })),
    all: { ...ratesOf(sites.map((x) => x.year)), safeHours: sites.reduce((n, x) => n + x.safeHours, 0) },
  };
}
// ---------- the form of the phone ----------
// The places that the work of these days names, so that the same words find the permit.
export function incidentForm(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, incidentCreate, incidentFlag);
  return {
    projectId: g.projectId,
    day: g.day,
    now: instant(deps),
    places: g.s
      .all(
        `SELECT location FROM (SELECT location,valid_from at FROM hse_permits WHERE company_id=? AND project_id=? AND deleted_at IS NULL
           UNION ALL SELECT location,created_at FROM site_work_items WHERE company_id=? AND project_id=? AND location IS NOT NULL AND state NOT IN ('CLOSED','REJECTED') AND deleted_at IS NULL)
         GROUP BY location ORDER BY max(at) DESC LIMIT 60`,
        g.s.c,
        g.projectId,
        g.s.c,
        g.projectId,
      )
      .map((x) => x.location),
    parties: partiesOf(g).parties.map(({ workOrderId, reference, name }) => ({ workOrderId, reference, name })),
  };
}
export const incidentSites = (deps, { actor }) => ({ projects: hseProjects(deps, actor, null, incidentCreate, incidentFlag) });
