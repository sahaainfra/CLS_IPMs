// The scope of every call of a module: one project, one right and one flag. A
// module gives the flag of its base and the words of a refusal once.
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import { isEnabled } from "./flags.js";
export function moduleScope(baseFlag, denied) {
  const open = (deps, actor, flag) => {
    check(actor?.userId, 401, "Sign in required");
    check(
      [baseFlag, flag].every((f) =>
        isEnabled(deps.db, f, deps.config.mode, actor.companyId),
      ),
      404,
      "Page unavailable",
    );
  };
  // One project.
  function scope(deps, actor, projectId, right, flag) {
    open(deps, actor, flag);
    // Without the right anywhere the answer is the same with and without a project.
    check(can(actor, right), 403, denied);
    check(valid(projectId) && projectId !== "all", 422, "Choose one project");
    check(can(actor, right, { projectId }), 403, denied);
    const s = store(deps, actor);
    check(
      s.one(
        "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        projectId,
      ),
      403,
      denied,
    );
    return { deps, actor, s, projectId, day: today(deps) };
  }
  // The projects of a page: the one that is asked for, or all that are allowed.
  function projects(deps, actor, asked, right, flag) {
    open(deps, actor, flag);
    const rows = store(deps, actor)
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        actor.companyId,
      )
      .filter(
        (p) =>
          can(actor, right, { projectId: p.code }) &&
          (!asked || asked === "all" || asked === p.code),
      );
    check(rows.length, 403, denied);
    return rows;
  }
  // A record in the scope of its own project. A record of another company or
  // project answers the same as one that is not there.
  function record(deps, actor, table, id, right, flag) {
    open(deps, actor, flag);
    check(can(actor, right), 403, denied);
    const row = store(deps, actor).find(table, String(id ?? ""));
    check(
      row && can(actor, right, { projectId: row.project_id }),
      404,
      "Record not found",
    );
    return { ...scope(deps, actor, row.project_id, right, flag), row };
  }
  return { scope, projects, record };
}
