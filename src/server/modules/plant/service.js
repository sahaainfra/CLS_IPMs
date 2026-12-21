import { can } from "../../platform/authz/index.js";
import { validProject } from "../../../shared/numbering.js";
import { store } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";

export const plantView = "plant.register.view";
export const plantEnabled = (d, actor) =>
  isEnabled(d.db, "ff.plant.register", d.config.mode, actor.companyId);
export function withPlant(deps) {
  return {
    ...deps,
    workflowResolvers: {
      ...deps.workflowResolvers,
      PLANT_RECORD: {
        // Operational review, including certification of hired days. No financial release.
        chain: "STANDARD_PROJECT_NO_MONEY",
        canView(actor, id, projectId) {
          if (
            !plantEnabled(deps, actor) ||
            !can(actor, plantView, { projectId })
          )
            return false;
          const record = store(deps, actor).find("plant_records", id);
          return record?.project_id === projectId && !!record.owner_id;
        },
        details(d) {
          const s = store(deps, { companyId: d.company_id });
          const record = s.find("plant_records", d.doc_id);
          const machine = s.find("plant_machines", record.machine_id);
          return {
            plant: [
              machine.name,
              machine.site_tag,
              reference(record),
              record.step,
              record.due_on,
            ],
          };
        },
      },
    },
  };
}
const decimal = (n) =>
  (n / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
function reference(row) {
  if (row.kind === "repair") return row.fault;
  if (row.kind === "shift")
    return "Shift log, meter " + decimal(row.meter_milli) + " h";
  if (row.kind === "fuel")
    return (
      "Diesel " +
      decimal(row.litres_per_hour_milli) +
      " L/h, limit " +
      decimal(row.limit_milli)
    );
  const due = new Date(row.due_on + "T00:00:00Z");
  if (row.kind === "rent")
    return (
      due.toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" }) +
      " rent from " +
      row.rental_days +
      " days"
    );
  return (
    (row.kind === "insurance" ? "Insurance" : "Fitness") +
    " ends " +
    due.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    })
  );
}
const states = {
  repair: "under repair",
  shift: "waiting for foreman",
  insurance: "renew insurance",
  fitness: "renew fitness",
  fuel: "over limit",
  rent: "rent draft ready",
};
function projectRegister(s, p) {
  const { code: projectId } = p;
  const fleet = s.one(
    `SELECT count(*) AS machinesOnSite, count(*) FILTER(WHERE working=1) AS workingToday
 FROM plant_machines WHERE company_id=? AND project_id=? AND on_site=1 AND deleted_at IS NULL`,
    s.c,
    projectId,
  );
  const records = s.all(
    `SELECT r.*,m.code,m.name,m.site_tag,m.hired,u.name AS owner,u.designation,w.status AS approval,w.id AS instance
 FROM plant_records r JOIN plant_machines m ON m.id=r.machine_id AND m.company_id=r.company_id AND m.project_id=r.project_id
 LEFT JOIN iam_users u ON u.company_id=r.company_id AND u.id=r.owner_id
 LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.project_id=r.project_id AND w.doc_id=r.id AND w.doc_type='PLANT_RECORD' AND w.deleted_at IS NULL
 WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL AND m.deleted_at IS NULL AND m.on_site=1 ORDER BY r.due_on,r.number`,
    s.c,
    projectId,
  );
  const counts = {
    ...fleet,
    documentsDue: records.filter((r) =>
      ["insurance", "fitness"].includes(r.kind),
    ).length,
    dieselOverLimit: new Set(
      records
        .filter(
          (r) => r.kind === "fuel" && r.litres_per_hour_milli > r.limit_milli,
        )
        .map((r) => r.machine_id),
    ).size,
  };
  const rows = records
    .filter((r) => r.owner_id)
    .map((r) => ({
      id: r.id,
      projectId,
      number: r.number,
      kind: r.kind,
      code: r.code,
      tag: r.site_tag,
      title: r.name + " " + r.site_tag + (r.hired ? " (hired)" : ""),
      reference: reference(r),
      state: states[r.kind],
      due: r.due_on,
      owner: r.owner,
      designation: r.designation,
      step: r.step,
      approval: r.approval,
      instanceId: r.instance,
      meterMilli: r.meter_milli,
      litresPerHourMilli: r.litres_per_hour_milli,
      limitMilli: r.limit_milli,
      rentalDays: r.rental_days,
    }));
  return { projectId, name: p.name, counts, rows };
}
export function readPlant(deps, actor, { projectId = "all" } = {}) {
  check(actor?.userId, 401, "Sign in required");
  check(plantEnabled(deps, actor), 404, "Machinery unavailable");
  check(projectId === "all" || validProject(projectId), 422, "Invalid project");
  const s = store(deps, actor);
  const projects = s
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter(
      (p) =>
        (projectId === "all" || projectId === p.code) &&
        can(actor, plantView, { projectId: p.code }),
    );
  check(projects.length, 403, "Machinery access denied");
  return projects.map((p) => projectRegister(s, p));
}
