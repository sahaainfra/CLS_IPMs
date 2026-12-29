import { captureRecord } from "./captures.js";
import { can } from "../../../platform/authz/index.js";
import { isEnabled } from "../flags.js";
import { revisions } from "../../../platform/revisions/index.js";
import { check } from "../../eng/validators.js";
import { record } from "./validators.js";
export function permissions(deps) {
  const { db, config, fileResolvers = {} } = deps;
  function authorize(
    actor,
    permission = "core.file.view",
    projectId = undefined,
  ) {
    check(actor, 401, "Sign in required");
    check(
      isEnabled(db, "ff.core.files", config.mode, actor.companyId),
      404,
      "Files disabled",
    );
    check(can(actor, permission, { projectId }), 403, "Access denied");
  }
  function resolve(actor, type, id) {
    if (type === "core_revisions") {
      const r = revisions(deps).get(actor, id);
      return {
        projectId: r.projectId,
        canView: true,
        canAttach: r.editable || (r.inForce && r.canRevise),
        approved: !!r.approvedAt,
        approvedKinds: ["PROOF_AFTER_APPROVAL"],
      };
    }
    if (type === "core_projects" && config.demo && actor.companyId === "CLS") {
      const project = db
        .prepare(
          "SELECT code AS id FROM proj_projects WHERE code=? AND company_id=? AND deleted_at IS NULL",
        )
        .get(id, actor.companyId);
      if (project)
        return { projectId: project.id, canView: true, canAttach: true };
    }
    if (Object.hasOwn(fileResolvers, type))
      return fileResolvers[type](actor, id);
    return captureRecord(deps, actor, type, id);
  }
  function access(actor, input, action = "view", kind) {
    const permission =
      action === "audit"
        ? "core.audit.view"
        : action === "view"
          ? "core.file.view"
          : "core.file.attach";
    authorize(actor, permission);
    const { entityType, entityId } = record(input);
    const rule = resolve(actor, entityType, entityId);
    // A record can have a history before it has a file of its own.
    const seen = action === "audit" ? (rule?.canAudit ?? rule?.canView) : rule?.canView;
    check(seen === true, 403, "Record access denied");
    authorize(
      actor,
      permission,
      (action === "audit" && rule.auditProjectId) || (rule.projectId ?? null),
    );
    if (action === "attach" || action === "remove") {
      check(rule.canAttach === true, 403, "Cannot modify record files");
      if (kind && rule.attachmentKinds)
        check(rule.attachmentKinds.includes(kind), 403, "Document type denied");
      if (action === "remove")
        check(rule.canRemove !== false, 403, "Cannot remove record files");
      if (rule.approved) {
        const allowed =
          action === "remove" ? rule.approvedRemovalKinds : rule.approvedKinds;
        check(
          kind == null ? allowed?.length : allowed?.includes(kind),
          403,
          "This kind of proof is locked after approval",
        );
      }
    }
    return rule;
  }
  return { access, authorize };
}
