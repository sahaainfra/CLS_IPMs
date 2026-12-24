import { billFiles, billResolvers, visitDecided } from "./serviceBills.js";
import { visitFiles, visitResolvers } from "./serviceVisits.js";
import { planOwner } from "./planRevisions.js";
import { consumption } from "./diesel.js";
import { meterRule } from "./shifts.js";
import { fileRules, paperResolver, registerPapers } from "./documents.js";
import { actionResolver } from "./actions.js";
import { entryResolver } from "./entries.js";
import { can } from "../../platform/authz/index.js";
import { validProject } from "../../../shared/numbering.js";
import { store, offset, today } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";

import { plantView, plantFlag, recordLink } from "../../../shared/plant.js";
export { plantView };
export const homeEnabled = (d, actor) =>
  plantEnabled(d, actor) &&
  isEnabled(d.db, plantFlag, d.config.mode, actor.companyId);
export const plantEnabled = (d, actor) =>
  isEnabled(d.db, "ff.plant.register", d.config.mode, actor.companyId);
export function withPlant(deps) {
  return {
    ...deps,
    revisionResolvers: {
      ...deps.revisionResolvers,
      PLANT_ACTION: planOwner(deps),
    },
    fileResolvers: {
      ...deps.fileResolvers,
      ...fileRules(deps),
      ...visitFiles(deps),
      ...billFiles(deps),
      plant_meter: (a, id) => meterRule(deps, a, id),
    },
    workflowResolvers: {
      ...deps.workflowResolvers,
      PLANT_ENTRY: entryResolver(deps),
      PLANT_LOG: entryResolver(deps, true),
      PLANT_PAPER: paperResolver(deps),
      PLANT_ACTION: actionResolver(deps),
      ...visitResolvers(deps, visitDecided),
      ...billResolvers(deps),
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
        onDecision(a, d) {
          if (["APPROVED", "REJECTED", "WITHDRAWN"].includes(d.status))
            store(deps, a).finish(d.doc_id);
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
  if (["fuel", "idle", "running"].includes(row.kind))
    return (
      (row.kind === "idle" ? "Idle diesel " : "Diesel ") +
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
    ({ insurance: "Insurance", fitness: "Fitness" }[row.kind] || row.kind) +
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
export function plantScope(
  deps,
  actor,
  projectId = "all",
  home = true,
  permission = plantView,
) {
  check(actor?.userId, 401, "Sign in required");
  check(
    (home ? homeEnabled : plantEnabled)(deps, actor),
    404,
    "Machinery unavailable",
  );
  check(projectId === "all" || validProject(projectId), 422, "Invalid project");
  const s = store(deps, actor);
  const available = s
    .all(
      "SELECT code AS id,code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => can(actor, permission, { projectId: p.code }));
  const projects = available.filter(
    (p) => projectId === "all" || p.code === projectId,
  );
  check(projects.length, 403, "Machinery access denied");
  return { s, available, projects };
}
export function projectRegister(deps, s, p) {
  const { code: projectId } = p;
  const args = [s.c, projectId];
  const latest = s.one(
    "SELECT MAX(through_on) AS day FROM plant_weekly_use WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    ...args,
  )?.day;
  // The demo is a dated fleet snapshot. Live installations use the current IST day.
  const day = deps.config.demo && latest ? latest : today(deps);
  const equipment = s.all(
    "SELECT m.*,COALESCE(i.machine_type,'MCH') AS machineType,i.name AS className,u.class_item_id AS classId FROM plant_machines m LEFT JOIN plant_machine_units u ON u.id=m.id AND u.company_id=m.company_id AND u.deleted_at IS NULL LEFT JOIN mdm_items i ON i.id=u.class_item_id AND i.company_id=m.company_id AND i.project_id=m.project_id WHERE m.company_id=? AND m.project_id=? AND m.deleted_at IS NULL AND m.on_site=1 ORDER BY m.code",
    ...args,
  );
  const fleet = equipment.map((m) => ({
    id: m.id,
    code: m.code,
    machineType: m.machineType,
    className: m.className,
    classId: m.classId,
    road: m.road_vehicle,
    lifting: m.lifting,
    fleetNo: m.fleet_no ?? m.site_tag,
    name: m.name,
    hired: !!m.hired,
    tag: m.site_tag,
    title: m.name + " " + m.site_tag + (m.hired ? " (hired)" : ""),
    state: m.working ? "Working" : "Idle",
    projectId,
    link: recordLink(projectId, m.id),
  }));
  const machines = new Map(fleet.map((m) => [m.id, m]));
  const records = s.all(
    `SELECT r.*,u.name AS owner,u.designation,w.status AS approval,w.id AS instance
 FROM plant_records r LEFT JOIN iam_users u ON u.company_id=r.company_id AND u.id=r.owner_id
 LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.project_id=r.project_id AND w.doc_id=r.id AND w.doc_type='PLANT_RECORD' AND w.deleted_at IS NULL
 WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL ORDER BY r.due_on,r.number`,
    ...args,
  );
  const extra = s.all(
    "SELECT * FROM plant_checks WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY due_on,id",
    ...args,
  );
  const observations = [...records, ...extra]
    .filter((r) => machines.has(r.machine_id))
    .map((r) => ({
      ...machines.get(r.machine_id),
      id: r.id,
      machineId: r.machine_id,
      number: r.number,
      kind: r.kind,
      reference: reference(r),
      state: states[r.kind] || r.kind,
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
      link: recordLink(projectId, r.id),
    }));
  const until = offset(day, 30),
    start = offset(day, -6);
  const papers = registerPapers(s, projectId, day, machines, observations);
  const lists = {
    machinesOnSite: fleet,
    workingToday: fleet.filter((m) => m.state === "Working"),
    documentsDue: papers.filter((r) => r.due <= until),
    dieselOverLimit: consumption(s, projectId, fleet, observations, start, day)
      .filter((r) => r.overLimit)
      .map((r) => {
        const prior = observations.find((o) => o.id === r.observation);
        const idle = r.idleRate > r.idleLimit;
        const rate = idle ? r.idleRate : r.runningRate,
          limit = idle ? r.idleLimit : r.limit;
        return {
          ...(prior ?? machines.get(r.machineId)),
          ...r,
          id: r.observation ?? r.machineId,
          reference: reference({
            kind: idle ? "idle" : "running",
            litres_per_hour_milli: rate,
            limit_milli: limit,
          }),
          litresPerHourMilli: rate,
          limitMilli: limit,
          state: "over limit",
          link:
            prior?.link ??
            "/plant/fuel-anomalies?project=" + projectId + "&id=" + r.machineId,
        };
      }),
    repairs: observations.filter((r) => r.kind === "repair"),
  };
  const counts = Object.fromEntries(
    Object.entries(lists)
      .filter(([k]) => k !== "repairs")
      .map(([k, v]) => [k, v.length]),
  );
  const rows = observations.filter(
    (r) => r.step && !papers.some((d) => d.sourceId === r.id && d.renewal),
  );
  return {
    projectId,
    name: p.name,
    day,
    counts,
    rows,
    lists,
    papers,
    observations,
  };
}
export function readPlant(deps, actor, { projectId = "all" } = {}) {
  const { s, projects } = plantScope(deps, actor, projectId, false);
  return projects.map((p) => {
    const { name, counts, rows } = projectRegister(deps, s, p);
    return { projectId: p.code, name, counts, rows };
  });
}
