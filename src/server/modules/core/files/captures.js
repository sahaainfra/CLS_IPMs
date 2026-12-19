import { captures } from "../../../../shared/captures.js";
import { can } from "../../../platform/authz/index.js";
import { writeAudit } from "../../../platform/audit/index.js";
import { isEnabled } from "../flags.js";
import { check } from "../../eng/validators.js";
export function registerCapture(
  db,
  companyId,
  projectId,
  id,
  purpose,
  name,
  by,
) {
  check(captures.some((c) => c.purpose === purpose) && id && projectId && name);
  const now = new Date().toISOString();
  const result = db
    .prepare(
      "INSERT INTO core_capture_records(id,company_id,project_id,purpose,name,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
    )
    .run(id, companyId, projectId, purpose, name, by, by, now, now);
  if (result.changes)
    writeAudit(
      db,
      companyId,
      "core_capture_records",
      id,
      null,
      { projectId, purpose, name },
      by,
    );
}
function rule({ db, config }, actor, row) {
  const target = captures.find((c) => c.purpose === row.purpose);
  const projectId = row.project_id,
    allowed = (p) => can(actor, p, { projectId });
  if (
    !target ||
    !isEnabled(db, target.flag, config.mode, actor.companyId) ||
    !allowed(target.permission) ||
    !allowed("core.file.view")
  )
    return;
  const { id, name } = row;
  return {
    ...target,
    entityId: id,
    name,
    projectId,
    canView: true,
    canAttach: allowed("core.file.attach"),
    link: target.route + "?" + new URLSearchParams({ id, project: projectId }),
  };
}
export function captureRecord(deps, actor, type, id) {
  const row = deps.db
    .prepare(
      "SELECT * FROM core_capture_records WHERE company_id=? AND id=? AND deleted_at IS NULL",
    )
    .get(actor.companyId, id);
  const result = row && rule(deps, actor, row);
  if (result && (!type || result.entityType === type)) return result;
}
export function captureOptions(deps, actor, projects) {
  return projects.flatMap(({ code }) =>
    deps.db
      .prepare(
        "SELECT * FROM core_capture_records WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY name",
      )
      .all(actor.companyId, code)
      .map((row) => rule(deps, actor, row))
      .filter((r) => r?.canAttach),
  );
}
