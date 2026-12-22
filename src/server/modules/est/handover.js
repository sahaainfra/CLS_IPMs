import { issueNumber } from "../core/numbering/service.js";
import { validWbsCode } from "../../../shared/numbering.js";
import { check } from "../eng/validators.js";

// Only the final workflow decision can publish estimate codes into project WBS.
// Existing project names and issued numbers remain under the planner's control.
export function publishWbs(deps, s, record) {
  const p = record.project_id;
  const items = s.all(
    `SELECT i.wbs_code code,i.title name FROM est_items i
 JOIN est_sections sec ON sec.id=i.section_id AND sec.company_id=i.company_id AND sec.project_id=i.project_id
 WHERE sec.company_id=? AND sec.project_id=? AND sec.estimate_id=? AND sec.deleted_at IS NULL AND i.deleted_at IS NULL AND i.wbs_code IS NOT NULL ORDER BY i.wbs_code`,
    s.c,
    p,
    record.id,
  );
  for (const { code, name } of items) {
    check(
      validWbsCode(code, p),
      422,
      "Check the WBS reference before approval",
    );
    const prior = s.one(
      "SELECT project_id,deleted_at FROM proj_wbs WHERE company_id=? AND code=?",
      s.c,
      code,
    );
    if (prior) {
      check(
        prior.project_id === p && !prior.deleted_at,
        409,
        "Project WBS reference is unavailable",
      );
      continue;
    }
    const id = s.c + ":" + code;
    const number = issueNumber(deps.db, {
      companyId: s.c,
      series: "WBS",
      projectId: p,
      requestKey: id,
    });
    s.save("proj_wbs", { project_id: p, code, name, number }, null, id);
  }
}
