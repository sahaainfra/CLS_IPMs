import { dispatch } from "../events/index.js";
import { register, snapshot, fingerprint } from "./repository.js";
import { repository } from "../workflow/repository.js";
import { check } from "../../modules/eng/validators.js";
import { isEnabled } from "../../modules/core/flags.js";

export function handleRevision(deps, actor, instance, event) {
  const { revision } = JSON.parse(instance.context);
  if (!revision) return;
  const { db, config, revisionResolvers } = deps;
  const { docType, docId, status, action, created_at: at } = event;
  const owner = revisionResolvers?.[docType];
  check(
    owner && isEnabled(db, "ff.core.revisions", config.mode, actor.companyId),
    403,
    "Revision service unavailable",
  );
  const store = register(db, actor, at);
  const data =
    status === "APPROVED"
      ? snapshot(owner, actor, docId, revision.projectId)
      : null;
  if (data)
    check(
      fingerprint(data) === revision.fingerprint,
      409,
      "Document changed after submission",
    );
  let r;
  if (revision.id == null) {
    if (status !== "APPROVED") return;
    check(
      !store.list(docType, revision.entityKey).length,
      409,
      "Baseline already registered",
    );
    r = store.capture(
      null,
      {
        entity_type: docType,
        entity_key: revision.entityKey,
        record_id: docId,
        project_id: revision.projectId,
        rev_no: 0,
        reason_type: "OTHER",
        reason: "Baseline",
        workflow_instance_id: instance.id,
        status: "APPROVED_IN_FORCE",
        approved_at: at,
        created_by: instance.submitted_by,
      },
      data,
    );
  } else {
    r = store.row(revision.id);
    check(
      r &&
        r.record_id === docId &&
        r.entity_type === docType &&
        r.entity_key === revision.entityKey,
      409,
      "Revision mismatch",
    );
    if (action === "submit") {
      check(r.status === "DRAFT" && r.created_by === actor.userId, 409);
      return store.save(r, {
        status: "SUBMITTED",
        workflow_instance_id: instance.id,
      });
    }
    check(r.workflow_instance_id === instance.id, 409);
    if (action === "resubmit") {
      check(r.status === "RETURNED" && r.created_by === actor.userId, 409);
      return store.save(r, { status: "SUBMITTED" });
    }
    check(
      r.status === "SUBMITTED" ||
        (action === "withdraw" && r.status === "RETURNED"),
      409,
    );
    if (status === "SUBMITTED") return;
    if (status !== "APPROVED") {
      const next = {
        RETURNED: "RETURNED",
        WITHDRAWN: "CANCELLED",
        REJECTED: "REJECTED",
      }[status];
      check(next, 409);
      return store.save(r, { status: next });
    }
    const previous = store.row(r.parent_revision_id);
    check(
      previous?.status === "APPROVED_IN_FORCE",
      409,
      "Parent is no longer in force",
    );
    store.save(previous, { status: "SUPERSEDED", superseded_at: at });
    r = store.save(r, { status: "APPROVED_IN_FORCE", approved_at: at });
  }
  const payload = {
    companyId: r.company_id,
    entityType: docType,
    entityKey: r.entity_key,
    recordId: docId,
    revisionId: r.id,
    revNo: r.rev_no,
    parentRevisionId: r.parent_revision_id,
    approvedAt: at,
  };
  const name = "core.revision.approved";
  const message = repository(db).insert("outbox", actor, at, {
    event: name,
    payload: JSON.stringify(payload),
  });
  dispatch(deps,actor,message,payload);
  if (owner.onApproved) {
    const result = owner.onApproved(payload, actor);
    check(
      !result?.then,
      422,
      "A transactional approval handler must be synchronous",
    );
    db.prepare("UPDATE wf_outbox SET delivered_at=? WHERE id=?").run(
      at,
      message.id,
    );
  }
}

// Refresh the amount before the first task of the next cycle is selected.
export function resubmissionContext(deps, actor, instance) {
  const context = JSON.parse(instance.context);
  const revision = context.revision;
  if (!revision) return;
  const owner = deps.revisionResolvers?.[instance.doc_type];
  check(
    owner?.canRevise(actor, instance.doc_id) === true,
    403,
    "Access denied",
  );
  const data = snapshot(owner, actor, instance.doc_id, revision.projectId);
  const { summary } = data;
  context.amountChange = summary.amount;
  if (revision.id) {
    const store = register(
      deps.db,
      actor,
      new Date((deps.clock ?? Date.now)()).toISOString(),
    );
    const r = store.row(revision.id);
    check(
      r?.status === "RETURNED" && r.created_by === actor.userId,
      403,
      "Only the maker can resubmit",
    );
    store.capture(r, {}, data);
    context.amountChange -= JSON.parse(
      store.row(r.parent_revision_id).summary_json,
    ).amount;
  }
  revision.fingerprint = fingerprint(data);
  instance.amount = context.amount = summary.amount;
  context.impactDays = summary.impactDays;
  instance.context = JSON.stringify(context);
}
