import { can } from "../../platform/authz/index.js";
import { parseProjectId } from "../../platform/widgets/home.js";
import { taxPages, pageFor } from "../../../shared/mdmPages.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { store } from "../updates/store.js";
import { writer } from "./catalog.js";
export const active = (deps, a) =>
  isEnabled(deps.db, "ff.mdm.p0603", deps.config.mode, a.companyId);
export function scope(deps, a, key, p = "all", write = false) {
  check(a?.userId, 401);
  const page = pageFor(key);
  check(
    page &&
      active(deps, a) &&
      (!taxPages.includes(key) ||
        isEnabled(deps.db, "ff.mdm.p0602", deps.config.mode, a.companyId)),
    404,
    "Page unavailable",
  );
  const allowed = (projectId) =>
    can(a, page.permission, { projectId }) &&
    (!write || can(a, writer(key), { projectId }));
  check(allowed(undefined), 403, "Access denied");
  parseProjectId(p);
  check(!write || p !== "all", 422, "Select a project");
  const available = store(deps, a)
    .all(
      "SELECT code AS id,code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      a.companyId,
    )
    .filter((x) => allowed(x.code));
  const projects = available.filter((x) => p === "all" || x.code === p);
  check(projects.length, 403, "Project access denied");
  return { projects, available };
}
