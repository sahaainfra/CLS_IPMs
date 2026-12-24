import { expiryRows } from "./documents.js";
import { can } from "../../platform/authz/index.js";
import { buildHome } from "../../platform/widgets/home.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { register } from "./register.js";
import { todayIST } from "../../../shared/today.js";

export const hrHomePath = "/hr/home";
const employee = "hr.employee.view",
  worker = "hr.worker.view",
  attendance = "att.register.view";
const steps = ["Request", "Manager", "HR", "Done"];
const destinations = {
  onboarding: "/hr/employees/employee",
  leave: "/leave/approvals",
  induction: "/training/session",
  proof: "/labour/workers",
  designation: "/hr/employees",
  hiring: "/hr/requisitions/requisition",
};
function workItem(r, project, day) {
  const to = destinations[r.kind];
  const params = new URLSearchParams({
    project,
    id:
      r.kind === "onboarding"
        ? r.subject
        : r.kind === "leave" && r.code === r.number
          ? r.docId
          : r.code,
  });
  if (r.kind === "proof") params.set("q", "Missing ID");

  // An allocation blocker is flagged even before its correction deadline.
  const closed = ["Done", "Rejected", "Withdrawn"].includes(r.step);
  const status = closed
    ? "Done"
    : r.due < day || r.state === "Fix needed"
      ? "Late"
      : r.step === "Manager"
        ? "Waiting"
        : "In progress";
  return {
    id: r.code,
    title: r.title,
    meta: r.reference,
    number: r.number,
    kind: r.kind,
    project,
    owner: r.owner,
    due: r.due,
    label: r.state,
    status,
    approval: r.approval,
    instanceId: r.instanceId,
    stepBar: { steps, at: closed ? 3 : Math.max(0, steps.indexOf(r.step)) },
    permission: r.kind === "proof" ? worker : employee,
    to,
    link: to + "?" + params,
  };
}
function projectData(deps, actor, projectId, asOf) {
  const { db } = deps;
  const {
    rows,
    totals,
    asOf: attendanceDay,
  } = register(deps, actor, projectId);
  const day = attendanceDay ?? todayIST(asOf);
  const workers = can(actor, worker, { projectId });
  const work = rows
    // Routine hiring stays in the requisition register. Urgent hiring is also on the dashboard.
    .filter((r) => r.kind !== "hiring" || r.urgent)
    .filter((r) => workers || !["proof", "induction"].includes(r.kind))
    .map((r) => workItem(r, projectId, day));
  const groups = db
    .prepare(
      "SELECT kind,count(*) AS n FROM hr_people WHERE company_id=? AND project_id=? AND deleted_at IS NULL GROUP BY kind",
    )
    .all(actor.companyId, projectId);
  const alerts = expiryRows(db,actor.companyId,projectId,new Date(asOf).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}),30,workers);
  return {
    projectId,
    day,
    totals,
    work,
    workers,
    alerts,
    groups: Object.fromEntries(groups.map((g) => [g.kind, g.n])),
  };
}
export function hrHome(deps, actor, projectId = "all") {
  const { db, config, clock } = deps;
  check(actor?.userId, 401, "Sign in required");
  check(can(actor, employee), 403, "HR access denied");
  check(
    isEnabled(db, "ff.hr.p0701", config.mode, actor.companyId),
    404,
    "HR disabled",
  );
  const available = db
    .prepare(
      "SELECT code AS id,code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    )
    .all(actor.companyId)
    .filter((p) => can(actor, employee, { projectId: p.code }));
  return buildHome(actor, {
    deps,
    module: "hr",
    projectId: projectId === "" ? "all" : projectId,
    sections: {
      permission: employee,
      clock,
      projects: available,
      load: ({ projects, asOf }) => {
        const rows = projects.map((p) =>
          projectData(deps, actor, p.code, asOf),
        );
        const work = rows.flatMap((r) => r.work);
        const byProject = Object.fromEntries(
          rows.map((r) => [
            r.projectId,
            {
              open: r.work.filter((w) => w.status !== "Done").length,
              late: r.work.filter((w) => w.status === "Late").length,
              day: r.day,
            },
          ]),
        );
        const allWorkers = rows.every((r) => r.workers);
        const tiles = [
          ["staffAndWorkers", employee],
          ["presentToday", attendance],
          ["missingProofs", worker],
          ["withoutDesignation", employee],
        ]
          .filter(([key]) => allWorkers || key === "withoutDesignation")
          .map(([key, permission]) => {
            const values = rows.map((r) => r.totals[key]);
            return {
              key,
              permission,
              values,
              value: values.reduce((sum, n) => sum + n, 0),
            };
          });
        return {
          tiles,
          work,
          extra: {
            available,
            byProject,
            alerts: rows.flatMap((r) => r.alerts),
            canCreate:
              projects.length > 0 &&
              projects.every((p) =>
                can(actor, "hr.employee.create", { projectId: p.code }),
              ),
          },
          chips: ["All", "Late", "Waiting", "Done"].map((key) => ({
            key: key.toLowerCase(),
            count: work.filter((w) => key === "All" || w.status === key).length,
          })),
          chart: {
            titleKey: allWorkers ? "Staff and workers" : "Staff",
            data: (allWorkers
              ? ["Staff", "Own workers", "Subcontract"]
              : ["Staff"]
            ).map((label) => [label, ...rows.map((r) => r.groups[label] ?? 0)]),
          },
        };
      },
    },
  });
}
