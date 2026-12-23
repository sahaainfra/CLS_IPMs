import { planningPages } from "../../../shared/planning.js";
import { isEnabled } from "../core/flags.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset } from "../updates/store.js";
import { planning, rows, protocol } from "./service.js";
import { network, days } from "./network.js";
import { board } from "./home.js";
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
const kinds = {
  ORIGINAL: "Original",
  EOT: "Time extension (EOT)",
  RESEQUENCE: "Re-sequencing",
  SCOPE: "Scope change",
};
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
const byWeek = (day) => offset(day, -((new Date(day).getUTCDay() + 6) % 7));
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
  const id = base && JSON.parse(base.payload).schedule;
  const source = rows(g, "activities").filter((a) => a.schedule_id === id);
  const original = new Map(source.map((a) => [a.code, a]));
  const codes = new Set(tasks.map((a) => a.code));
  const list = [...tasks, ...source.filter((a) => !codes.has(a.code))].map(
    (a) => {
      const old = original.get(a.code),
        removed = !codes.has(a.code),
        planned =
          old?.milestone &&
          old.contract_date ===
            g.projects.find((p) => p.code === g.projectId).end_date
            ? base.finish_date
            : old?.baseline_date || old?.finish;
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
  const base = docs.find(
    (d) => d.kind === "BASELINE" && d.state === "APPROVED",
  );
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
  if (path === "schedules") {
    result.rows = schedules.map((r) => {
      const n = graph(g, r),
        meta = JSON.parse(r.payload);
      return {
        ...r,
        payload: undefined,
        label: labels[r.state],
        edition: meta.edition,
        dataDate: meta.dataDate,
        owner: meta.owner,
        baseline: base?.baseline_no,
        waiting: docs.some(
          (x) => x.kind === "BASELINE" && x.state === "SUBMITTED",
        ),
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
  if (path === "baselines") {
    result.rows = docs
      .filter((r) => r.kind === "BASELINE")
      .map((r) => {
        const payload = JSON.parse(r.payload),
          flow = protocol(g, r);
        if (!allowed(g, "bud.budget.view")) {
          delete payload.savedPaise;
          delete payload.overheadPaise;
        }
        return {
          ...r,
          payload,
          protocol: flow,
          kindLabel: kinds[payload.revisionType] || "Other",
          label:
            r.state === "APPROVED"
              ? "In force"
              : flow?.waitingWith
                ? "Waiting for " + flow.waitingWith.step
                : labels[r.state],
        };
      });
    return result;
  }
  if (path === "constraints") {
    const tasks = rows(g, "activities");
    result.rows = rows(g, "constraints").map((c) => ({
      ...c,
      kind: c.kind === "Approval" ? "Client approval" : c.kind,
      label: labels[c.state],
      person: g.s.person(c.owner)?.name,
      activity: tasks.find((a) => a.id === c.activity_id)?.title,
    }));
    return {
      ...result,
      kinds: constraintKinds,
      manage: allowed(g, manage),
      options: tasks
        .filter((t) => t.schedule_id === current?.id)
        .map((t) => ({ id: t.id, code: t.code, title: t.title })),
    };
  }
  if (path === "lookahead/board") {
    result.rows = (board(g)?.lookahead || [])
      .map((a) => ({
        ...a,
        week: byWeek(a.starts),
        label: a.ready ? "Ready" : "Stopped",
      }))
      .sort((a, b) => a.starts.localeCompare(b.starts));
    return result;
  }
  if (path === "generate" || path === "import")
    return { ...result, rows: wbs(g), reference: current?.reference };
  if (!d) return result;
  const n = graph(g, d),
    tasks = n.activities;
  Object.assign(result, {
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
  if (path === "variance")
    return { ...result, ...variance(g, tasks, base, q.only || "all") };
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
function wbs(g) {
  return g.s.all(
    "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
    g.s.c,
    g.projectId,
  );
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
  if (q.scheduleId) check(groups[0].scheduleId, 404, "Schedule unavailable");
  return { groups, rows: groups.flatMap((p) => p.rows) };
}
function prepare(g, b, source) {
  const nodes = wbs(g),
    codes = new Set(nodes.map((n) => n.code));
  const tasks = [],
    links = [];
  if (source === "generate") {
    check(
      date(b.start) &&
        Number.isInteger(b.duration) &&
        b.duration > 0 &&
        b.duration <= 365,
      422,
      "Check start date and duration",
    );
    for (const n of nodes.filter((n) => !b.wbs || n.code === b.wbs)) {
      const starts = offset(b.start, tasks.length * b.duration),
        code = n.code + "-01";
      if (tasks.length) links.push([tasks.at(-1).code, code]);
      tasks.push({
        code,
        title: n.name,
        wbs_code: n.code,
        starts,
        finish: offset(starts, b.duration - 1),
        state: "Not started",
        late: 0,
      });
    }
  } else {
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
function clone(t) {
  return Object.fromEntries(
    [
      "code",
      "title",
      "wbs_code",
      "starts",
      "finish",
      "state",
      "late",
      "quantity_milli",
      "unit",
      "milestone",
      "contract_date",
      "baseline_date",
    ].map((k) => [k, t[k]]),
  );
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
    return { id: svc.constraint(t.id, b.kind, b.title, s.me, b.due) };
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
  if (path === "schedules/version" || /^(generate|import)/.test(path)) {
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
      : prepare(g, b, path.split("/")[0]);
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
    const { finish, negative, openEnds } = graph(g, d);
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
