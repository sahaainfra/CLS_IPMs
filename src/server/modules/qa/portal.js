// The desk of the Quality team for one project and one day: what to inspect, check and
// test, in the order of the walk; what comes; the material on hold; the work of each
// activity; and the figures of the month. Everything is counted here from the records
// of their own parts. Nothing is decided on this page.
import {
  cardCheck,
  noRequestKinds,
  cardRelease,
  cardView,
  closureType,
  ncrDecide,
  ncrFlag,
  ncrView,
  portalFlag,
  portalView,
  pourFlag,
  requestApprove,
  requestFlag,
  requestStates,
  requestView,
  testFlag,
  testView,
} from "../../../shared/qa.js";
import { qaPageBuilt } from "../../../shared/qaPages.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { dayOf } from "../engg/service.js";
import { may } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { linesAt, partOf } from "./coverage.js";
import { coveredBy, inspectorsOf, openHandovers } from "./handovers.js";
import { equipmentIn } from "./labEquipment.js";
import { optionOf } from "./options.js";
import { cardPage } from "./pourCards.js";
import { listActivities } from "./requestList.js";
import { linesOf, requestRow } from "./requests.js";
import { indiaDay, midnight, qaProjects, qaScope } from "./service.js";
import { testAlerts, testsDue } from "./testTracker.js";
const orders = "qa_day_orders",
  rfis = "/qa/inspection-requests";
const sees = (g, right, flag) =>
  can(g.actor, right, { projectId: g.projectId }) &&
  isEnabled(g.deps.db, flag, g.deps.config.mode, g.s.c);
// A row opens its page as soon as that page is there.
const link = (path, id) => (qaPageBuilt(path) ? { path, id } : null);
const ids = (rows) => JSON.stringify(rows);
// ---------- the parts of the day ----------
const open = ["SUBMITTED", "INSPECTING"];
// A Quality Engineer sees the own requests, those that nobody was named for and those
// handed over for these days. Who leads the team sees all.
function requestsOf(g, all, from, to) {
  const mine = ids([g.actor.userId, ...coveredBy(g)]);
  return g.s.all(
    `SELECT r.* FROM qa_inspection_requests r LEFT JOIN qa_inspections i ON i.request_id=r.id AND i.deleted_at IS NULL
     WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL
      AND ((r.state IN ('SUBMITTED','INSPECTING') AND r.requested_for<?) OR r.state='WITNESS' OR (r.decided_at>=? AND r.decided_at<?))
      AND (? OR coalesce(i.inspector_id,r.inspector_id) IS NULL OR coalesce(i.inspector_id,r.inspector_id) IN (SELECT value FROM json_each(?)) OR r.decided_by=?)
     ORDER BY r.requested_for,r.location,r.reference`,
    g.s.c,
    g.projectId,
    to,
    from,
    to,
    Number(all),
    mine,
    g.actor.userId,
  );
}
const inspects = (g) => may(g, requestApprove);
function inspectRow(g, r) {
  const x = requestRow(g, r),
    part = partOf(linesOf(g, r.id), r.state),
    photos = JSON.parse(r.photo_ids_json).length + JSON.parse(r.decision_photo_ids_json).length,
    waits = open.includes(r.state);
  return {
    key: "rfi:" + r.id,
    kind: "INSPECT",
    id: r.id,
    reference: r.reference,
    title: r.title,
    place: r.location,
    at: r.requested_for,
    after: null,
    by: x.raisedBy,
    pointType: r.point_type,
    purpose: r.purpose,
    state: r.state,
    stateWord: requestStates[r.state],
    late: x.late,
    minutesPast: x.minutesPast,
    with: x.waitingWith,
    // Cleared elements of all of them. The request is final only when none is open.
    partial: part,
    finalizedAt: r.finalized_at,
    decidedAt: r.decided_at,
    photos,
    witness: r.consultant_state === "INVITED",
    action: waits && inspects(g) ? "Inspect" : null,
    link: waits && inspects(g) ? link(rfis + "/inspect", r.id) : link(rfis, r.id),
    record: link(rfis, r.id),
  };
}
function cardRow(g, c, more) {
  const x = cardPage(g, c);
  return {
    key: "card:" + c.id,
    id: c.id,
    reference: c.reference,
    title: c.title,
    place: c.location,
    grade: c.grade,
    volumeMilli: c.volume_milli,
    by: null,
    state: c.state,
    stateWord: x.stateWord,
    late: false,
    minutesPast: null,
    with: x.waitingWith,
    plannedAt: c.planned_at,
    cubeSets: { taken: x.cubeSetsTaken, planned: x.cubeSetsPlanned },
    holds: x.holds.map((h) => ({ what: h.what, request: h.request, requestId: h.requestId })),
    record: link("/qa/pour-cards", c.id),
    ...more,
  };
}
function poursOf(g, day) {
  const cards = g.s.all(
      "SELECT * FROM qa_pour_cards WHERE company_id=? AND project_id=? AND state<>'POURED' AND planned_at<? AND deleted_at IS NULL ORDER BY planned_at,reference",
      g.s.c,
      g.projectId,
      midnight(offset(day, 8)),
    ),
    planned = (c) => indiaDay(c.planned_at);
  return {
    // Pouring now, or permitted for this day.
    pours: cards
      .filter((c) => c.state === "POURING" || (c.state === "RELEASED" && planned(c) <= day))
      .map((c) => {
        const row = cardRow(g, c, {});
        return {
          ...row,
          kind: "POUR",
          at: c.poured_from ?? c.planned_at,
          after: null,
          action: row.cubeSets.taken < row.cubeSets.planned && c.state === "POURING" ? "Cubes" : null,
          link: row.record,
        };
      }),
    // The check before the pour: as soon as nothing stands before it but what is
    // inspected today.
    checks: (today) =>
      cards
        .filter((c) => ["DRAFT", "SUBMITTED"].includes(c.state) && !c.checked_by)
        .map((c) => cardRow(g, c, {}))
        .filter((c) => c.holds.every((h) => h.requestId && today.has(h.requestId)))
        .map((c) => ({
          ...c,
          kind: "CHECK",
          at: null,
          after: c.holds.map((h) => h.request).join(", ") || null,
          follows: c.holds.map((h) => "rfi:" + h.requestId),
          action: may(g, cardCheck) ? "Check" : null,
          link: c.record,
        })),
    coming: cards
      .filter((c) => c.state !== "POURING" && planned(c) > day && planned(c) <= offset(day, 7))
      .map((c) => cardRow(g, c, { kind: "POUR", on: planned(c) })),
  };
}
const testRow = (x, alert) => ({
  key: "test:" + x.id,
  kind: "TEST",
  id: x.id,
  reference: x.doc,
  title: x.title,
  ageDays: x.ageDays,
  grade: x.grade,
  sets: x.sets,
  place: x.place,
  at: null,
  on: x.dueOn,
  after: null,
  by: null,
  state: alert ?? "DUE",
  alert,
  lateDays: x.lateDays,
  late: ["OVERDUE", "MISSED", "FAILED"].includes(alert),
  minutesPast: null,
  with: x.with,
  action: ["DUE_TODAY", "NO_RESULT", "OVERDUE"].includes(alert) ? "Test" : null,
  link: link("/qa/test-tracker", x.id),
  record: link("/qa/test-tracker", x.id),
});
// Repaired and waiting for the check of the Quality Engineer, or a closure that waits
// for this person. What waits for somebody else is not on the list.
function ncrRows(g) {
  const flow = workflow(g.deps);
  return g.s
    .all(
      "SELECT * FROM qa_ncrs WHERE company_id=? AND project_id=? AND status IN ('RECTIFIED','CLOSURE_REVIEW') AND deleted_at IS NULL ORDER BY rectified_at,reference LIMIT 100",
      g.s.c,
      g.projectId,
    )
    .filter((n) =>
      n.status === "RECTIFIED"
        ? may(g, requestApprove)
        : (flow.protocol(g.actor, { docType: closureType, docId: n.id })?.canAct ?? []).includes("approve"),
    )
    .map((n) => ({
      key: "ncr:" + n.id,
      kind: "NCR",
      id: n.id,
      reference: n.reference,
      title: n.defect,
      place: n.location,
      at: null,
      after: null,
      by: null,
      state: n.status,
      stateWord: n.status === "RECTIFIED" ? "Repair to verify" : "Closure to decide",
      late: false,
      minutesPast: null,
      with: [],
      severity: n.severity,
      action: null,
      link: link("/qa/ncrs", n.id),
      record: link("/qa/ncrs", n.id),
    }));
}
// Received and not released: on hold until the tests are approved, or, where the hold
// is off, without a report, for information.
function materialsOf(g) {
  const rows = g.s.all(
    `SELECT l.id,l.quality_state,l.accepted_milli,l.unit,i.name item,d.reference grn,d.received_on,t.id lot_id,t.reference lot,
      (SELECT count(*) FROM qa_tests x WHERE x.lot_id=t.id AND x.state<>'CANCELLED' AND x.deleted_at IS NULL) asked,
      (SELECT count(*) FROM qa_tests x WHERE x.lot_id=t.id AND x.state='APPROVED' AND x.deleted_at IS NULL) done,
      (SELECT min(x.due_on) FROM qa_tests x WHERE x.lot_id=t.id AND x.state NOT IN ('CANCELLED','APPROVED') AND x.deleted_at IS NULL) due
     FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id JOIN mdm_items i ON i.id=l.item_id LEFT JOIN qa_material_lots t ON t.grn_line_id=l.id AND t.deleted_at IS NULL
     WHERE l.company_id=? AND d.project_id=? AND l.quality_state IN ('HOLD','NO_REPORT') AND d.state='POSTED' AND (t.id IS NULL OR t.state='OPEN') AND l.deleted_at IS NULL AND d.deleted_at IS NULL
     ORDER BY d.received_on DESC,d.reference DESC,l.rowid`,
    g.s.c,
    g.projectId,
  );
  const of = (state, most) => {
    const all = rows.filter((r) => r.quality_state === state);
    return {
      total: all.length,
      rows: all.slice(0, most).map((r) => ({
        id: r.id,
        item: r.item,
        quantityMilli: r.accepted_milli,
        unit: r.unit,
        grn: r.grn,
        receivedOn: r.received_on,
        lot: r.lot,
        testsDone: r.done,
        testsAsked: r.asked,
        // Without the hold no test has a due time.
        dueOn: state === "HOLD" ? r.due : null,
        link: r.lot_id ? link("/qa/test-tracker", "lot_" + r.lot_id) : null,
      })),
    };
  };
  return { held: of("HOLD", 20), noReport: of("NO_REPORT", 5) };
}
// ---------- the order of the walk ----------
const byPlace = new Intl.Collator("en", { numeric: true }).compare;
// By time, and at the same time by place. A check that waits for an inspection comes
// after it; what has no time stands at the end, with the place.
function walk(rows) {
  const timed = rows
      .filter((r) => r.at)
      .sort((a, b) => a.at.localeCompare(b.at) || byPlace(a.place ?? "", b.place ?? "") || byPlace(a.reference, b.reference)),
    rest = rows
      .filter((r) => !r.at && !r.follows?.length)
      .sort((a, b) => Number(b.late) - Number(a.late) || byPlace(a.place ?? "", b.place ?? "") || byPlace(a.reference ?? "", b.reference ?? "")),
    out = [...timed, ...rest];
  for (const r of rows.filter((x) => x.follows?.length)) {
    const last = Math.max(...r.follows.map((k) => out.findIndex((x) => x.key === k)));
    out.splice(last + 1, 0, r);
  }
  return out;
}
// The own order of the person. A row that came later stands where the walk puts it:
// after the row that comes before it there.
function ownOrder(rows, kept) {
  if (!kept?.length) return rows;
  const place = new Map(kept.map((k, i) => [k, i])),
    out = rows.filter((r) => place.has(r.key)).sort((a, b) => place.get(a.key) - place.get(b.key));
  rows.forEach((r, i) => {
    if (place.has(r.key)) return;
    out.splice(i ? out.indexOf(rows[i - 1]) + 1 : 0, 0, r);
  });
  return out;
}
const orderOf = (g, day) =>
  g.s.one(
    "SELECT * FROM qa_day_orders WHERE company_id=? AND project_id=? AND user_id=? AND day=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    g.actor.userId,
    day,
  );
// ---------- the month ----------
function monthOf(g, day, own) {
  const from = midnight(day.slice(0, 7) + "-01"),
    next = offset(day.slice(0, 7) + "-28", 7).slice(0, 7) + "-01",
    to = midnight(next),
    who = own ? g.actor.userId : null,
    // First attempts only: a re-inspection is no second chance to pass the first time.
    x = g.s.one(
      `SELECT count(*) decided,coalesce(sum(result<>'REJECTED'),0) passed,avg((julianday(decided_at)-julianday(requested_for))*1440) minutes FROM qa_inspection_requests
       WHERE company_id=? AND project_id=? AND attempt=1 AND result IS NOT NULL AND decided_at>=? AND decided_at<? AND (? IS NULL OR decided_by=?) AND deleted_at IS NULL`,
      g.s.c,
      g.projectId,
      from,
      to,
      who,
      who,
    ),
    ncrs = sees(g, ncrView, ncrFlag)
      ? g.s.one(
          `SELECT coalesce(sum(found_on>=? AND found_on<?),0) raised,coalesce(sum(closed_at>=? AND closed_at<?),0) closed FROM qa_ncrs
           WHERE company_id=? AND project_id=? AND (? IS NULL OR created_by=?) AND deleted_at IS NULL`,
          day.slice(0, 7) + "-01",
          next,
          from,
          to,
          g.s.c,
          g.projectId,
          who,
          who,
        )
      : null;
  return {
    month: day.slice(0, 7),
    own,
    decided: x.decided,
    passedFirst: x.passed,
    passBp: x.decided ? Math.round((x.passed * 10000) / x.decided) : null,
    // Above 0: after the time asked for.
    averageMinutes: x.decided ? Math.round(x.minutes) : null,
    ncrsRaised: ncrs?.raised ?? null,
    ncrsClosed: ncrs?.closed ?? null,
  };
}
// ---------- the page ----------
function scopeOf(deps, actor, projectId, day) {
  // One project at a time. Without a choice it is the first one of the person.
  const projects = qaProjects(deps, actor, projectId, portalView, portalFlag),
    g = qaScope(deps, actor, projects[0].code, portalView, portalFlag);
  return { ...g, today: g.day, asked: dayOf(day || undefined, "Check the date") ?? g.day };
}
export function getPortal(deps, { actor, query: q = {} }) {
  const g = scopeOf(deps, actor, q.projectId, q.date),
    day = g.asked,
    now = day === g.today,
    own = may(g, requestApprove) && !may(g, ncrDecide) && !may(g, cardRelease),
    reads = sees(g, requestView, requestFlag),
    requests = reads
      ? requestsOf(g, !own, midnight(day), midnight(offset(day, 1)))
      : [],
    // An older request that nobody decided stands on the list of today.
    due = requests.filter(
      (r) => open.includes(r.state) && (now || indiaDay(r.requested_for) === day),
    ),
    pours = sees(g, cardView, pourFlag) ? poursOf(g, day) : null,
    tests = sees(g, testView, testFlag),
    alerts = !tests
      ? []
      : now
        ? testAlerts(g, ["QCE"]).filter((x) => x.alert !== "DUE_TOMORROW" && !x.closing)
        : testsDue(g, { from: day, to: day }).map((x) => ({ ...x, alert: "DUE_TODAY" })),
    rows = [
      ...due.map((r) => inspectRow(g, r)),
      ...(pours?.pours ?? []),
      ...(pours?.checks(new Set(due.map((r) => r.id))) ?? []),
      ...alerts.map((x) => testRow(x, x.alert)),
      ...(now && sees(g, ncrView, ncrFlag) ? ncrRows(g) : []),
    ],
    kept = orderOf(g, day),
    list = ownOrder(walk(rows), kept && JSON.parse(kept.rows_json)),
    week = tests ? testsDue(g, { from: offset(day, 1), to: offset(day, 7) }) : [],
    cubes = [...alerts.filter((x) => x.kind === "cube" && x.alert === "DUE_TODAY"), ...week.filter((x) => x.kind === "cube")];
  return {
    projects: qaProjects(deps, actor, "all", portalView, portalFlag),
    projectId: g.projectId,
    project: g.s.one("SELECT name FROM proj_projects WHERE company_id=? AND code=?", g.s.c, g.projectId).name,
    person: actor.name,
    day,
    isToday: now,
    now: instant(deps),
    tiles: {
      inspect: reads ? due.length : null,
      pours: pours ? rows.filter((r) => r.kind === "CHECK").length : null,
      cubes: tests ? { sets: cubes.reduce((n, x) => n + x.sets, 0), on: cubes[0]?.dueOn ?? null } : null,
      ncrs: sees(g, ncrView, ncrFlag) ? rows.filter((r) => r.kind === "NCR").length : null,
    },
    today: list.map(({ follows: _, ...r }, i) => ({
      ...r,
      // One walk: the next row at the same place.
      samePlace: i > 0 && !!r.place && r.place === list[i - 1].place,
    })),
    // The own order is another one than the walk by time and place.
    ownOrder: !!kept && JSON.parse(kept.rows_json).length > 0,
    done: requests
      .filter((r) => r.decided_at && indiaDay(r.decided_at) === day)
      .map((r) => inspectRow(g, r)),
    witness: requests.filter((r) => r.state === "WITNESS").map((r) => inspectRow(g, r)),
    coming: {
      points: reads ? comingPoints(g, day, !own) : [],
      pours: pours?.coming ?? [],
      tests: week.map((x) => testRow(x, null)),
    },
    materials: tests ? materialsOf(g) : null,
    equipment: tests ? equipmentIn(g).filter((e) => e.word !== "Calibrated") : [],
    activities: reads
      ? listActivities(deps, { actor, query: { projectId: g.projectId } })
          .rows.filter((r) => r.waiting + r.inspecting + r.rejected > 0)
          .map(({ points, ...r }) => ({
            ...r,
            requests: [
              ...new Map(
                points
                  .filter((p) => p.request && ["OPEN", "REJECTED"].includes(p.state))
                  .map((p) => [p.request.id, { ...p.request, state: p.state, partial: p.partial, link: link(rfis, p.request.id) }]),
              ).values(),
            ],
          }))
      : [],
    month: reads ? monthOf(g, day, own) : null,
    handovers: openHandovers(g, !own),
    canHandOver: may(g, requestApprove),
    people: may(g, requestApprove) ? inspectorsOf(g, actor.userId) : [],
  };
}
// The steps of the next three days: with their request, or not asked for yet.
function comingPoints(g, day, all) {
  const last = offset(day, 3),
    mine = ids([g.actor.userId, ...coveredBy(g)]),
    asked = g.s.all(
      `SELECT r.* FROM qa_inspection_requests r WHERE r.company_id=? AND r.project_id=? AND r.state IN ('SUBMITTED','INSPECTING') AND r.requested_for>=? AND r.requested_for<? AND r.deleted_at IS NULL
        AND (? OR r.inspector_id IS NULL OR r.inspector_id IN (SELECT value FROM json_each(?)))`,
      g.s.c,
      g.projectId,
      midnight(offset(day, 1)),
      midnight(offset(last, 1)),
      Number(all),
      mine,
    ),
    planned = g.s.all(
      `SELECT * FROM qa_planned_points WHERE company_id=? AND project_id=? AND state='PLANNED' AND planned_on BETWEEN ? AND ? AND kind NOT IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL`,
      g.s.c,
      g.projectId,
      day,
      last,
      ids(noRequestKinds),
    ),
    lines = linesAt(g, planned.map((p) => p.id)),
    signs = optionOf(g.s, g.projectId, "qa.opt.consultant_witness");
  return [
    ...asked.map((r) => ({
      key: "rfi:" + r.id,
      id: r.id,
      on: indiaDay(r.requested_for),
      at: r.requested_for,
      reference: r.reference,
      title: r.title,
      place: r.location,
      pointType: r.point_type,
      purpose: r.purpose,
      witness: r.consultant_state === "INVITED",
      link: link(rfis, r.id),
    })),
    ...planned.map((p) => ({
      key: "point:" + p.id,
      id: p.id,
      on: p.planned_on,
      at: null,
      reference: null,
      title: p.title,
      place: p.location,
      pointType: p.point_type,
      purpose: p.purpose,
      partial: (lines.get(p.id) ?? []).some((l) => l.state === "CLEARED"),
      witness: signs && !!p.consultant,
      link: null,
    })),
  ].sort((a, b) => a.on.localeCompare(b.on) || byPlace(a.place, b.place) || byPlace(a.title, b.title));
}
const key = /^(?:rfi|card|test|ncr):[\w:-]{1,80}$/;
// The own order of the day. An empty list goes back to the walk by time and place.
export function putOrder(deps, { actor, body: b = {} }) {
  check(b.projectId && b.projectId !== "all", 422, "Choose one project");
  const g = scopeOf(deps, actor, b.projectId, b.date),
    list = b.rows;
  check(
    Array.isArray(list) &&
      list.length <= 200 &&
      list.every((k) => typeof k === "string" && key.test(k)) &&
      new Set(list).size === list.length,
    422,
    "Check the order of the list",
  );
  return atomic(deps.db, () => {
    g.s.save(
      orders,
      { project_id: g.projectId, user_id: actor.userId, day: g.asked, rows_json: JSON.stringify(list) },
      orderOf(g, g.asked),
    );
    return getPortal(deps, { actor, query: { projectId: g.projectId, date: g.asked } });
  });
}
export const routes = [
  ["get", "/qa/portal", portalView, getPortal],
  ["put", "/qa/portal/order", portalView, putOrder],
];
