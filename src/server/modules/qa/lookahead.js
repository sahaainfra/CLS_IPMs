// The inspections of the coming days (qa.opt.inspection_lookahead): the planned points of
// the ITPs and the requests that wait, by day and by Quality Engineer, against what one
// person can do in a day. The day of a point is its own one, else the start of its
// activity in the approved schedule.
import { additionFlag, cardKinds, itpCreate, pointTypes, portalView, reportView, requestApprove } from "../../../shared/qa.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { dayOf, textOf } from "../engg/service.js";
import { may, nameOf, sameVersion } from "../site/service.js";
import { atomic, offset, store, today } from "../updates/store.js";
import { needed, projectsWith } from "./additions.js";
import { inspectorsOf } from "./handovers.js";
import { optionOf } from "./options.js";
import { indiaDay, midnight, onlineOnly, qaRecord } from "./service.js";
const option = "qa.opt.inspection_lookahead",
  // Three weeks, as the look-ahead of Planning.
  span = 21,
  width = 7;
const isDay = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v);
// The people who do not inspect on a day, with the one who does it for them.
const coversOf = (g, from, to) =>
  g.s.all(
    "SELECT from_user,to_user,from_on,to_on FROM qa_handovers WHERE company_id=? AND project_id=? AND ended_at IS NULL AND from_on<=? AND to_on>=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    to,
    from,
  );
function itemsOf(g, from, to) {
  const covers = coversOf(g, from, to),
    onDay = (person, day) => covers.find((h) => h.from_user === person && h.from_on <= day && h.to_on >= day)?.to_user ?? person,
    witness = optionOf(g.s, g.projectId, "qa.opt.consultant_witness"),
    people = inspectorsOf(g, ""),
    // Who is named on no request yet: only where one person can be meant.
    only = people.length === 1 ? people[0].id : null,
    points = g.s.all(
      `SELECT p.*,a.code activity_code,a.starts,coalesce(p.planned_on,a.starts) due FROM qa_planned_points p
         LEFT JOIN plan_activities a ON a.id=p.activity_id AND a.deleted_at IS NULL AND a.state<>'Done'
           AND EXISTS(SELECT 1 FROM plan_documents d WHERE d.id=a.schedule_id AND d.kind='SCHEDULE' AND d.state='APPROVED' AND d.deleted_at IS NULL)
        WHERE p.company_id=? AND p.project_id=? AND p.state='PLANNED' AND p.kind NOT IN (SELECT value FROM json_each(?)) AND coalesce(p.planned_on,a.starts) BETWEEN ? AND ? AND p.deleted_at IS NULL ORDER BY due,p.sequence`,
      g.s.c,
      g.projectId,
      JSON.stringify(cardKinds),
      from,
      to,
    ),
    requests = g.s.all(
      `SELECT r.*,i.inspector_id taken_by FROM qa_inspection_requests r LEFT JOIN qa_inspections i ON i.request_id=r.id AND i.deleted_at IS NULL
        WHERE r.company_id=? AND r.project_id=? AND r.state IN ('SUBMITTED','INSPECTING') AND r.requested_for>=? AND r.requested_for<? AND r.deleted_at IS NULL ORDER BY r.requested_for`,
      g.s.c,
      g.projectId,
      midnight(from),
      midnight(offset(to, 1)),
    ),
    // Who inspected at this place before comes again, else who inspected last by this ITP,
    // as long as nobody is named. The page says so.
    before = new Map(
      g.s
        .all(
          `SELECT p.location_key place,p.itp_id itp,r.decided_by person FROM qa_inspection_requests r JOIN qa_planned_points p ON p.id=r.point_id
            WHERE r.company_id=? AND r.project_id=? AND r.decided_by IS NOT NULL AND r.deleted_at IS NULL ORDER BY r.decided_at`,
          g.s.c,
          g.projectId,
        )
        .flatMap((x) => [["at " + x.place, x.person], ["by " + x.itp, x.person]]),
    ),
    inspects = (id) => people.some((p) => p.id === id);
  return [
    ...points.map((p) => {
      const who = [before.get("at " + p.location_key), before.get("by " + p.itp_id)].find(inspects) ?? only;
      return {
        kind: "POINT",
        id: p.id,
        version: p.version,
        title: p.title,
        location: p.location,
        pointType: pointTypes[p.point_type],
        day: p.due,
        fromPlan: !p.planned_on,
        activity: p.activity_code,
        witness: !!p.consultant && !!witness,
        person: who && onDay(who, p.due),
        projectId: g.projectId,
      };
    }),
    ...requests.map((r) => {
      const day = indiaDay(r.requested_for),
        who = r.taken_by ?? r.inspector_id ?? only;
      return {
        kind: "REQUEST",
        id: r.id,
        reference: r.reference,
        title: r.title,
        location: r.location,
        pointType: pointTypes[r.point_type],
        day,
        at: r.requested_for,
        fromPlan: false,
        activity: null,
        witness: r.consultant_state === "INVITED",
        person: r.taken_by ?? (who && onDay(who, day)),
        projectId: g.projectId,
      };
    }),
  ];
}
const witnessNames = (g) =>
  g.s
    .all(
      "SELECT DISTINCT u.name FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id WHERE u.company_id=? AND a.role_code='CONSULTANT' AND (a.project_id IS NULL OR a.project_id=?) AND a.deleted_at IS NULL AND u.deleted_at IS NULL ORDER BY u.name",
      g.s.c,
      g.projectId,
    )
    .map((u) => u.name);
export function getLookahead(deps, { actor, query: q = {} }) {
  const projects = projectsWith(deps, actor, q.projectId, reportView, option),
    s = store(deps, actor),
    day = today(deps),
    first = q.from === undefined || q.from === "" ? day : q.from;
  check(isDay(first) && first >= day && first <= offset(day, span - 1), 422, "Choose a day of the next three weeks");
  const days = Array.from({ length: width }, (_, i) => offset(first, i)).filter((d) => d < offset(day, span)),
    scopes = projects.map((p) => ({ deps, actor, s, projectId: p.code, day })),
    names = new Map(scopes.map((g) => [g.projectId, witnessNames(g)])),
    limits = new Map(scopes.map((g) => [g.projectId, needed(g, option).perDay])),
    items = scopes.flatMap((g) => itemsOf(g, days[0], days.at(-1))),
    people = new Map();
  for (const g of scopes)
    for (const p of inspectorsOf(g, "")) {
      const x = people.get(p.id) ?? { id: p.id, name: p.name, projects: [], capacity: Infinity };
      x.projects.push(g.projectId);
      // One person has one day: where two projects differ, the smaller figure counts.
      x.capacity = Math.min(x.capacity, limits.get(g.projectId));
      people.set(p.id, x);
    }
  const row = (who) => {
      const cells = days.map((d) => {
        const list = items.filter((i) => i.day === d && (i.person ?? null) === (who?.id ?? null)),
          seen = list.filter((i) => i.witness);
        return {
          day: d,
          count: list.length,
          over: !!who && list.length > who.capacity,
          witnesses: seen.length,
          witnessNames: [...new Set(seen.flatMap((i) => names.get(i.projectId)))],
          items: list.map(({ person: _p, ...i }) => i),
        };
      });
      return {
        id: who?.id ?? null,
        name: who?.name ?? null,
        capacity: who?.capacity ?? null,
        projects: who?.projects ?? [],
        mine: who?.id === actor.userId,
        cells,
      };
    },
    rows = [...people.values()].sort((a, b) => a.name.localeCompare(b.name)).map(row),
    open = row(null);
  // A request may be with a person who is no Quality Engineer of the project any more.
  for (const id of new Set(items.map((i) => i.person).filter((p) => p && !people.has(p))))
    rows.push(row({ id, name: nameOf(s, id), capacity: Math.min(...limits.values()), projects: [] }));
  return {
    today: day,
    first: days[0],
    last: days.at(-1),
    until: offset(day, span - 1),
    days,
    rows,
    // Nobody is named for these yet.
    open: open.cells.some((c) => c.count) ? open : null,
    can: {
      handOver: projects.some((p) => can(actor, portalView, { projectId: p.code }) && can(actor, requestApprove, { projectId: p.code })),
      move: projects.filter((p) => can(actor, itpCreate, { projectId: p.code })).map((p) => p.code),
    },
  };
}
// A point goes to another day. Nothing else of it changes: it holds what it held before.
export function movePoint(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(deps, actor, "qa_planned_points", params?.id, itpCreate, additionFlag);
  needed(g, option);
  onlineOnly(b);
  sameVersion(row, b, () => ({ id: row.id, version: row.version, plannedOn: row.planned_on }));
  check(row.state === "PLANNED" && may(g, itpCreate), 409, "This point is asked for or done already");
  const day = dayOf(b.plannedOn, "Check the date", { needed: true });
  check(day >= g.day, 422, "Check the date");
  const reason = textOf(b.reason, "Give a reason", { needed: true, most: 300 });
  return atomic(deps.db, () => {
    g.s.save("qa_planned_points", { planned_on: day, moved_reason: reason }, row);
    const now = g.s.find("qa_planned_points", row.id);
    return { id: now.id, version: now.version, plannedOn: now.planned_on };
  });
}
export const routes = [
  ["get", "/qa/lookahead", reportView, getLookahead],
  ["post", "/qa/lookahead/points/:id", itpCreate, movePoint],
];
