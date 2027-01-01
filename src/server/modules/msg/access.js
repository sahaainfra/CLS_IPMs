import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { demoProjects } from "../core/demo.js";
import { isEnabled } from "../core/flags.js";
export function chatAccess(deps, actor, projectId) {
  check(actor?.userId, 401, "Sign in required");
  check(
    typeof projectId === "string" &&
      /^[\w-]{1,100}$/.test(projectId) &&
      projectId !== "all",
    422,
    "Project required",
  );
  check(
    isEnabled(deps.db, "ff.ui.p0307", deps.config.mode, actor.companyId),
    404,
    "Chat disabled",
  );
  const projects = deps.listProjects
    ? deps.listProjects(actor)
    : demoProjects(deps, actor);
  check(
    can(actor, "ui.home.view", { projectId }) &&
      projects.some((p) => p.code === projectId),
    403,
    "Project access denied",
  );
}
/** Everybody of the company with the roles of today, by name. With a project only
 * the roles that count there. */
export const peopleWithRoles = (db, companyId, projectId = null) =>
  db
    .prepare(
      `SELECT u.id AS userId,u.company_id AS companyId,u.name,u.designation,json_group_array(json_object('code',a.role_code,'projectId',a.project_id)) AS roles
       FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id AND a.company_id=u.company_id
       WHERE u.company_id=?1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL AND (?2 IS NULL OR a.project_id=?2 OR a.project_id IS NULL)
         AND (a.expires_on IS NULL OR a.expires_on>=date('now','+330 minutes')) GROUP BY u.id ORDER BY u.name`,
    )
    .all(companyId, projectId)
    .map((u) => ({ ...u, roles: JSON.parse(u.roles) }));
/** The people of the chat of a project. */
export const projectMembers = (db, companyId, projectId) =>
  peopleWithRoles(db, companyId, projectId).filter(
    (member) =>
      can(member, "ui.home.view", { projectId }) &&
      can(member, "core.file.view", { projectId }),
  );
