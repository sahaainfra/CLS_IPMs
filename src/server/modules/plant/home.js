import { fleetPage } from "../../../shared/fleet.js";
import { actions } from "./actions.js";
import { partEnabled } from "./entries.js";
import { can } from "../../platform/authz/index.js";
import { buildHome } from "../../platform/widgets/home.js";
import { metrics, steps, listPath, plantView } from "../../../shared/plant.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { runClose } from "../updates/close.js";
import { plantScope, projectRegister } from "./service.js";
const formulas = {
  machinesOnSite: "On-site equipment, including hired machines",
  workingToday: "On-site equipment marked working on the reporting day",
  documentsDue: "Expired documents and documents due in the next 30 days",
  dieselOverLimit:
    "Machines over the running or idle limit in the last seven days, counted once",
};
function toWork(row, day) {
  const done = ["APPROVED", "REJECTED", "WITHDRAWN"].includes(row.approval);
  const status = done
    ? "Done"
    : row.approval === "RETURNED"
      ? "Late"
      : row.kind === "shift"
        ? "Waiting"
        : row.due < day
          ? "Late"
          : row.kind === "rent"
            ? "Progress"
            : "Waiting";
  return {
    ...row,
    project: row.projectId,
    permission: plantView,
    meta: row.reference,
    status,
    label: status === "Progress" ? "In progress" : status,
    stepBar: { steps, at: done ? steps.length - 1 : steps.indexOf(row.step) },
  };
}
function weekly(s, groups) {
  const series = groups.map((g) =>
    s.all(
      "SELECT category,running_minutes,available_minutes FROM plant_weekly_use WHERE company_id=? AND project_id=? AND through_on=? AND deleted_at IS NULL ORDER BY category",
      s.c,
      g.projectId,
      g.day,
    ),
  );
  const categories = [
    ...new Set(series.flatMap((rows) => rows.map((r) => r.category))),
  ];
  const order = ["Cranes", "Pumps", "Earth movers"];
  const data = categories
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .map((k) => [
      k,
      ...series.map((rows) => {
        const x = rows.find((r) => r.category === k);
        return x
          ? Math.round((100 * x.running_minutes) / x.available_minutes)
          : null;
      }),
    ]);
  return { titleKey: "Machine use this week (%)", data, maximum: 100 };
}
export function plantHome(deps, actor, projectId = "all", launch = false) {
  const { s, available } = plantScope(deps, actor, projectId);
  if (
    !launch &&
    s.option("ui.opt.dash_close") &&
    isEnabled(deps.db, "ff.core.p0104", deps.config.mode, s.c)
  )
    runClose(deps, { companyId: s.c, userId: "scheduler" });
  return buildHome(actor, {
    module: "plant",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      clock: deps.clock,
      permission: plantView,
      projects: available,
      load: ({ projects }) => {
        const groups = projects.map((p) => projectRegister(deps, s, p));
        const work = groups.flatMap((g) => g.rows.map((r) => toWork(r, g.day)));
        const byProject = Object.fromEntries(
          groups.map((g) => {
            const rows = work.filter((r) => r.project === g.projectId);
            return [
              g.projectId,
              {
                open: rows.filter((r) => r.status !== "Done").length,
                late: rows.filter((r) => r.status === "Late").length,
              },
            ];
          }),
        );
        const extra = {
          available,
          byProject,
          canCreate:
            isEnabled(deps.db, "ff.plant.p1703", deps.config.mode, s.c) &&
            projects.some((p) =>
              can(actor, "plant.log.create", { projectId: p.code }),
            ),
          reportingDays: [...new Set(groups.map((g) => g.day))],
        };
        if (launch) return { extra };
        const tiles = Object.keys(metrics).map((key) => {
          const values = groups.map((g) => g.counts[key]);
          return {
            key,
            permission: plantView,
            values,
            value: values.reduce((a, b) => a + b, 0),
            formula: formulas[key],
            link: listPath(key) + "?q=" + key + "&project=" + projectId,
          };
        });
        const chips = ["all", "late", "waiting", "done"].map((key) => ({
          key,
          count: work.filter(
            (r) => key === "all" || key === r.status.toLowerCase(),
          ).length,
        }));
        return { extra, tiles, work, chips, chart: weekly(s, groups) };
      },
    },
  });
}
export function plantList(deps, actor, { projectId = "all", filter }) {
  const { s, projects } = plantScope(deps, actor, projectId);
  check(
    typeof filter === "string" &&
      (Object.hasOwn(metrics, filter) || filter === "repairs"),
    422,
    "Invalid machinery filter",
  );
  const rows = projects.flatMap(
    (p) => projectRegister(deps, s, p).lists[filter],
  );
  // The repair register includes completed job cards, alongside open faults.
  const jobs = fleetPage("job-cards");
  if (filter === "repairs" && partEnabled(deps, actor, jobs)) {
    for (const p of projects) {
      for (const job of actions(s, p.code)) {
        if (job.kind !== jobs.key || job.state !== "APPROVED") continue;
        rows.push({
          id: job.id,
          projectId: p.code,
          machineId: job.machine_id,
          title: job.machine + " " + job.tag,
          reference: job.note,
          due: job.day,
          state: job.state,
          link:
            jobs.path +
            "?" +
            new URLSearchParams({ project: p.code, id: job.id }),
        });
      }
    }
  }
  return { filter, rows, total: rows.length };
}
export function plantRecord(deps, actor, { projectId = "all", id }) {
  const { s, projects } = plantScope(deps, actor, projectId);
  check(
    typeof id === "string" && !!id.trim() && id.length <= 250,
    422,
    "Invalid machinery record",
  );
  for (const p of projects) {
    const g = projectRegister(deps, s, p);
    const row =
      g.observations.find((r) => r.id === id) ??
      g.lists.machinesOnSite.find((m) => m.id === id);
    if (row)
      return {
        ...row,
        projectName: p.name,
        day: g.day,
        related: g.observations.filter((r) => r.machineId === row.id),
      };
  }
  check(false, 404, "Machinery record unavailable");
}
