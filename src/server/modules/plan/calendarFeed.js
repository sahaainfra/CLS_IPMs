import { can } from "../../platform/authz/index.js";
import { calendarFor, registerCalendarFeed } from "../core/calendar.js";
import { isEnabled } from "../core/flags.js";
import { onCalendarDay } from "../core/holidaySources.js";
import { offset, store, today } from "../updates/store.js";
import { board } from "./home.js";
import { projectMilestones } from "./milestones.js";
import { flag, rows, view } from "./service.js";

// Work targets on the calendar of a person: milestones, weekly plan and
// look-ahead lines, and the month's quantities from the approved schedule.
const monthEnd = (month) =>
  offset(offset(month + "-28", 4).slice(0, 8) + "01", -1);
export function months(from, to) {
  const list = [];
  for (
    let m = from.slice(0, 7);
    m <= to.slice(0, 7);
    m = offset(monthEnd(m), 1).slice(0, 7)
  )
    list.push(m);
  return list;
}
const clean = (text) => (text ?? "").trim().toLowerCase();
/** The part of an activity that belongs to one month, in quantity. */
export function monthTarget(calendar, project, a, month, day) {
  const at = { project },
    first = month + "-01",
    last = monthEnd(month);
  if (!a.quantity_milli || a.starts > last || a.finish < first) return null;
  const all = calendar.workingDays(at, a.starts, a.finish),
    start = a.starts > first ? a.starts : first,
    end = a.finish < last ? a.finish : last,
    inside = calendar.workingDays(at, start, end);
  if (!all || !inside) return null;
  const target = Math.round((a.quantity_milli * inside) / all);
  // The progress of an activity is one figure from its start. It is this
  // month's figure only when the activity began in this month.
  const done =
    a.progress_bp != null && a.starts >= first
      ? Math.min(target, Math.round((a.quantity_milli * a.progress_bp) / 10000))
      : null;
  const left = target - (done ?? 0);
  const daysLeft =
    day > last
      ? 0
      : calendar.workingDays(
          at,
          day > start ? day : start,
          day > end ? last : end,
        );
  return {
    month,
    unit: a.unit,
    target: target / 1000,
    done: done === null ? null : done / 1000,
    left: left / 1000,
    workDays: inside,
    daysLeft,
    perDay: left && daysLeft ? Math.round(left / daysLeft) / 1000 : null,
  };
}
registerCalendarFeed("plan", ({ deps, actor, from, to, calendar }) => {
  if (!isEnabled(deps.db, flag, deps.config.mode, actor.companyId)) return [];
  const s = store(deps, actor),
    day = today(deps),
    items = [];
  const gang = s.one(
    "SELECT p.gang FROM hr_people p JOIN iam_users u ON u.staff_id=p.id AND u.company_id=p.company_id WHERE u.company_id=? AND u.id=? AND p.deleted_at IS NULL",
    s.c,
    s.me,
  )?.gang;
  const names = new Set([clean(actor.name), clean(gang)].filter(Boolean));
  for (const p of s.all(
    "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
  )) {
    const project = p.code,
      everything = can(actor, view, { projectId: project });
    if (!everything && !actor.roles.some((r) => r.projectId === project))
      continue;
    const g = { s, deps, actor, projectId: project },
      link = (path) =>
        everything ? "/plan/" + path + "?project=" + project : undefined;
    const inside = (d) => d && d >= from && d <= to;
    for (const m of projectMilestones(g)) {
      if (m.actual) continue;
      if (inside(m.due_on))
        items.push({
          id: m.id + ":contract",
          date: m.due_on,
          kind: "MILESTONE",
          title: m.title,
          detail: "Contract date",
          project,
          link: link("milestones"),
        });
      if (m.forecast_date !== m.due_on && inside(m.forecast_date))
        items.push({
          id: m.id + ":forecast",
          date: m.forecast_date,
          kind: "MILESTONE",
          title: m.title,
          detail: "Forecast date",
          project,
          link: link("milestones"),
        });
    }
    const info = board(g);
    if (!info) continue;
    const mine = (a) => everything || names.has(clean(a.crew));
    const tasks = new Map(rows(g, "activities").map((a) => [a.id, a]));
    const plans = new Set(
      info.docs
        .filter((d) => d.kind === "WEEKLY" && d.state === "APPROVED")
        .map((d) => d.id),
    );
    const planned = new Set();
    for (const l of rows(g, "commitments")) {
      const a = tasks.get(l.activity_id);
      if (!a || !plans.has(l.weekly_id) || !inside(l.planned_on) || !mine(a))
        continue;
      planned.add(a.code);
      items.push({
        id: l.id,
        date: l.planned_on,
        kind: "WEEKLY",
        title: a.title,
        detail: l.done ? "Done" : (a.crew ?? ""),
        project,
        link: link("weekly"),
      });
    }
    for (const a of info.lookahead)
      if (inside(a.starts) && mine(a) && !planned.has(a.code))
        items.push({
          id: a.id,
          date: a.starts,
          kind: "LOOKAHEAD",
          title: a.title,
          detail: a.crew ?? "",
          project,
          link: link("lookahead"),
        });
    // The month's figures belong to a month view, not to a list of the year.
    if (Date.parse(to) - Date.parse(from) > 45 * 86400000) continue;
    for (const month of months(from, to))
      for (const a of info.activities) {
        if (a.milestone || !mine(a)) continue;
        const target = monthTarget(calendar, project, a, month, day);
        if (target)
          items.push({
            id: a.id + ":" + month,
            kind: "MONTH",
            title: a.title,
            detail: a.code,
            project,
            ...target,
          });
      }
  }
  return items;
});

// A commitment or milestone on a day off: the planner gets one item for it.
// No date is moved.
export function targetsOnDaysOff(deps, a) {
  if (!isEnabled(deps.db, flag, deps.config.mode, a.companyId)) return;
  const s = store(deps, a),
    day = today(deps),
    calendar = calendarFor(deps, s.c),
    current = new Set();
  for (const p of s.all(
    "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
  )) {
    const g = { s, deps, actor: a, projectId: p.code },
      planner = s.role("PLAN", p.code)?.id;
    if (!planner) continue;
    const plans = new Set(
      rows(g, "documents")
        .filter((d) => d.kind === "WEEKLY" && d.state === "APPROVED")
        .map((d) => d.id),
    );
    const tasks = new Map(rows(g, "activities").map((t) => [t.id, t]));
    const dates = [
      ...rows(g, "commitments")
        .filter((l) => plans.has(l.weekly_id) && !l.done)
        .map((l) => [
          l.id,
          l.planned_on,
          tasks.get(l.activity_id)?.title,
          "weekly",
        ]),
      ...projectMilestones(g)
        .filter((m) => !m.actual)
        .map((m) => [m.id, m.forecast_date || m.due_on, m.title, "milestones"]),
    ];
    for (const [id, date, title, path] of dates) {
      if (
        !date ||
        date < day ||
        calendar.isWorkingDay({ project: p.code }, date)
      )
        continue;
      const key = "day-off:" + id + ":" + date;
      current.add(key);
      s.assign(
        key,
        planner,
        p.code,
        "plan",
        "Work target on a day off",
        date + " · " + title,
        date,
        "/plan/" + path + "?project=" + p.code,
      );
    }
  }
  for (const { id } of s.all(
    "SELECT id FROM ui_work_items WHERE company_id=? AND id LIKE 'day-off:%' AND completed_at IS NULL",
    s.c,
  ))
    if (!current.has(id)) s.finish(id);
}
onCalendarDay(targetsOnDaysOff);
