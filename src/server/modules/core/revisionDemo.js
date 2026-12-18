import { createHash } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { revisions } from "../../platform/revisions/index.js";
import { check, valid } from "../eng/validators.js";

export function revisionDemo({ db, config }) {
  const enabled = config.demo && ["development", "test"].includes(config.mode);
  function get(actor, id) {
    const row = db
      .prepare(
        "SELECT * FROM core_demo_records WHERE id=? AND company_id=? AND kind='revision' AND deleted_at IS NULL",
      )
      .get(id, actor.companyId);
    return row ? JSON.parse(row.payload) : null;
  }
  function create(actor, id, data) {
    const at = new Date().toISOString();
    const inserted = db
      .prepare(
        `INSERT INTO core_demo_records(id,company_id,kind,payload,created_by,updated_by,created_at,updated_at)
 VALUES(?,?,'revision',?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
      )
      .run(
        id,
        actor.companyId,
        JSON.stringify(data),
        actor.userId,
        actor.userId,
        at,
        at,
      );
    if (inserted.changes)
      writeAudit(
        db,
        actor.companyId,
        "core_demo_records",
        id,
        null,
        data,
        actor.userId,
      );
  }
  const canViewType = (actor) =>
    enabled && actor.companyId === "CLS" && can(actor, "core.revision.view");
  const canView = (actor, id) => {
    const data = get(actor, id);
    return (
      !!data &&
      canViewType(actor) &&
      can(actor, "core.revision.view", { projectId: data.projectId })
    );
  };
  const owner = {
    chain: "STANDARD_PROJECT",
    reasons: [
      "RATE_CHANGE",
      "NEW_ITEM",
      "QTY_CHANGE",
      "SCOPE_CHANGE",
      "CORRECTION",
      "OTHER",
    ],
    canViewType,
    canView,
    canRevise: (actor, id) =>
      canView(actor, id) &&
      actor.roles.some(
        (r) => r.code === "PCE" && r.projectId === get(actor, id).projectId,
      ),
    snapshot: get,
    onApproved(event, actor) {
      const before = get(actor, event.recordId);
      const after = { ...before, approvedRevision: event.revNo };
      db.prepare(
        "UPDATE core_demo_records SET payload=?,updated_at=?,updated_by=?,version=version+1 WHERE id=? AND company_id=?",
      ).run(
        JSON.stringify(after),
        event.approvedAt,
        actor.userId,
        event.recordId,
        event.companyId,
      );
      writeAudit(
        db,
        event.companyId,
        "core_demo_records",
        event.recordId,
        before,
        after,
        actor.userId,
      );
    },
  };
  function start(deps, actor, projectId, body, key) {
    check(enabled && actor?.companyId === "CLS", 403, "Demo disabled");
    check(valid(key) && valid(projectId) && body && typeof body === "object");
    const { reasonType, reason } = body;
    const recordId =
      "DEMO-" +
      createHash("sha256")
        .update(JSON.stringify([actor.userId, key]))
        .digest("hex");
    const entityType = "TEST_REVISION";
    return transaction(db, () => {
      const service = revisions(deps);
      const parent = service
        .history(actor, { entityType, entityKey: projectId })
        .find((r) => r.inForce);
      check(parent?.canRevise, 403, "Access denied");
      const { approvedRevision, ...copy } = get(actor, parent.recordId);
      create(actor, recordId, copy);
      return service.openRevision(
        actor,
        {
          entityType,
          entityKey: projectId,
          recordId,
          projectId,
          reasonType,
          reason,
        },
        key,
      );
    });
  }
  return { owner, create, start };
}
export function withDemoRevisions(deps) {
  if (!deps.config.demo || !["development", "test"].includes(deps.config.mode))
    return deps;
  return {
    ...deps,
    revisionResolvers: {
      TEST_REVISION: revisionDemo(deps).owner,
      ...deps.revisionResolvers,
    },
  };
}
