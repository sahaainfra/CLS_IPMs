import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { can } from "../authz/index.js";
import { workflow } from "../workflow/service.js";
import { isEnabled } from "../../modules/core/flags.js";
import { valid, check, validDocumentType } from "../../modules/eng/validators.js";
import { register, changes, snapshot, fingerprint } from "./repository.js";

const openStatuses = ["DRAFT", "SUBMITTED", "RETURNED"];
const hash = (value) => createHash("sha256").update(value).digest("hex");
export function revisions(deps) {
  const { db, config, revisionResolvers = {}, clock = Date.now } = deps;
  const protocol = workflow(deps);
  const store = (actor) => register(db, actor, new Date(clock()).toISOString());
  function authorize(actor, type, action = "view", projectId = undefined) {
    check(actor, 401, "Sign in required");
    check(
      isEnabled(db, "ff.core.revisions", config.mode, actor.companyId),
      404,
      "Revisions disabled",
    );
    check(validDocumentType(type));
    const owner = revisionResolvers[type];
    check(
      owner &&
        can(actor, "core.revision." + action, { projectId }) &&
        owner.canViewType(actor) === true,
      403,
      "Access denied",
    );
    return owner;
  }
  function access(actor, r, write = false) {
    check(r, 404, "Revision not found");
    const owner = authorize(
      actor,
      r.entity_type,
      write ? "create" : "view",
      r.project_id,
    );
    check(
      owner.canView(actor, r.record_id) === true &&
        (!write || owner.canRevise(actor, r.record_id) === true),
      403,
      "Access denied",
    );
    return owner;
  }
  function reasons(actor, type) {
    const owner = authorize(actor, type);
    return store(actor)
      .all(
        "SELECT code,label FROM core_revision_reasons WHERE company_id=? AND deleted_at IS NULL ORDER BY label",
        actor.companyId,
      )
      .filter((r) => owner.reasons.includes(r.code));
  }
  function validateReason(actor, type, input) {
    check(
      reasons(actor, type).some((r) => r.code === input.reasonType),
      422,
      "Select an allowed revision reason",
    );
    check(
      typeof input.reason === "string" &&
        Array.from(input.reason.trim()).length >= 10 &&
        input.reason.length <= 2000,
      422,
      "Reason must contain at least 10 characters",
    );
    return { reason_type: input.reasonType, reason: input.reason.trim() };
  }
  function load(actor, id, write = false) {
    check(actor, 401, "Sign in required");
    check(
      (typeof id === "string" || typeof id === "number") &&
        /^\d+$/.test(String(id)) &&
        Number.isSafeInteger(+id) &&
        +id > 0,
    );
    const r = store(actor).row(+id);
    access(actor, r, write);
    return r;
  }
  function present(actor, r) {
    const s = store(actor);
    const instance = r.workflow_instance_id
      ? protocol.describe(actor, r.workflow_instance_id)
      : null;
    const successor =
      r.status === "SUPERSEDED"
        ? s.one(
            "SELECT rev_no FROM core_revisions WHERE company_id=? AND parent_revision_id=? AND approved_at IS NOT NULL AND deleted_at IS NULL",
            actor.companyId,
            r.id,
          )
        : null;
    const owner = revisionResolvers[r.entity_type];
    const writable =
      can(actor, "core.revision.create", { projectId: r.project_id }) &&
      owner.canRevise(actor, r.record_id) === true;
    return {
      id: r.id,
      entityType: r.entity_type,
      entityKey: r.entity_key,
      recordId: r.record_id,
      revNo: r.rev_no,
      parentRevisionId: r.parent_revision_id,
      projectId: r.project_id,
      status: r.status,
      reasonType: r.reason_type,
      reason: r.reason,
      createdAt: r.created_at,
      createdBy: r.created_by,
      approvedAt: r.approved_at,
      supersededAt: r.superseded_at,
      effectiveFrom: r.effective_from,
      summary: JSON.parse(r.summary_json),
      workflowInstanceId: r.workflow_instance_id,
      inForce: r.status === "APPROVED_IN_FORCE",
      waiting: r.status === "SUBMITTED",
      open: openStatuses.includes(r.status),
      waitingWith: instance?.waitingWith ?? null,
      supersededBy: successor?.rev_no ?? null,
      approvers:
        instance?.history.filter(
          (h) => h.action === "approve" && h.cycle === instance.cycle,
        ) ?? [],
      editable:
        writable &&
        actor.userId === r.created_by &&
        ["DRAFT", "RETURNED"].includes(r.status),
      canRevise: writable,
    };
  }
  function history(actor, { entityType, entityKey }) {
    authorize(actor, entityType);
    check(valid(entityKey));
    const rows = store(actor).list(entityType, entityKey);
    for (const r of rows) access(actor, r);
    return rows.map((r) => present(actor, r));
  }
  function compare(actor, { a, b }) {
    const from = load(actor, a),
      to = load(actor, b);
    check(
      from.id !== to.id &&
        from.entity_type === to.entity_type &&
        from.entity_key === to.entity_key &&
        from.project_id === to.project_id,
      422,
      "Select two revisions of the same record",
    );
    const s = store(actor);
    const lines = changes(s.materialize(from.id), s.materialize(to.id));
    const old = JSON.parse(from.summary_json),
      next = JSON.parse(to.summary_json);
    const summary = [];
    for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
      if (!isDeepStrictEqual(old[key], next[key]))
        summary.push({
          key,
          old: old[key] ?? null,
          new: next[key] ?? null,
          difference:
            Number.isSafeInteger(old[key]) && Number.isSafeInteger(next[key])
              ? next[key] - old[key]
              : null,
        });
    }
    const totals = { oldAmount: 0, newAmount: 0, difference: 0 };
    for (const line of lines)
      for (const k of Object.keys(totals)) {
        totals[k] += line[k] ?? 0;
        check(
          Number.isSafeInteger(totals[k]),
          422,
          "Total exceeds supported range",
        );
      }
    return { from: from.rev_no, to: to.rev_no, lines, summary, totals };
  }
  function write(actor, key, request, fn) {
    check(valid(key), 422, "Idempotency-Key required");
    return protocol.idempotent(actor, "revision:" + hash(key), request, fn);
  }
  function start(actor, input, key, baseline) {
    const { entityType, entityKey, recordId, projectId = null } = input;
    check(
      valid(entityKey) &&
        valid(recordId) &&
        (projectId === null || valid(projectId)),
    );
    const owner = access(
      actor,
      { entity_type: entityType, record_id: recordId, project_id: projectId },
      true,
    );
    return write(actor, key, [baseline ? "baseline" : "open", input], () => {
      const s = store(actor),
        rows = s.list(entityType, entityKey);
      for (const r of rows) access(actor, r);
      const open = rows.find((r) => openStatuses.includes(r.status));
      check(!open, 409, "Rev " + open?.rev_no + " is already open");
      const parent = rows.find((r) => r.status === "APPROVED_IN_FORCE");
      check(
        baseline ? !rows.length : !!parent,
        409,
        baseline
          ? "Baseline already registered"
          : "An approved baseline is required",
      );
      if (parent)
        check(parent.project_id === projectId, 403, "Project mismatch");
      check(
        !s.one(
          "SELECT id FROM core_revisions WHERE company_id=? AND entity_type=? AND record_id=?",
          actor.companyId,
          entityType,
          recordId,
        ),
        409,
        "Record already registered",
      );
      const data = snapshot(owner, actor, recordId, projectId);
      if (baseline)
        return launch(
          actor,
          {
            entity_type: entityType,
            entity_key: entityKey,
            record_id: recordId,
            project_id: projectId,
            reason_type: "OTHER",
          },
          data,
          key,
        );
      const r = s.capture(
        null,
        {
          entity_type: entityType,
          entity_key: entityKey,
          project_id: projectId,
          record_id: recordId,
          parent_revision_id: parent.id,
          rev_no: rows[0].rev_no + 1,
          ...validateReason(actor, entityType, input),
          status: "DRAFT",
        },
        data,
      );
      return present(actor, r);
    });
  }
  function launch(actor, r, data, key) {
    const { summary } = data;
    const parent = r.parent_revision_id
      ? store(actor).row(r.parent_revision_id)
      : null;
    const amountChange =
      summary.amount - (parent ? JSON.parse(parent.summary_json).amount : 0);
    return protocol.submit(
      actor,
      {
        docType: r.entity_type,
        docId: r.record_id,
        docNo: summary.docNo ?? r.record_id,
        projectId: r.project_id ?? "@company",
        amount: summary.amount,
        amountChange,
        impactDays: summary.impactDays,
        reasonType: r.reason_type,
        revisionType:
          r.reason_type === "SCOPE_CHANGE" ? "Scope" : r.reason_type,
        revision: {
          entityKey: r.entity_key,
          projectId: r.project_id,
          id: r.id ?? null,
          fingerprint: fingerprint(data),
        },
      },
      "revision-submit:" + hash(key),
    );
  }
  function change(actor, id, key, action, input = {}) {
    const r = load(actor, id, true);
    check(
      r.created_by === actor.userId,
      403,
      "Only the maker may edit this revision",
    );
    return write(actor, key, [action, id, input], () => {
      const s = store(actor),
        owner = revisionResolvers[r.entity_type];
      if (action === "cancel") {
        if (r.status === "DRAFT") s.save(r, { status: "CANCELLED" });
        else {
          check(
            ["SUBMITTED", "RETURNED"].includes(r.status),
            409,
            "Revision is closed",
          );
          protocol.transition(
            actor,
            r.workflow_instance_id,
            "withdraw",
            {},
            "revision-cancel:" + hash(key),
          );
        }
      } else {
        check(
          ["DRAFT", "RETURNED"].includes(r.status),
          409,
          "Revision is locked",
        );
        if (action === "edit") {
          const fields = validateReason(actor, r.entity_type, input);
          if (r.status === "RETURNED")
            check(
              fields.reason_type === r.reason_type,
              422,
              "A returned revision must keep its approval chain",
            );
          s.capture(
            r,
            fields,
            snapshot(owner, actor, r.record_id, r.project_id),
          );
        } else if (r.status === "DRAFT") {
          const data = snapshot(owner, actor, r.record_id, r.project_id);
          const updated = s.capture(r, {}, data);
          launch(actor, updated, data, key);
        } else
          protocol.transition(
            actor,
            r.workflow_instance_id,
            "resubmit",
            {},
            "revision-resubmit:" + hash(key),
          );
      }
      return present(actor, s.row(r.id));
    });
  }
  return {
    history,
    reasons,
    compare,
    get: (actor, id) => present(actor, load(actor, id)),
    submitBaseline: (a, input, key) => start(a, input, key, true),
    openRevision: (a, input, key) => start(a, input, key, false),
    submit: (a, id, key) => change(a, id, key, "submit"),
    edit: (a, id, input, key) => change(a, id, key, "edit", input),
    cancel: (a, id, key) => change(a, id, key, "cancel"),
  };
}
