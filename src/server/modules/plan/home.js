import {
  financeCard,
  frozen,
  visible as baselineVisible,
} from "./revisions.js";
import { offset } from "../updates/store.js";
import { buildHome } from "../../platform/widgets/home.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { current } from "../bud/service.js";
import { ledger } from "../bud/ledger.js";
import { scope, rows, protocol, view } from "./service.js";
import { holdingQueries } from "../engg/queryPages.js";
import { todayIST } from "../../../shared/today.js";
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
const displayDate = (
  date,
  options = { day: "numeric", month: "short", year: "numeric" },
) =>
  new Date(date).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
const steps = ["Draft", "Check", "Approve", "Baseline", "Track", "Update"];
export function board(g) {
  const project = g.projectId,
    docs = rows(g, "documents"),
    schedule = docs.find(
      (d) => d.kind === "SCHEDULE" && d.state === "APPROVED",
    );
  if (!schedule) return null;
  const meta = JSON.parse(schedule.payload),
    activities = rows(g, "activities").filter(
      (a) => a.schedule_id === schedule.id,
    );
  const issues = rows(g, "constraints").filter((c) =>
    ["OPEN", "STOPPED"].includes(c.state),
  );
  const codes = new Map(rows(g, "activities").map((a) => [a.id, a.code]));
  // A technical query holds its activity until it is closed.
  const held = new Set(holdingQueries(g).map((q) => q.activityCode));
  const lookahead = activities
    .filter((a) => !a.milestone && a.starts >= meta.from && a.starts <= meta.to)
    .map((a) => ({
      ...a,
      ready:
        !held.has(a.code) &&
        !issues.some((c) => codes.get(c.activity_id) === a.code),
    }));
  return { project, docs, schedule, meta, activities, issues, lookahead };
}
function projectData(g, p) {
  const info = board(g);
  if (!info) return null;
  const { project, docs, schedule, meta, activities, issues, lookahead } = info;
  const showBaseline = baselineVisible(g);
  const base = showBaseline
    ? docs.find((d) => d.kind === "BASELINE" && d.state === "APPROVED")
    : undefined;
  const dates = frozen(g, base);
  const visible = (kind) =>
    kind === "BASELINE"
      ? showBaseline
      : kind === "WEEKLY" || kind === "DELAY"
        ? can(
            g.actor,
            kind === "WEEKLY" ? "plan.weekly_plan.view" : "plan.delay.view",
            { projectId: project },
          ) &&
          isEnabled(
            g.deps.db,
            kind === "WEEKLY" ? "ff.plan.p1304" : "ff.plan.p1305",
            g.deps.config.mode,
            g.s.c,
          )
        : true;
  const waiting = docs.filter(
      (d) => d.state === "SUBMITTED" && visible(d.kind),
    ),
    pending = waiting.find((d) => d.kind === "BASELINE");
  const milestones = activities
    .filter((a) => a.milestone)
    .map((a) => ({
      ...a,
      days: days(a.finish, dates.get(a.code)?.finish || a.baseline_date),
    }));
  const work = [];
  const add = (id, title, reference, chip, status, due, owner, at, more = {}) =>
    work.push({
      project,
      id,
      title,
      reference,
      chip,
      status,
      due,
      owner,
      stepBar: { steps, at },
      link: "/plan/home?" + new URLSearchParams({ id, project }),
      ...more,
    });
  for (const d of docs.filter(
    (d) => d.created_by === g.s.me && d.state === "RETURNED" && visible(d.kind),
  )) {
    const path = {
      BASELINE: "baselines",
      SCHEDULE: "schedules",
      WEEKLY: "weekly",
      DELAY: "delays",
    }[d.kind];
    add(
      d.id,
      "Sent back to you · " + d.title,
      d.reference,
      "Waiting",
      "Sent back to you",
      todayIST(d.updated_at),
      g.actor.name,
      1,
      {
        kind: d.kind,
        protocol: protocol(g, d),
        link: "/plan/" + path + "?project=" + project,
      },
    );
  }
  for (const d of waiting) {
    const details = JSON.parse(d.payload),
      flow = protocol(g, d),
      w = flow.waitingWith;
    add(
      d.id,
      d.kind === "BASELINE"
        ? "Baseline Rev " +
            d.baseline_no +
            " · " +
            details.revisionType +
            " " +
            details.days +
            " days"
        : d.title,
      d.reference +
        (d.finish_date ? " · completion " + displayDate(d.finish_date) : ""),
      "Waiting",
      "Waiting for " + w.step,
      w.dueBy && todayIST(w.dueBy),
      w.names.join(", "),
      2,
      {
        kind: d.kind,
        protocol: flow,
        finance: financeCard(g, flow),
        reason: d.title,
      },
    );
  }
  for (const a of milestones.filter((x) => x.days > 0))
    add(
      a.id,
      a.title.slice(5),
      a.milestone + " · forecast " + displayDate(a.finish),
      "Late",
      a.days + " days late",
      a.baseline_date,
      meta.owner,
      4,
      { kind: "MILESTONE", action: "Act" },
    );
  for (const c of issues) {
    const stopped = c.state === "STOPPED",
      a = activities.find((x) => x.id === c.activity_id);
    add(
      c.id,
      c.title,
      c.kind + " · " + a?.wbs_code,
      "Stopped",
      stopped ? "Stopped: budget" : "Open",
      c.due,
      g.s.person(c.owner)?.name,
      4,
      {
        kind: c.kind,
        action: stopped ? "Revise budget" : "Chase",
        blocked: stopped,
      },
    );
  }
  for (const d of docs.filter(
    (d) => d.kind === "WEEKLY" && visible(d.kind) && d.state === "APPROVED",
  )) {
    const week = JSON.parse(d.payload);
    if (!week.closed)
      add(
        d.id,
        "Weekly plan week of " + displayDate(week.week),
        d.reference +
          " · recorded to " +
          displayDate(week.recordedTo, { weekday: "short" }),
        "This week",
        "Record " +
          new Date(offset(week.recordedTo, 1)).toLocaleDateString("en-GB", {
            weekday: "short",
            timeZone: "UTC",
          }),
        offset(week.week, 5),
        week.owner,
        5,
        { kind: d.kind, action: "Record", protocol: protocol(g, d) },
      );
  }
  const allowed =
    can(g.actor, "bud.budget.view", { projectId: project }) &&
    isEnabled(g.deps.db, "ff.bud.p1201", g.deps.config.mode, g.s.c);
  const budget = allowed ? current(g) : null;
  const comparisonDate = base?.finish_date || p.end_date;
  const diff = days(schedule.finish_date, comparisonDate);
  const curve = base ? JSON.parse(base.payload).curve : [];
  const actuals = rows(g, "progress")
    .filter((x) => x.schedule_id === schedule.id)
    .sort((x, y) => x.day.localeCompare(y.day));
  return {
    project,
    name: p.name,
    work,
    forecast: schedule.finish_date,
    contract: p.end_date,
    comparisonDate,
    days: diff,
    word: diff > 0 ? "Late" : "On time",
    baseline: base?.baseline_no,
    extension: pending?.finish_date,
    reference: schedule.reference,
    edition: meta.edition,
    dataDate: meta.dataDate,
    budget: budget
      ? { revision: budget.revision, reference: budget.reference }
      : null,
    comparison:
      budget && isEnabled(g.deps.db, "ff.bud.p1203", g.deps.config.mode, g.s.c)
        ? ledger(g, { module: "plan", by: "cost_head" })
        : [],
    milestones,
    risk: milestones.filter((x) => x.days > 0).length,
    ready: lookahead.filter((a) => a.ready).length,
    total: lookahead.length,
    waiting: waiting.length,
    blocked: issues.filter((c) => c.state === "STOPPED").length,
    counts: ["Done", "In progress", "Not started"].map(
      (state) => activities.filter((a) => a.state === state).length,
    ),
    series: actuals.map((a) => ({
      day: a.day,
      actual: a.actual_bp / 100,
      planned:
        curve.find(
          (c) => c.day <= a.day && c.day.slice(0, 7) === a.day.slice(0, 7),
        )?.bp / 100 ||
        curve.filter((c) => c.day <= a.day).at(-1)?.bp / 100 ||
        0,
    })),
    editable: can(g.actor, "plan.schedule.edit", { projectId: project }),
  };
}
export function planHome(deps, actor, projectId = "all", launch = false) {
  const g = scope(deps, actor, projectId);
  return buildHome(actor, {
    module: "plan",
    deps: launch ? undefined : deps,
    projectId,
    sections: {
      permission: view,
      projects: g.available,
      clock: deps.clock,
      load({ projects }) {
        const groups = projects
          .map((p) => projectData({ ...g, projectId: p.code }, p))
          .filter(Boolean);
        const work = groups.flatMap((x) => x.work),
          sum = (k) => groups.reduce((n, r) => n + r[k], 0);
        const late = groups.filter((x) => x.days > 0).length;
        return {
          extra: {
            available: g.available,
            groups,
            blocked: sum("blocked"),
            byProject: Object.fromEntries(
              groups.map((x) => [
                x.project,
                { open: x.work.length, late: x.risk },
              ]),
            ),
          },
          tiles: [
            {
              key: "finish",
              formula:
                "Forecast against baseline or contract completion, or number of projects late",
              days: groups.length === 1 ? groups[0].days : null,
              value: groups.length === 1 ? groups[0].forecast : late,
              word: late ? "Late" : "On time",
              link: "/plan/schedule",
            },
            {
              key: "risk",
              formula: "Milestones forecast after the date in force",
              value: sum("risk"),
              total: groups.reduce((n, x) => n + x.milestones.length, 0),
              link: "/plan/milestones",
            },
            {
              key: "ready",
              formula:
                "Activities in the six-week window without open constraints",
              value: sum("ready"),
              total: sum("total"),
              link: "/plan/lookahead",
            },
            {
              key: "waiting",
              formula: "Submitted planning documents awaiting a decision",
              value: sum("waiting"),
              link: "/plan/approvals",
            },
          ],
          chips: ["All", "Waiting", "Late", "Stopped", "This week"].map(
            (key) => ({
              key,
              count: work.filter((r) => key === "All" || r.chip === key).length,
            }),
          ),
          work,
          chart: groups.map((g) => ({
            project: g.project,
            counts: g.counts,
            series: g.series,
          })),
        };
      },
    },
  });
}
