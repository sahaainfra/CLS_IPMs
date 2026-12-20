import { designationCounts } from "../hr/designations.js";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { check, valid } from "../eng/validators.js";
import { projectRows } from "../proj/index.js";
import baseline from "../../../../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
import { passwordPolicy } from "../../../shared/password.js";

const mandatoryRoles = ["DIR", "CFO", "ACCMGR"];
const companyMfa = (db, company) =>
  !!db
    .prepare(
      "SELECT require_mfa FROM iam_factor_policy WHERE company_id=? AND deleted_at IS NULL",
    )
    .get(company)?.require_mfa;
export function requiresMfa(db, actor) {
  return (
    actor.roles.some((r) => mandatoryRoles.includes(r.code)) ||
    companyMfa(db, actor.companyId)
  );
}

export function provisionDirectory(db, actor, projects, designations) {
  const { companyId, userId } = actor;
  check(
    db.isTransaction && can(actor, "iam.access.create"),
    403,
    "Provisioning denied",
  );
  const now = new Date().toISOString();
  const stamp = [now, userId, now, userId];
  for (const { projectId, directory } of projects) {
    const { director, cost, profit } = directory;
    check(
      can(actor, "iam.access.create", { projectId }) &&
        [director, cost, profit].every(valid) &&
        db
          .prepare(
            `SELECT 1 FROM iam_assignments WHERE company_id=? AND user_id=? AND (project_id=? OR project_id IS NULL) AND deleted_at IS NULL`,
          )
          .get(companyId, director, projectId),
    );
    const id = companyId + ":" + projectId;
    if (
      db
        .prepare(
          `INSERT INTO iam_project_directory(id,company_id,project_id,director_id,cost_name,profit_name,created_at,created_by,updated_at,updated_by)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
        )
        .run(id, companyId, projectId, director, cost, profit, ...stamp).changes
    )
      writeAudit(
        db,
        companyId,
        "iam_project_directory",
        id,
        null,
        directory,
        userId,
      );
  }
  for (const d of designations) {
    const { code, name, grade, level } = d;
    check(
      valid(code) &&
        valid(name) &&
        typeof grade === "string" &&
        Number.isInteger(level) &&
        level >= 0,
    );
    const id = companyId + ":" + code;
    if (
      db
        .prepare(
          `INSERT INTO iam_designations(id,company_id,code,name,grade,level,created_at,created_by,updated_at,updated_by)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
        )
        .run(id, companyId, code, name, grade, level, ...stamp).changes
    )
      writeAudit(db, companyId, "iam_designations", id, null, d, userId);
  }
}

function members(db, company, project) {
  const rows = db
    .prepare(
      `SELECT u.id,u.name,u.designation,a.role_code AS role,a.project_id AS scope
 FROM iam_assignments a JOIN iam_users u ON u.id=a.user_id AND u.company_id=a.company_id
 JOIN iam_roles r ON r.id=a.role_code AND (r.company_id IS NULL OR r.company_id=a.company_id)
 WHERE a.company_id=? AND (a.project_id=? OR a.project_id IS NULL) AND a.deleted_at IS NULL AND r.deleted_at IS NULL AND u.deleted_at IS NULL
 ORDER BY u.name,a.role_code`,
    )
    .all(company, project);
  const people = new Map();
  for (const { id, name, designation, role, scope } of rows) {
    if (!people.has(id)) people.set(id, { id, name, designation, roles: [] });
    people.get(id).roles.push({ code: role, projectId: scope });
  }
  return [...people.values()];
}
function history(db, company, project) {
  // Account observations have day precision. Do not present them as session events.
  const observations = db
    .prepare(
      `SELECT a.id,coalesce(u.name,a.account_code) AS name,a.account_code AS account,a.last_sign_in AS at
 FROM iam_project_accounts a LEFT JOIN iam_users u ON a.user_id=u.id AND a.company_id=u.company_id AND u.deleted_at IS NULL
 WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL`,
    )
    .all(company, project)
    .map((r) => ({ ...r, event: "observed" }));
  const events = db
    .prepare(
      `SELECT a.id,u.name,u.login AS account,a.created_at AS at,a.after_json AS payload
 FROM core_audit a JOIN iam_users u ON u.id=a.record_id AND u.company_id=a.company_id
 WHERE a.entity='iam_security' AND a.company_id=? AND u.deleted_at IS NULL
 AND EXISTS(SELECT 1 FROM iam_assignments m WHERE m.company_id=a.company_id AND m.user_id=u.id AND (m.project_id IS NULL OR m.project_id=?) AND m.deleted_at IS NULL)`,
    )
    .all(company, project)
    .flatMap(({ payload, ...r }) => {
      const { event } = JSON.parse(payload);
      return ["session", "lock", "failed", "logout"].includes(event)
        ? [{ ...r, event }]
        : [];
    });
  return [...events, ...observations].sort((a, b) => b.at.localeCompare(a.at));
}

export function directoryPage(db, actor, projects, view) {
  const company = actor.companyId;
  if (view === "policy") {
    const p = db
      .prepare(
        "SELECT min_length FROM iam_policy WHERE company_id=? AND deleted_at IS NULL",
      )
      .get(company);
    return {
      projects,
      policy: {
        ...passwordPolicy(p?.min_length),
        requireMfa: companyMfa(db, company),
        mandatoryRoles,
      },
    };
  }
  const hierarchy = ["organisation", "projects", "cost-centres"].includes(view)
    ? projectRows(db, company, (code) => projects.some((p) => p.code === code))
    : [];
  const designations =
    view === "organisation"
      ? db
          .prepare(
            "SELECT code,name,grade,level FROM iam_designations WHERE company_id=? AND deleted_at IS NULL ORDER BY name",
          )
          .all(company)
      : undefined;
  if (designations) {
    const counts = designationCounts(db, company, projects);
    for (const job of designations) job.staffCount = counts.get(job.code) || 0;
  }
  const rows = projects.flatMap(({ code: project }) => {
    const site = hierarchy.find((p) => p.code === project);
    function load() {
      if (view === "login-history") return history(db, company, project);
      if (view === "projects" || view === "organisation")
        return [{ ...site, id: project }];
      if (view === "cost-centres") {
        const labels = db
          .prepare(
            "SELECT cost_name AS cost,profit_name AS profit FROM iam_project_directory WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
          )
          .get(company, project);
        return labels
          ? [
              ...site.stores.map((s) => ({
                ...s,
                id: "cost:" + s.code,
                kind: "cost",
                description: labels.cost,
              })),
              {
                id: "profit:" + project,
                kind: "profit",
                name: site.name,
                code: project,
                description: labels.profit,
              },
            ]
          : [];
      }
      const staff = members(db, company, project);
      if (view === "org-chart") {
        const director = db
          .prepare(
            "SELECT director_id AS id FROM iam_project_directory WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
          )
          .get(company, project);
        const lead = staff.find((p) => p.id === director?.id);
        return staff
          .map(({ id, name, designation }) => ({
            id,
            name,
            designation,
            lead: lead?.id === id,
            reportsTo: lead?.id === id ? null : lead?.name,
          }))
          .sort((a, b) => Number(b.lead) - Number(a.lead));
      }
      check(
        ["assignments", "effective-access"].includes(view),
        422,
        "Invalid directory",
      );
      return staff.map(({ id, name, designation, roles }) => {
        const subject = { companyId: company, userId: id, roles };
        return {
          id,
          name,
          designation,
          roles,
          permissions:
            view === "effective-access"
              ? Object.keys(baseline)
                  .filter((key) => can(subject, key, { projectId: project }))
                  .sort()
              : undefined,
        };
      });
    }
    return load().map((r) => ({ ...r, project, id: project + ":" + r.id }));
  });
  return { projects, rows, designations };
}
