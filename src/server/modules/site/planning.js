// The daily planning: the work of one day, and what was done against the plan in
// the last seven days and in the month, by unit. Quantities of different units are
// never added up. The approved weekly plan puts its work on the desk here.
import {
  deskFlag as flag,
  deskView,
  doneStates,
} from "../../../shared/site.js";
import { planningPath } from "../../../shared/siteDesk.js";
import { on } from "../../platform/events/index.js";
import { defaultDrawingRefs } from "../engg/drawingRefs.js";
import { dayOf } from "../engg/service.js";
import { isEnabled } from "../core/flags.js";
import { offset, store } from "../updates/store.js";
import { deskRows, deskScopesOf, run, visibleItems } from "./desk.js";
import { optionOf } from "./options.js";
import { hasRole } from "./service.js";
import { createItem, endDelegations } from "./workItems.js";
const done = doneStates.map((x) => `'${x}'`).join();
// Work without a day of its own counts on the day it is due.
const onDay = "coalesce(i.day,i.due_on)";
export function getPlanning(deps, { actor, query: q = {} }) {
  const scopes = deskScopesOf(deps, actor, q.projectId),
    { s, day: today } = scopes[0],
    day = dayOf(q.day, "Check the date") ?? today,
    { where, args } = visibleItems(scopes);
  for (const g of scopes) endDelegations(deps, actor, g.projectId);
  const base = {
      ...args,
      c: s.c,
      me: actor.userId,
      day,
      week: offset(today, -6),
      month: today.slice(0, 7) + "-01",
      today,
    },
    plan = `${where} AND i.kind='PLAN'`,
    // What was not finished on its day is still to be done.
    rows = run(
      s,
      "all",
      `SELECT i.* FROM site_work_items i WHERE ${plan} AND (${onDay}=:day OR (${onDay}<:day AND i.state NOT IN (${done}))) ORDER BY ${onDay},i.reference LIMIT 200`,
      base,
    ),
    totals = (from) =>
      run(
        s,
        "all",
        `SELECT i.unit,sum(i.planned_milli) planned,sum(coalesce(i.actual_milli,0)) actual,count(*) items FROM site_work_items i
         WHERE ${plan} AND i.state<>'REJECTED' AND i.planned_milli IS NOT NULL AND ${onDay} BETWEEN :${from} AND :today GROUP BY i.unit ORDER BY i.unit`,
        base,
      );
  return {
    today,
    tomorrow: offset(today, 1),
    day,
    projects: scopes.map((g) => ({ code: g.projectId, name: g.name })),
    rows: deskRows(scopes, rows).map((r) => ({
      ...r,
      carried: (r.day ?? r.due) < day,
    })),
    week: { from: base.week, to: today, units: totals("week") },
    month: { from: base.month, to: today, units: totals("month") },
  };
}
// ---------- the weekly plan ----------
// One item for each line of the approved plan, for the Site Engineer of the
// project, checked by the Construction Manager. The plan holds the activity, its
// day and its gang. The quantity of a day is not in it, so nobody invents one: it
// is there only when the whole activity is one day long.
on("plan.weekly_plan.approved", (p, actor, deps) => {
  const s = store(deps, actor);
  // `beforeDesk`: the demo approves its older plans before its desk is in use.
  if (
    deps.beforeDesk ||
    !isEnabled(deps.db, flag, deps.config.mode, actor.companyId) ||
    !optionOf(s, p.projectId, "site.opt.desk_from_weekly_plan")
  )
    return;
  const maker = [actor, s.person(p.makerId)].find(
      (u) =>
        u &&
        ["PM", "CM", "SE"].some((r) => hasRole(u, r, p.projectId)),
    ),
    owner = s.role("SE", p.projectId),
    reviewer = s.role("CM", p.projectId);
  if (!maker || !owner) return;
  const lines = s.all(
    `SELECT c.id,c.planned_on,a.id activity_id,a.title,a.wbs_code,a.crew,a.starts,a.finish,a.quantity_milli,a.unit,l.name location FROM plan_commitments c JOIN plan_activities a ON a.id=c.activity_id
     LEFT JOIN proj_sites l ON l.id=a.location_id WHERE c.company_id=? AND c.weekly_id=? AND c.deleted_at IS NULL ORDER BY c.planned_on,a.code`,
    s.c,
    p.docId,
  );
  for (const l of lines) {
    const whole = l.starts === l.finish && l.quantity_milli && l.unit;
    createItem(deps, {
      actor: maker,
      source: { kind: "WEEKLY_PLAN", id: l.id },
      body: {
        projectId: p.projectId,
        kind: "PLAN",
        title: l.title.slice(0, 200),
        ownerId: owner.id,
        reviewerId: reviewer?.id === owner.id ? undefined : reviewer?.id,
        activityId: l.activity_id,
        wbsCode: l.wbs_code ?? undefined,
        location: l.location ?? undefined,
        foreman: l.crew ?? undefined,
        day: l.planned_on,
        dueOn: l.planned_on,
        evidence: "PHOTO",
        plannedMilli: whole ? l.quantity_milli : undefined,
        unit: whole ? l.unit : undefined,
        drawingRefs: defaultDrawingRefs({
          deps,
          actor: maker,
          projectId: p.projectId,
          wbsCode: l.wbs_code,
          activityId: l.activity_id,
        }),
      },
    });
  }
});
export const routes = [["get", planningPath, deskView, getPlanning]];
