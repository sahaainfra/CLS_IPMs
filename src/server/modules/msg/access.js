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
