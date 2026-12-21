import { buildHome } from "../../platform/widgets/home.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { validProject } from "../../../shared/numbering.js";
import {
  metrics,
  steps,
  pathFor,
  recordLink,
  rmcView,
} from "../../../shared/rmc.js";
import { store, today, offset } from "../updates/store.js";
import { runClose } from "../updates/close.js";
import { assignment } from "../ui/repository.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { homeEnabled, readRegister, source } from "./service.js";

function context(deps, actor, projectId) {
  check(actor?.userId, 401, "Sign in required");
  check(homeEnabled(deps, actor.companyId), 404, "Plant unavailable");
  check(
    projectId === "all" || validProject(projectId),
    422,
    "Choose a project",
  );
  const s = store(deps, actor);
  const available = s
    .all(
      "SELECT code AS id, code, name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => can(actor, rmcView, { projectId: p.code }));
  const projects = available.filter(
    (p) => projectId === "all" || p.code === projectId,
  );
  check(projects.length, 403, "Plant access denied");
  return { deps, actor, s, available, projects };
}
const format = (n) => n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const volume = (r) => format(r.quantity_milli / 1000) + " m³";
const formulas = {
  concrete: "Sum of batch volumes on the reporting day (m³)",
  waiting: "Pour requests awaiting approval",
  mixers:
    "Distinct dispatched or arrived mixers without a return on the reporting day",
  overLimit:
    "Batches with absolute cement variance above the allowed percentage",
};
function filterRows(g, key) {
  switch (key) {
    case "concrete":
      return g.batches;
    case "waiting":
      return g.pours.filter((r) => r.approval === "SUBMITTED");
    case "mixers":
      return [
        ...new Map(
          g.tickets.filter((r) => !r.returned_at).map((r) => [r.mixer, r]),
        ).values(),
      ];
    case "overLimit":
      return g.batches.filter((r) => r.overLimit);
  }
}
function describe(r) {
  if (r.title)
    return [
      r.title,
      r.grade +
        " · " +
        volume(r) +
        (r.pour_time
          ? " · pour " + r.pour_time
          : r.trucks
            ? " · " + r.delivered + " of " + r.trucks + " trucks"
            : " request"),
    ];
  if (r.mixer)
    return r.at_site_minutes == null
      ? [
          "Transit mixer " + r.mixer,
          "Ticket " + r.source_code + " · " + volume(r) + " " + r.grade,
        ]
      : [
          "Ticket " + r.source_code,
          "At site " +
            r.at_site_minutes +
            " min" +
            (r.site_file_id ? "" : ", no site photo"),
        ];
  return [
    "Batch " + r.source_code,
    "Cement " +
      (r.cement_variance_milli > 0 ? "+" : "") +
      format(r.cement_variance_milli / 1000) +
      "%, limit " +
      format(r.limit_milli / 1000) +
      "%",
  ];
}
function item(ctx, r, key, allowedActions, task) {
  const { s, actor, deps } = ctx;
  const [title, reference] = describe(r);
  const project = r.project_id,
    id = r.id;
  const done =
    !!task?.completed_at ||
    !!r.returned_at ||
    r.state === "delivered" ||
    ["WITHDRAWN", "REJECTED"].includes(r.approval);
  const status = done
    ? "Done"
    : r.overLimit || r.approval === "RETURNED"
      ? "Late"
      : r.state.startsWith("waiting")
        ? "Waiting"
        : "Progress";
  const step = r.step === "Returned" ? "Received" : r.step;
  const stepBar = { steps, at: Math.max(0, steps.indexOf(step)) };
  const ownerId = task
    ? assignment(deps.db, task, today(deps)).ownerId
    : r.owner_id;
  const owner =
    ownerId === r.owner_id ? r.owner : s.find("iam_users", ownerId)?.name;
  const files =
    isEnabled(deps.db, "ff.core.files", deps.config.mode, s.c) &&
    can(actor, "core.file.view", { projectId: project });
  return {
    id,
    project,
    projectId: project,
    owner,
    ownerId,
    title,
    reference,
    meta: reference,
    step,
    stepBar,
    status,
    due: r.day,
    state: r.state,
    number: r.number,
    code: r.source_code,
    grade: r.grade,
    quantityMilli: r.quantity_milli,
    permission: rmcView,
    label: status === "Progress" ? "In progress" : status,
    approval: r.approval,
    reviewer: r.reviewer,
    link: recordLink(key, project, id),
    files,
    canPhoto: files && can(actor, "core.file.attach", { projectId: project }),
    canRemind: !done && ownerId !== s.me,
    next: allowedActions.has(id)
      ? "/work/approvals?" + new URLSearchParams({ project, id, q: "RMC_POUR" })
      : null,
  };
}
function actions({ deps, actor, s }, code) {
  if (
    !isEnabled(deps.db, "ff.workflow.protocol", deps.config.mode, s.c) ||
    !can(actor, "workflow.protocol.view", { projectId: code })
  )
    return new Set();
  return new Set(
    workflow(deps)
      .homeItems(actor, "waiting", code)
      .filter((r) => r.docType === "RMC_POUR")
      .map((r) => r.docId),
  );
}
function weekly(s, groups) {
  const day = groups
    .map((g) => g.day)
    .sort()
    .at(-1);
  const first = offset(day, -((new Date(day).getUTCDay() + 6) % 7));
  const totals = groups.map(
    (g) =>
      new Map(
        s
          .all(
            "SELECT day,SUM(quantity_milli) AS n FROM rmc_batches WHERE company_id=? AND project_id=? AND day BETWEEN ? AND ? AND deleted_at IS NULL GROUP BY day",
            s.c,
            g.projectId,
            first,
            day,
          )
          .map((r) => [r.day, r.n]),
      ),
  );
  const data = Array.from({ length: 7 }, (_, i) => {
    const date = offset(first, i);
    return [
      new Date(date).toLocaleDateString("en-IN", {
        weekday: "short",
        timeZone: "Asia/Kolkata",
      }),
      ...totals.map((m) => (date > day ? null : (m.get(date) ?? 0) / 1000)),
    ];
  });
  return { titleKey: "Concrete this week (m³)", data, first };
}
export function rmcHome(deps, actor, projectId = "all", launch = false) {
  const ctx = context(deps, actor, projectId),
    { s, available } = ctx;
  if (
    !launch &&
    s.option("ui.opt.dash_close") &&
    isEnabled(deps.db, "ff.core.p0104", deps.config.mode, s.c)
  )
    runClose(deps, { companyId: s.c, userId: "scheduler" });
  return buildHome(actor, {
    module: "rmc",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      clock: deps.clock,
      permission: rmcView,
      projects: available,
      load: ({ projects }) => {
        const groups = projects.map((p) =>
          readRegister(deps, actor, { projectId: p.code }),
        );
        const byProject = {},
          work = [];
        for (const g of groups) {
          const tasks = s.all(
            "SELECT * FROM ui_work_items WHERE company_id=? AND project_id=? AND module='rmc' AND deleted_at IS NULL ORDER BY created_at,id",
            s.c,
            g.projectId,
          );
          const rights = launch ? new Set() : actions(ctx, g.projectId);
          const rows = tasks.flatMap((t) => {
            const r =
              g.pours.find((r) => r.id === t.id) ??
              g.tickets.find((r) => r.id === t.id) ??
              g.batches.find((r) => r.id === t.id);
            if (!r) {
              const old = source(s, t.id);
              if (!old) return [];
              const data = readRegister(deps, actor, {
                projectId: g.projectId,
                day: old.row.day,
              });
              const prior = [...data.tickets, ...data.batches].find(
                (x) => x.id === t.id,
              );
              return prior
                ? [
                    item(
                      ctx,
                      prior,
                      prior.overLimit ? "overLimit" : old.key,
                      rights,
                      t,
                    ),
                  ]
                : [];
            }
            return [
              item(
                ctx,
                r,
                r.title
                  ? "waiting"
                  : r.mixer
                    ? "mixers"
                    : r.overLimit
                      ? "overLimit"
                      : "concrete",
                rights,
                t,
              ),
            ];
          });
          work.push(...rows);
          byProject[g.projectId] = {
            open: rows.filter((r) => r.status !== "Done").length,
            late: rows.filter((r) => r.status === "Late").length,
          };
        }
        const extra = {
          available,
          byProject,
          reportingDays: [...new Set(groups.map((g) => g.day))],
          canCreate: false,
        };
        if (launch) return { extra };
        const tiles = Object.keys(metrics).map((key) => {
          const amounts = groups.map((g) =>
            key === "concrete"
              ? g.totals.concreteMilli
              : filterRows(g, key).length,
          );
          const scale = key === "concrete" ? 1000 : 1;
          return {
            key,
            values: amounts.map((n) => n / scale),
            value: amounts.reduce((a, b) => a + b, 0) / scale,
            formula: formulas[key],
            permission: rmcView,
            link: pathFor(key) + "?q=" + key + "&project=" + projectId,
          };
        });
        const chips = ["all", "late", "waiting", "done"].map((key) => ({
          key,
          count: work.filter(
            (r) => key === "all" || r.status.toLowerCase() === key,
          ).length,
        }));
        return { extra, tiles, chips, work, chart: weekly(s, groups) };
      },
    },
  });
}
export function list(deps, actor, { projectId = "all", filter }) {
  const ctx = context(deps, actor, projectId);
  check(
    typeof filter === "string" && Object.hasOwn(metrics, filter),
    422,
    "Unknown filter",
  );
  const rows = ctx.projects.flatMap((p) => {
    const g = readRegister(deps, actor, { projectId: p.code }),
      rights = actions(ctx, p.code);
    return filterRows(g, filter).map((r) =>
      item(ctx, r, filter, rights, ctx.s.find("ui_work_items", r.id)),
    );
  });
  return {
    rows,
    total: rows.length,
    value:
      filter === "concrete"
        ? rows.reduce((n, r) => n + r.quantityMilli, 0) / 1000
        : rows.length,
  };
}
export function record(deps, actor, { projectId, id }) {
  check(validProject(projectId) && valid(id), 422, "Choose a record");
  const ctx = context(deps, actor, projectId);
  const found = source(ctx.s, id);
  check(found?.row.project_id === projectId, 404, "Record unavailable");
  const g = readRegister(deps, actor, { projectId, day: found.row.day });
  const r = [...g.pours, ...g.tickets, ...g.batches].find((r) => r.id === id);
  check(r, 404, "Record unavailable");
  return item(
    ctx,
    r,
    r.overLimit ? "overLimit" : found.key,
    actions(ctx, projectId),
    ctx.s.find("ui_work_items", id),
  );
}
export function remind(deps, actor, b) {
  const r = record(deps, actor, b),
    s = store(deps, actor);
  check(r.canRemind, 403, "Reminder unavailable");
  const day = today(deps),
    id = "reminder:" + r.id + ":" + r.ownerId + ":" + day;
  if (!s.find("ui_work_items", id))
    s.assign(
      id,
      r.ownerId,
      r.project,
      "rmc",
      "Reminder · " + r.title,
      r.reference,
      r.due,
      r.link,
      rmcView,
    );
  return { id, owner: r.owner };
}
