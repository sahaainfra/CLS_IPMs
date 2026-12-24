import {
  baselineAction,
  compareBaselines,
  revisionInfo,
  frozen,
  visible,
} from "./revisions.js";
import { planningPages } from "../../../shared/planning.js";
import { isEnabled } from "../core/flags.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset } from "../updates/store.js";
import { planning, rows, protocol } from "./service.js";
import { network, days } from "./network.js";
import {
  nodes,
  generator,
  grouped,
  generatePlan,
  clone,
  linkBoq,
} from "./wbs.js";
import {
  projectMilestones,
  milestoneRows,
  summary,
  writeForecast,
} from "./milestones.js";
import { loading } from "./material.js";
import { fieldRead, fieldWrite, constraints } from "./field.js";
export const fieldRoutes = [
  ["get", "/plan/schedules/:id/activities", "plan.schedule.view"],
  ["get", "/plan/schedules/:id/milestones", "plan.schedule.view"],
  ["put", "/plan/activities/:id/boq", "plan.schedule.edit"],
  ["put", "/plan/activities/:id/milestone", "plan.schedule.edit"],
  ["get", "/plan/weekly-plans", "plan.weekly_plan.view"],
  ["get", "/plan/ppc", "plan.weekly_plan.view"],
  ...["weekly/create", "weekly/submit", "weekly/close", "lookahead/save"].map(
    (p) => ["post", "/plan/" + p, "plan.weekly_plan.edit"],
  ),
  ["post", "/plan/weekly/record", "plan.weekly_plan.record"],
  ["post", "/plan/calendars", "plan.calendar.edit"],
  ["post", "/plan/delays", "plan.delay.edit"],
  ["post", "/plan/delays/submit", "plan.delay.edit"],
  ["post", "/plan/tia/preview", "plan.delay.analyse"],
  ["post", "/plan/tia/save", "plan.delay.analyse"],
];
const edit = "plan.schedule.edit",
  manage = "plan.constraint.edit";
const pages = planningPages.map(([name, , right, flag]) => [
  name === "lookahead" ? "lookahead/board" : name,
  right,
  flag,
]);
export const reads = pages.map(([name, right]) => [
  "get",
  "/plan/" + name,
  right,
]);
export const writes = [
  ["schedules/version", edit],
  ["schedules/calculate", edit],
  ["schedules/submit", edit],
  ["gantt/edit", edit],
  ["gantt/undo", edit],
  ["generate/preview", edit],
  ["generate", edit],
  ["import/preview", "plan.schedule.import"],
  ["import", "plan.schedule.import"],
  ["constraints", manage],
  ["constraints/clear", manage],
  ["constraints/waive", manage],
].map(([name, right]) => ["post", "/plan/" + name, right]);
const labels = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  APPROVED: "Approved",
  RETURNED: "Returned for correction",
  CANCELLED: "Cancelled",
  SUPERSEDED: "Superseded",
  OPEN: "Open",
  STOPPED: "Stopped at budget gate",
  CLOSED: "Cleared",
  WAIVED: "Waived",
};
export const revisionRoutes = [
  ["get", "/plan/baselines/compare", "plan.baseline.view"],
  ...["", "/preview", "/amend", "/submit", "/cancel", "/withdraw"].map((p) => [
    "post",
    "/plan/baselines" + p,
    "plan.baseline.create",
  ]),
];
const constraintKinds = [
  "Drawing",
  "RFI",
  "Submittal",
  "Material",
  "Labour",
  "Plant",
  "Permit",
  "Predecessor",
  "Client approval",
  "Access",
];
const allowed = (g, right) => can(g.actor, right, { projectId: g.projectId });
export function guard(g, path) {
  if (["ppc", "weekly-plans", "lookahead/save"].includes(path)) path = "weekly";
  const flag = pages.find(([k]) => path === k || path.startsWith(k + "/"))?.[2];
  if (flag)
    check(
      isEnabled(g.deps.db, flag, g.deps.config.mode, g.s.c),
      404,
      "Page disabled",
    );
}
function graph(g, d) {
  const of = (t) => rows(g, t).filter((a) => a.schedule_id === d.id);
  return network(
    of("activities"),
    of("links"),
    g.projects.find((p) => p.code === g.projectId).end_date,
  );
}
function histogram(tasks) {
  const totals = new Map();
  for (const a of tasks.filter((t) => !t.milestone)) {
    const month = a.starts.slice(0, 7),
      resource = a.unit
        ? a.title.split(" · ")[0].replace(/\s+(P\d+|\d+)$/, "")
        : "Activity starts",
      unit = a.unit || "activities";
    const key = JSON.stringify([month, resource, unit]);
    if (!totals.has(key))
      totals.set(key, { month, resource, unit, quantity: 0 });
    totals.get(key).quantity += (a.quantity_milli ?? 1000) / 1000;
  }
  return [...totals.values()].sort((a, b) => a.month.localeCompare(b.month));
}
function variance(g, tasks, base, only) {
  const original = frozen(g, base),
    source = [...original.values()];
  const codes = new Set(tasks.map((a) => a.code));
  const list = [...tasks, ...source.filter((a) => !codes.has(a.code))].map(
    (a) => {
      const old = original.get(a.code),
        removed = !codes.has(a.code),
        planned = old?.finish;
      const delta = planned && !removed ? days(a.finish, planned) : null;
      return {
        ...a,
        planned,
        delta,
        flags: {
          slipped: delta > 0,
          critical: !!a.critical,
          milestones: !!a.milestone,
          changed:
            !!old &&
            !removed &&
            (!!delta || old.starts !== a.starts || old.title !== a.title),
          added: !old,
          removed,
        },
      };
    },
  );
  const counts = { all: list.length };
  for (const k of [
    "slipped",
    "critical",
    "milestones",
    "changed",
    "added",
    "removed",
  ])
    counts[k] = list.filter((a) => a.flags[k]).length;
  check(Object.hasOwn(counts, only), 422, "Unknown variance filter");
  return {
    counts,
    rows: only === "all" ? list : list.filter((a) => a.flags[only]),
  };
}
function group(g, path, q) {
  const project = g.projectId,
    docs = rows(g, "documents"),
    schedules = docs.filter((d) => d.kind === "SCHEDULE");
  const current = schedules.find((d) => d.state === "APPROVED");
  const showBaseline = visible(g);
  const base = showBaseline
    ? docs.find((d) => d.kind === "BASELINE" && d.state === "APPROVED")
    : undefined;
  const d = q.scheduleId
    ? schedules.find((r) => r.id === q.scheduleId)
    : current || schedules.at(-1);
  const canEdit = allowed(g, edit);
  const result = {
    project,
    canEdit,
    name: g.projects.find((p) => p.code === project).name,
    rows: [],
  };
  if (
    ["schedules", "gantt", "milestones", "variance", "baselines"].includes(path)
  )
    Object.assign(result, revisionInfo(g, docs, current, path === "baselines"));
  if (path === "schedules") {
    result.rows = schedules.map((r) => {
      const n = graph(g, r),
        meta = JSON.parse(r.payload);
      return {
        ...r,
        summary: summary(g, n, base),
        payload: undefined,
        label: labels[r.state],
        edition: meta.edition,
        dataDate: meta.dataDate,
        owner: meta.owner,
        baseline: base?.baseline_no,
        waiting:
          showBaseline &&
          docs.some((x) => x.kind === "BASELINE" && x.state === "SUBMITTED"),
        negative: n.negative,
        openEnds: n.openEnds,
        count: n.activities.length,
        critical: n.activities.filter((a) => a.critical).length,
        delta: days(
          n.finish,
          g.projects.find((p) => p.code === project).end_date,
        ),
        maker: r.created_by === g.s.me,
        protocol: protocol(g, r),
      };
    });
    return result;
  }
  if (path === "baselines") return result;
  if (path === "constraints") {
    const tasks = rows(g, "activities");
    result.rows = constraints(g, labels);
    return {
      ...result,
      kinds: constraintKinds.filter(
        (k) => k !== "Material" || allowed(g, "bud.check.use"),
      ),
      manage: allowed(g, manage),
      options: tasks
        .filter((t) => t.schedule_id === current?.id)
        .map((t) => ({ id: t.id, code: t.code, title: t.title })),
    };
  }
  const field = fieldRead(g, path, q, labels);
  if (field)
    return {
      ...result,
      ...field,
      kinds: constraintKinds.filter(
        (k) => k !== "Material" || allowed(g, "bud.check.use"),
      ),
      ...(path === "lookahead/board" ? { manage: allowed(g, manage) } : {}),
    };
  if (path === "generate")
    return {
      ...result,
      ...generator(g, schedules, d),
      reference: d?.reference,
    };
  if (path === "import")
    return { ...result, rows: nodes(g), reference: current?.reference };
  if (!d) return result;
  const n = graph(g, d),
    tasks = n.activities;
  Object.assign(result, {
    summary: summary(g, n, base),
    scheduleId: d.id,
    state: d.state,
    version: d.version,
    dataDate: JSON.parse(d.payload).dataDate,
    reference: d.reference,
    edition: JSON.parse(d.payload).edition,
    editable:
      canEdit &&
      d.created_by === g.s.me &&
      ["DRAFT", "RETURNED"].includes(d.state),
    undo: !!JSON.parse(d.payload).undo,
    openEnds: n.openEnds,
    negative: n.negative,
  });
  if (["activities", "milestones"].includes(path)) {
    const compared = variance(g, tasks, base, "all").rows.filter(
      (t) => !t.flags.removed,
    );
    if (path === "milestones")
      return { ...result, ...milestoneRows(g, compared, base) };
    check(!q.groupBy || q.groupBy === "wbs", 422, "Group by WBS");
    if (
      allowed(g, "plan.weekly_plan.view") &&
      isEnabled(g.deps.db, "ff.plan.p1304", g.deps.config.mode, g.s.c)
    ) {
      const lines = rows(g, "commitments");
      for (const t of compared)
        t.commitments = lines
          .filter((l) => l.activity_id === t.id)
          .map((l) => l.id);
    }
    const sections = grouped(g, compared);
    return { ...result, sections, rows: q.groupBy ? sections : compared };
  }
  if (path === "variance" && q.previewId) {
    check(base, 409, "No baseline in force");
    const diff = compareBaselines(g, {
      a: base.id,
      b: q.previewId,
      by: "activity",
      only: q.only,
    });
    return { ...result, ...diff, baselineId: base.id };
  }
  if (path === "variance")
    return {
      ...result,
      baselineId: base?.id,
      ...variance(g, tasks, base, q.only || "all"),
    };
  result.rows =
    path === "histogram"
      ? histogram(tasks)
      : path === "critical"
        ? tasks
            .filter((a) => a.critical && a.state !== "Done")
            .sort((a, b) => a.starts.localeCompare(b.starts))
        : tasks;
  return result;
}
export function readPages(g, path, q) {
  if (q.scheduleId)
    check(
      valid(q.scheduleId) && g.projectId !== "all",
      422,
      "Choose one project",
    );
  const groups = g.projects.map((p) =>
    group({ ...g, projectId: p.code }, path, q),
  );
  if (q.scheduleId)
    check(groups[0].scheduleId === q.scheduleId, 404, "Schedule unavailable");
  return { groups, rows: groups.flatMap((p) => p.rows) };
}
function prepare(g, b) {
  const codes = new Set(nodes(g).map((n) => n.code));
  const tasks = [],
    links = [];
  check(
    Array.isArray(b.lines) && b.lines.length <= 500,
    422,
    "Choose up to 500 rows",
  );
  const seen = new Set();
  for (const [i, r] of b.lines.entries()) {
    check(
      valid(r?.code) &&
        !seen.has(r.code) &&
        valid(r.title) &&
        codes.has(r.wbs) &&
        date(r.start) &&
        date(r.finish) &&
        r.finish >= r.start,
      422,
      "Check row " + (i + 2) + " including WBS, dates and unique code",
    );
    seen.add(r.code);
    tasks.push({
      code: r.code,
      title: r.title,
      wbs_code: r.wbs,
      starts: r.start,
      finish: r.finish,
      state: "Not started",
      late: 0,
    });
    if (r.predecessor) links.push([r.predecessor, r.code]);
  }
  check(
    tasks.length && valid(b.title) && b.title.length <= 160,
    422,
    "Enter a name and choose activities",
  );
  const lookup = new Map(tasks.map((t) => [t.code, t]));
  for (const [before, after] of links)
    check(
      lookup.get(before)?.finish < lookup.get(after).starts,
      422,
      "A predecessor must finish before its successor",
    );
  network(
    tasks,
    links.map(([predecessor, successor]) => ({ predecessor, successor })),
  );
  return { tasks, links };
}
function calculate(g, d, payload) {
  const n = graph(g, d);
  for (const a of n.activities) {
    const old = g.s.find("plan_activities", a.id);
    if (old.critical !== a.critical)
      g.s.save("plan_activities", { critical: a.critical }, old);
  }
  g.s.save(
    "plan_documents",
    { payload: JSON.stringify(payload), finish_date: n.finish },
    d,
  );
  return {
    id: d.id,
    finish: n.finish,
    negative: n.negative,
    openEnds: n.openEnds,
  };
}
export function writePage(g, path, b, right) {
  const { s, projectId } = g;
  check(
    b && typeof b === "object" && !Array.isArray(b),
    422,
    "Invalid request",
  );
  check(projectId !== "all", 422, "Choose a project");
  const svc = planning(g.deps, g.actor, projectId, right);
  if (path === "baselines" || path.startsWith("baselines/"))
    return baselineAction(g, path, b, svc);
  const field = fieldWrite(g, path, b, svc, labels, graph);
  if (field) return field;
  if (path === "constraints") {
    check(
      valid(b.title) && constraintKinds.includes(b.kind) && valid(b.activityId),
      422,
      "Check activity and type",
    );
    const t = s.find("plan_activities", b.activityId);
    check(
      t?.project_id === projectId &&
        s.find("plan_documents", t.schedule_id)?.state === "APPROVED",
      422,
      "Choose an approved activity",
    );
    const request =
      b.kind === "Material"
        ? {
            wbsCode: t.wbs_code,
            item: b.item || t.title,
            quantityMilli: Number(
              b.quantityMilli ??
                (b.quantity
                  ? Math.round(Number(b.quantity) * 1000)
                  : t.quantity_milli),
            ),
            amountPaise: Number(
              b.amountPaise ?? Math.round(Number(b.cost || 0) * 100),
            ),
            unit: t.unit,
          }
        : null;
    if (request && b.materialMonth) {
      check(allowed(g, "plan.resource.view"), 403, "Resource access required");
      const line = loading(g, t.schedule_id).rows.find(
        (r) =>
          r.kind === "Material" &&
          r.ids.includes(t.id) &&
          r.item === request.item &&
          r.month === b.materialMonth,
      );
      check(line?.gate.blocked, 409, "Refresh the material gate");
      Object.assign(request, {
        fromMonth: b.materialMonth,
        quantityMilli:
          line.quantityMilli + line.reservedMilli + line.gate.plannedMilli,
        reservedMilli: line.reservedMilli + line.gate.plannedMilli,
        amountPaise: line.amountPaise + line.gate.plannedPaise,
        unit: line.unit,
      });
    }
    return { id: svc.constraint(t.id, b.kind, b.title, s.me, b.due, request) };
  }
  if (path.startsWith("constraints/")) {
    const c = rows(g, "constraints").find((r) => r.id === b.id);
    check(c, 404, "Unknown constraint");
    check(
      c.version === b.version && c.state === "OPEN",
      409,
      "Only open constraints can be resolved. Budget stops require an approved budget.",
    );
    const state = path.endsWith("clear") ? "CLOSED" : "WAIVED";
    s.save("plan_constraints", { state }, c);
    return { id: c.id, label: labels[state] };
  }
  const schedules = rows(g, "documents").filter((d) => d.kind === "SCHEDULE");
  const d = schedules.find((x) => x.id === b.id);
  if (path.startsWith("generate"))
    return generatePlan(g, b, schedules, svc, path.endsWith("preview"));
  if (path.startsWith("activities/")) {
    const t = rows(g, "activities").find((a) => a.id === b.activityPathId);
    const draft = schedules.find((x) => x.id === t?.schedule_id);
    check(t && draft, 404, "Activity unavailable");
    check(
      draft.created_by === s.me &&
        draft.state === "DRAFT" &&
        t.version === b.version,
      409,
      "Edit your current draft",
    );
    if (path.endsWith("boq")) return linkBoq(g, t, b);
    check(allowed(g, "proj.project.view"), 403, "Project view required");
    const m = projectMilestones(g).find((r) => r.id === b.projectMilestoneId);
    check(
      t.milestone &&
        m &&
        !rows(g, "activities").some(
          (a) =>
            a.schedule_id === draft.id &&
            a.project_milestone_id === m.id &&
            a.id !== t.id,
        ),
      422,
      "Choose an unlinked project milestone",
    );
    return {
      id: s.save(
        "plan_activities",
        {
          project_milestone_id: m.id,
          milestone: m.code,
          contract_date: m.due_on,
        },
        t,
      ),
    };
  }
  if (path === "schedules/version" || path.startsWith("import")) {
    const origin =
      path === "schedules/version"
        ? d
        : schedules.find((x) => x.state === "APPROVED");
    const copying = path === "schedules/version";
    if (copying)
      check(
        origin?.state === "APPROVED" && origin.version === b.version,
        409,
        "Choose the current approved schedule",
      );
    const { tasks, links } = copying
      ? {
          tasks: rows(g, "activities")
            .filter((t) => t.schedule_id === d.id)
            .map(clone),
          links: rows(g, "links")
            .filter((t) => t.schedule_id === d.id)
            .map((t) => [t.predecessor, t.successor]),
        }
      : prepare(g, b);
    if (path.endsWith("preview")) return { rows: tasks, links: links.length };
    check(
      !schedules.some((r) =>
        ["DRAFT", "RETURNED", "SUBMITTED"].includes(r.state),
      ),
      409,
      "Finish the open schedule first",
    );
    const edition =
      Math.max(0, ...schedules.map((r) => JSON.parse(r.payload).edition)) + 1;
    const meta = origin
      ? JSON.parse(origin.payload)
      : {
          dataDate: tasks[0].starts,
          from: tasks[0].starts,
          to: offset(tasks[0].starts, 41),
        };
    const id = svc.create(
      "SCHEDULE",
      (copying ? origin.title.replace(/ · v\d+$/, "") : b.title) +
        " · v" +
        edition,
      { ...meta, owner: g.actor.name, edition, undo: null },
    );
    svc.generate(id, tasks, links);
    return { id, edition };
  }
  check(d, 404, "Schedule unavailable");
  check(d.version === b.version, 409, "Refresh this version");
  const meta = JSON.parse(d.payload);
  if (path === "schedules/calculate" && d.state === "APPROVED") {
    const { finish, negative, openEnds, activities } = graph(g, d);
    writeForecast(g, activities);
    return { id: d.id, finish, negative, openEnds };
  }
  check(d.created_by === s.me, 403, "Maker only");
  check(
    ["DRAFT", "RETURNED"].includes(d.state),
    409,
    "Start a new version to make changes",
  );
  if (path === "schedules/submit") {
    const tasks = graph(g, d).activities;
    const lookup = new Map(tasks.map((t) => [t.code, t]));
    check(
      tasks.every((t) =>
        t.predecessors.every((k) => lookup.get(k).finish < t.starts),
      ),
      422,
      "Correct overlapping dependencies before submission",
    );
    return svc.submit(d.id);
  }
  if (path === "gantt/edit" || path === "gantt/undo") {
    const undo = path.endsWith("undo"),
      input = undo ? meta.undo : b;
    const t = rows(g, "activities").find(
      (a) => a.schedule_id === d.id && a.id === input?.activityId,
    );
    check(t, 422, "Choose an activity");
    if (input.link) {
      const old = rows(g, "links").find(
        (l) =>
          l.schedule_id === d.id &&
          l.predecessor === input.link &&
          l.successor === t.code,
      );
      if (undo) {
        check(old, 409, "Link changed");
        s.save("plan_links", { deleted_at: new Date().toISOString() }, old);
      } else {
        check(!old && valid(input.link), 422, "Choose a new predecessor");
        const previous = s.one(
          "SELECT * FROM plan_links WHERE company_id=? AND schedule_id=? AND predecessor=? AND successor=?",
          s.c,
          d.id,
          input.link,
          t.code,
        );
        s.save(
          "plan_links",
          {
            project_id: projectId,
            schedule_id: d.id,
            predecessor: input.link,
            successor: t.code,
            deleted_at: null,
          },
          previous || null,
        );
      }
    } else {
      check(
        date(input.start) &&
          Number.isInteger(input.duration) &&
          input.duration > 0 &&
          input.duration <= 3650,
        422,
        "Check dates and duration",
      );
      s.save(
        "plan_activities",
        {
          starts: input.start,
          finish: offset(input.start, input.duration - 1),
        },
        t,
      );
    }
    meta.undo = undo
      ? null
      : {
          activityId: t.id,
          start: t.starts,
          duration: days(t.finish, t.starts) + 1,
          link: input.link || null,
        };
  }
  return calculate(g, d, meta);
}
