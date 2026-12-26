import baseline from "../../../../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
export function can(actor, permission, { projectId } = {}) {
  const allowed = Object.hasOwn(baseline, permission) && baseline[permission];
  if (!allowed || !actor?.userId || !actor.companyId) return false;
  if (permission === "core.words.edit" || permission === "core.words.approve") {
    const authority = permission.split(".").at(-1);
    if (!actor.wordAssignments?.some((row) => row.authority === authority)) return false;
  }
  return actor.roles.some(
    (r) =>
      allowed.includes(r.code) &&
      // Project managers and directors require an explicit payroll assignment.
      !(
        permission.startsWith("pay.") &&
        ["PM", "PD"].includes(r.code) &&
        !r.projectId
      ) &&
      (projectId === undefined ||
        r.projectId === null ||
        r.projectId === projectId),
  );
}
export function identity(db, user) {
  const roles = db
    .prepare(
      "SELECT role_code AS code,project_id AS projectId FROM iam_assignments WHERE user_id=? AND company_id=? AND deleted_at IS NULL AND (expires_on IS NULL OR expires_on>=date('now','+330 minutes'))",
    )
    .all(user.id, user.company_id);
  const actor = {
    userId: user.id,
    companyId: user.company_id,
    roles,
    name: user.name,
    user: user.login,
    designation: user.designation,
    language: user.language,
  };
  if (can(actor, "core.words.view")) {
    actor.wordAssignments = db.prepare(
      "SELECT authority,language FROM core_word_editors WHERE company_id=? AND person=? AND deleted_at IS NULL",
    ).all(actor.companyId, actor.userId);
  }
  return {
    ...actor,
    permissions: Object.keys(baseline).filter((key) => can(actor, key)),
  };
}
