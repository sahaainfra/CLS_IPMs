import {
  bankCheck,
  bankEdit,
  fullNumber,
  groupLink,
  partnerView,
  statutoryEdit,
} from "../../../shared/partners.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { active } from "./access.js";
import { partnerRows } from "./partnerMaster.js";
// The projects whose partners a person may open.
export function partnerProjects(deps, a, asked = "all", right = partnerView) {
  check(a?.userId, 401, "Sign in required");
  check(active(deps, a), 404, "Page unavailable");
  const all = store(deps, a)
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        a.companyId,
      )
      .filter((p) =>
        [partnerView, right].every((k) => can(a, k, { projectId: p.code })),
      ),
    projects = all.filter((p) => !asked || asked === "all" || p.code === asked);
  check(projects.length, 403, "Project access denied");
  return { all, projects };
}
// One partner by its code, or by the row of a project. The numbers belong to
// the firm, so any project of the person that has the partner opens them.
export function partnerScope(deps, a, ref, right = partnerView, asked = "all") {
  const { projects } = partnerProjects(deps, a, asked, right),
    s = store(deps, a),
    found =
      valid(ref) &&
      s.one(
        "SELECT code FROM mdm_catalog WHERE company_id=? AND page='partners' AND (id=? OR code=?) AND deleted_at IS NULL LIMIT 1",
        s.c,
        ref,
        ref,
      );
  check(found, 404, "Partner not found");
  const rows = partnerRows(s, found.code);
  check(rows.length, 422, "The partner is not approved yet");
  const row = rows.find((r) => projects.some((p) => p.code === r.project_id));
  check(row, 403, "Project access denied");
  return {
    deps,
    actor: a,
    s,
    row,
    code: found.code,
    projectId: row.project_id,
  };
}
export const rightsOf = ({ actor, projectId }) =>
  Object.fromEntries(
    Object.entries({
      statutory: statutoryEdit,
      bank: bankEdit,
      check: bankCheck,
      number: fullNumber,
      link: groupLink,
    }).map(([key, right]) => [key, can(actor, right, { projectId })]),
  );
