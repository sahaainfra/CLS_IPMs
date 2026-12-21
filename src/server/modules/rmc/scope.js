import { rmcFlag, rmcView } from "../../../shared/rmc.js";
import { validProject } from "../../../shared/numbering.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { store } from "../updates/store.js";
import { check } from "../eng/validators.js";

const enabled = (deps, actor) =>
  isEnabled(deps.db, "ff.rmc.register", deps.config.mode, actor.companyId);
export function scope(
  deps,
  actor,
  projectId,
  permission = "rmc.register.view",
) {
  check(enabled(deps, actor), 404, "Batching plant unavailable");
  check(validProject(projectId), 422, "Choose a project");
  check(
    can(actor, permission, { projectId }),
    403,
    "Batching plant access denied",
  );
  const s = store(deps, actor);
  check(
    s.one(
      "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      actor.companyId,
      projectId,
    ),
    403,
    "Project access denied",
  );
  return s;
}
export const homeEnabled = (d, c) =>
  enabled(d, { companyId: c }) && isEnabled(d.db, rmcFlag, d.config.mode, c);
export function context(deps, actor, projectId, permission = rmcView) {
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
    .filter((p) => can(actor, permission, { projectId: p.code }));
  const projects = available.filter(
    (p) => projectId === "all" || p.code === projectId,
  );
  check(projects.length, 403, "Plant access denied");
  return { deps, actor, s, available, projects };
}
