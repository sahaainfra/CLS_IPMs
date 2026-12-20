import { linkedPeople } from "./slips.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { enabled } from "./reportRuns.js";
function authorizeRead(deps, actor, projectId, permission) {
  check(actor, 401);
  check(enabled(deps, actor), 404);
  const project = projectId === "all" ? undefined : projectId;
  check(
    project === undefined || (valid(project) && /^[\w-]+$/.test(project)),
    422,
    "Invalid project",
  );
  check(
    can(actor, permission, { projectId: project }) &&
      (!project ||
        deps.db
          .prepare(
            "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
          )
          .get(actor.companyId, project)),
    403,
  );
}

export function payslips(deps, actor, { projectId, month }) {
  authorizeRead(deps, actor, projectId, "ui.home.view");
  check(
    month === undefined ||
      (valid(month) && /^\d{4}-(0[1-9]|1[012])$/.test(month)),
  );
  const lines = deps.db.prepare(
    `SELECT r.period,r.project_id AS projectId,p.code,p.name,l.gross,l.deductions,l.gross-l.deductions AS net,l.components
 FROM hr_people p
 JOIN pay_lines l ON l.company_id=p.company_id AND l.person_id=p.id
 JOIN pay_runs r ON r.id=l.run_id AND r.company_id=p.company_id AND r.project_id=p.project_id
 JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type=r.kind AND w.doc_id=r.id AND w.status='APPROVED'
 WHERE p.company_id=? AND p.project_id=? AND p.code=? AND r.kind='PAY_RUN' AND p.deleted_at IS NULL AND l.deleted_at IS NULL AND r.deleted_at IS NULL AND w.deleted_at IS NULL ORDER BY r.period DESC`,
  );
  return linkedPeople(deps, actor)
    .flatMap((person) =>
      lines.all(actor.companyId, person.project_id, person.code),
    )
    .sort((a, b) => b.period.localeCompare(a.period))
    .filter(
      (r) =>
        (!projectId || projectId === "all" || projectId === r.projectId) &&
        (!month || month === r.period) &&
        can(actor, "ui.home.view", { projectId: r.projectId }),
    )
    .map(({ components, ...r }) => {
      const { pf, esi, professionalTax, tds } = JSON.parse(components);
      return { ...r, pf, esi, professionalTax, tds };
    });
}
