// The permits of the next days: the work of the desk, the activities of the look-ahead and
// the booked cranes, each day on its own, with the permit that is there or not. And the
// safety part of one activity or work item.
import { jsaCreate, permitCreate, permitFlag, permitNow, permitStates, permitTimes, riskFlag, riskView } from "../../../shared/hse.js";
import { needWords } from "../../../shared/hseRisk.js";
import { isEnabled } from "../core/flags.js";
import { calendarFor } from "../core/calendar.js";
import { dayOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { midnight } from "../qa/service.js";
import { may } from "../site/service.js";
import { openItem } from "../site/workItems.js";
import { instant, offset } from "../updates/store.js";
import { jsaFor } from "./jsa.js";
import { permitNeeds } from "./needs.js";
import { isHighRisk } from "./permitTypes.js";
import { hseProjects, hseScope, placeKey } from "./service.js";
const most = 400,
  openStates = "'ASSIGNED','ACCEPTED','WORKING','BLOCKED','RETURNED','ON_HOLD'";
// The days of a site between two days, without the weekly off and the holidays.
const workDays = (g, from, to) => (from > to ? [] : calendarFor(g.deps, g.s.c).workDates({ project: g.projectId }, from, to));
// ---------- the work of these days ----------
// A work item stands on its own day, also on a Sunday. One that is late goes on, so it
// stands on the first working day of the list.
function itemsOf(g, from, to) {
  const first = workDays(g, from, to)[0] ?? from;
  return g.s
    .all(
      `SELECT * FROM site_work_items WHERE company_id=? AND project_id=? AND kind IN ('PLAN','TASK','FOLLOW_UP') AND state IN (${openStates}) AND deleted_at IS NULL
         AND coalesce(day,due_on)<=? AND (coalesce(day,due_on)>=? OR coalesce(day,due_on)<?) ORDER BY due_on,reference LIMIT ${most}`,
      g.s.c,
      g.projectId,
      to,
      from,
      g.day,
    )
    .map((item) => {
      const day = item.day ?? item.due_on;
      return {
        days: [day < from ? first : day],
        kind: "ITEM",
        id: item.id,
        reference: item.reference,
        title: item.title,
        location: item.location,
        activityId: item.activity_id,
        wbsCode: item.wbs_code,
        item,
      };
    });
}
// The look-ahead of Planning: what starts in its weeks and is not finished.
function activitiesOf(g, from, to) {
  const schedule = g.s.one(
    "SELECT id,payload FROM plan_documents WHERE company_id=? AND project_id=? AND kind='SCHEDULE' AND state='APPROVED' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
    g.s.c,
    g.projectId,
  );
  if (!schedule) return [];
  const look = JSON.parse(schedule.payload);
  return g.s
    .all(
      `SELECT * FROM plan_activities WHERE company_id=? AND schedule_id=? AND coalesce(milestone,'')='' AND coalesce(progress_bp,0)<10000 AND deleted_at IS NULL
         AND starts BETWEEN ? AND ? AND starts<=? AND finish>=? ORDER BY starts,code LIMIT ${most}`,
      g.s.c,
      schedule.id,
      look.from,
      look.to,
      to,
      from,
    )
    .map((a) => ({
      days: workDays(g, a.starts > from ? a.starts : from, a.finish < to ? a.finish : to),
      kind: "ACTIVITY",
      id: a.id,
      reference: a.code,
      title: a.title,
      location: null,
      activityId: a.id,
      wbsCode: a.wbs_code,
    }));
}
// A machine that Plant booked for the site. Only one that lifts needs a permit.
const machinesIn = (g, from, to) =>
  g.s
    .all(
      `SELECT e.number,e.note,e.day,coalesce(e.through_on,e.day) ends,m.id,m.site_tag,m.name FROM plant_entries e JOIN plant_machines m ON m.id=e.machine_id
         WHERE e.company_id=? AND e.project_id=? AND e.kind='allocations' AND e.deleted_at IS NULL AND e.day<=? AND coalesce(e.through_on,e.day)>=?
           AND EXISTS (SELECT 1 FROM wf_instances w WHERE w.company_id=e.company_id AND w.doc_type='PLANT_ENTRY' AND w.doc_id=e.id AND w.status='APPROVED' AND w.deleted_at IS NULL)
         ORDER BY e.day,m.site_tag LIMIT ${most}`,
      g.s.c,
      g.projectId,
      to,
      from,
    )
    .map((e) => ({
      days: workDays(g, e.day > from ? e.day : from, e.ends < to ? e.ends : to),
      kind: "MACHINE",
      id: e.id,
      reference: e.site_tag,
      title: e.name,
      location: e.note,
      machineIds: [e.id],
    }));
// ---------- the permit of a day ----------
// Every permit that touches these days, in one question.
function permitsOf(g, from, to) {
  const at = instant(g.deps),
    rows = isEnabled(g.deps.db, permitFlag, g.deps.config.mode, g.s.c)
      ? g.s.all(
          "SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND valid_from<? AND valid_to>? AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY valid_from DESC,created_at DESC LIMIT 2000",
          g.s.c,
          g.projectId,
          midnight(offset(to, 1)),
          midnight(from),
        )
      : [];
  return (day, type, work) => {
    const from = midnight(day),
      to = midnight(offset(day, 1)),
      place = placeKey(work.location ?? ""),
      found = rows.filter(
        (p) =>
          p.type_code === type &&
          p.valid_from < to &&
          p.valid_to > from &&
          (work.kind === "MACHINE"
            ? JSON.parse(p.machine_ids_json).includes(work.id)
            : (work.item && p.work_item_id === work.id) ||
              (!!work.activityId && p.activity_id === work.activityId) ||
              (!!place && p.location_key === place)),
      ),
      // Refused, closed or over is no permit for this day.
      open = found.find((p) => ["REQUESTED", "ISSUED", "SUSPENDED", "SCHEDULED", "ACTIVE"].includes(permitNow(p, at))),
      p = open ?? found.find((x) => x.state === "REFUSED"),
      state = p ? permitNow(p, at) : "NONE";
    return {
      state,
      word: needWords[state] ?? permitTimes[state] ?? permitStates[state],
      permit: p ? { id: p.id, reference: p.reference } : null,
    };
  };
}
// One row for each day, work and permit type; and the work that no approved HIRA covers.
function needRows(g, from, to, only = null) {
  const items = itemsOf(g, from, to),
    // The work item says more than its activity: on its days it stands for it.
    taken = new Set(items.flatMap((x) => (x.activityId ? x.days.map((d) => d + x.activityId) : []))),
    works = [
      ...items,
      ...activitiesOf(g, from, to).map((x) => ({ ...x, days: x.days.filter((d) => !taken.has(d + x.id)) })),
      ...machinesIn(g, from, to),
    ].filter((x) => x.days.length && (!only || only(x))),
    permit = permitsOf(g, from, to),
    rows = [],
    missing = [];
  for (const work of works) {
    const needs = permitNeeds(g, work),
      shown = {
        projectId: g.projectId,
        kind: work.kind,
        id: work.id,
        reference: work.reference,
        title: work.title,
        location: work.location,
        wbsCode: work.wbsCode ?? null,
      };
    if (!needs.hira && work.kind !== "MACHINE" && work.wbsCode) missing.push({ ...shown, day: work.days[0] });
    if (!needs.types.length) continue;
    const jsa = work.kind === "MACHINE" ? null : jsaFor(g, { workItemId: work.item?.id, activityId: work.activityId, wbsCode: work.wbsCode });
    for (const day of work.days)
      for (const why of needs.why)
        rows.push({
          ...shown,
          day,
          type: why.code,
          why: { by: why.by, value: why.value },
          highRisk: isHighRisk(g, why.code),
          hira: needs.hira,
          jsa: jsa?.reference ?? null,
          ...permit(day, why.code, work),
        });
  }
  return { rows, missing };
}
const byDay = (a, b) => a.day.localeCompare(b.day) || a.projectId.localeCompare(b.projectId) || a.type.localeCompare(b.type) || a.reference.localeCompare(b.reference);
export function listNeeds(deps, { actor, query: q = {} }) {
  const projects = hseProjects(deps, actor, q.projectId, riskView, riskFlag),
    { day: today } = hseScope(deps, actor, projects[0].code, riskView, riskFlag),
    from = dayOf(q.from, "Check the date") ?? offset(today, 1),
    to = dayOf(q.to, "Check the date") ?? offset(from, 2);
  check(from >= today && to >= from && to <= offset(from, 13), 422, "Choose up to 14 days from today");
  const found = projects.map((p) => needRows(hseScope(deps, actor, p.code, riskView, riskFlag), from, to)),
    rows = found.flatMap((x) => x.rows).sort(byDay);
  return {
    from,
    to,
    projects: projects.map((p) => ({
      ...p,
      needed: rows.filter((r) => r.projectId === p.code).length,
      open: rows.filter((r) => r.projectId === p.code && !r.permit).length,
      canAsk: may({ actor, projectId: p.code }, permitCreate),
    })),
    rows,
    missing: found.flatMap((x) => x.missing).sort((a, b) => a.day.localeCompare(b.day) || a.reference.localeCompare(b.reference)),
  };
}
// ---------- one activity, one work item ----------
export function workSafety(deps, { actor, query: q = {} }) {
  const g = hseScope(deps, actor, q.projectId, riskView, riskFlag);
  check(q.workItemId || q.activityId, 422, "Choose the work");
  const { item } = q.workItemId ? openItem(deps, actor, String(q.workItemId)) : {},
    activityId = item ? item.activity_id : String(q.activityId ?? ""),
    activity = activityId ? g.s.find("plan_activities", activityId) : null;
  check(item || activity, 404, "Record not found");
  check((item ?? activity).project_id === g.projectId, 404, "Record not found");
  const needs = permitNeeds(g, { item, activityId, wbsCode: item?.wbs_code ?? activity?.wbs_code }),
    row = needs.hiraRow,
    jsa = jsaFor(g, { workItemId: item?.id, activityId, wbsCode: item?.wbs_code ?? activity?.wbs_code });
  return {
    hira: row ? { id: row.id, reference: row.reference, title: row.title, risk: row.risk, residual: row.residual } : null,
    types: needs.why.map((x) => ({ code: x.code, by: x.by, value: x.value, highRisk: isHighRisk(g, x.code) })),
    jsa: jsa ? { id: jsa.id, reference: jsa.reference, title: jsa.title } : null,
    days: needRows(g, offset(g.day, 1), offset(g.day, 3), (x) => (item ? x.id === item.id : x.activityId === activity.id)).rows.sort(byDay),
    // From an activity the JSA is made on its work item.
    canAsk: may(g, permitCreate),
    canJsa: !!item && !!row && may(g, jsaCreate),
  };
}
export const routes = [
  ["get", "/hse/permit-needs", riskView, listNeeds],
  ["get", "/hse/work-safety", riskView, workSafety],
];
