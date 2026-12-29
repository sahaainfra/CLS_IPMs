import { pageFields } from "./partnerMaster.js";
import { change, writer } from "./catalog.js";
import { pageFor } from "../../../shared/mdmPages.js";
import { can } from "../../platform/authz/index.js";
import { revisions } from "../../platform/revisions/index.js";
import { register, snapshot } from "../../platform/revisions/repository.js";
import { workflow } from "../../platform/workflow/service.js";
import { instant, store } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
import { mdmView } from "../../../shared/mdmPages.js";
import { check } from "../eng/validators.js";
import { factsOf } from "./itemFacts.js";

const entityType = "MDM_CHANGE";
export const versioned = (key) =>
  [
    "items",
    "uom",
    "gst-rates",
    "hsn-sac",
    "states",
    "categories",
    "partners",
    "rates",
  ].includes(key);
const identity = (r) =>
  [r.project_id, r.page || "items", r.code, r.effective_on || ""].join(":");
const enabled = (d, a) =>
  isEnabled(d.db, "ff.mdm.p0603", d.config.mode, a.companyId) &&
  can(a, mdmView);
export function revisionOwner(deps) {
  const read = (a, id) => {
    const s = store(deps, a);
    return change(s, id) || s.find("mdm_items", id);
  };
  function canView(a, id) {
    const r = read(a, id);
    return (
      !!r &&
      versioned(r.page || "items") &&
      enabled(deps, a) &&
      can(a, pageFor(r.page || "items").permission, { projectId: r.project_id })
    );
  }
  return {
    chain: "FIN_MASTER",
    reasons: ["CORRECTION", "SCOPE_CHANGE", "RATE_CHANGE", "OTHER"],
    canViewType: (a) => enabled(deps, a),
    canView,
    canRevise: (a, id) =>
      canView(a, id) &&
      can(a, writer(read(a, id).page), { projectId: read(a, id).project_id }),
    snapshot(a, id) {
      const r = read(a, id),
        profile = !r.page && store(deps, a).find("mdm_item_profiles", id);
      const data = r.page
        ? pageFields(r.details)
        : {
            name: r.name,
            category: profile?.category,
            unit: profile?.unit,
            hsn: r.hsn || "",
            gst: r.gst_code || "",
            ...factsOf(store(deps, a), id),
          };
      return {
        projectId: r.project_id,
        effectiveFrom: r.effective_on || null,
        amount: 0,
        summary: { ...data, docNo: r.code },
      };
    },
  };
}
function current(s, id) {
  return s.one(
    "SELECT * FROM core_revisions WHERE company_id=? AND entity_type=? AND record_id=? AND deleted_at IS NULL",
    s.c,
    entityType,
    id,
  );
}
export function revisionInfo(deps, a, row) {
  const s = store(deps, a);
  if (
    !isEnabled(deps.db, "ff.core.revisions", deps.config.mode, s.c) ||
    // Purchase opens the partners, but not the revisions of the masters.
    !enabled(deps, a) ||
    !can(a, "core.revision.view", { projectId: row.project_id })
  )
    return {};
  const service = revisions(deps),
    entityKey = current(s, row.id)?.entity_key || identity(row);
  const history = service.history(a, { entityType, entityKey });
  const reasons = can(a, writer(row.page), { projectId: row.project_id })
    ? service.reasons(a, entityType)
    : [];
  return {
    history,
    reasons,
    reason: history.find((x) => x.recordId === row.id)?.reason,
    reasonType: history.find((x) => x.recordId === row.id)?.reasonType,
  };
}
export function revise(deps, a, row, old, body) {
  const s = store(deps, a),
    service = revisions(deps);
  const reason = { reason: body.reason, reasonType: body.reasonType };
  if (old.source_id && old.state !== "APPROVED") {
    const rev = current(s, row.id);
    check(rev, 409, "Revision unavailable");
    return service.edit(a, rev.id, reason, row.id + "-edit-" + row.version);
  }
  const entityKey = current(s, old.id)?.entity_key || identity(old),
    projectId = row.project_id;
  const repo = register(deps.db, a, instant(deps));
  // Imported live items predate the protocol. Preserve their original values
  // on first edit without attributing a workflow decision to the importer.
  if (!repo.list(entityType, entityKey).length) {
    const reference = old.page
      ? s.one(
          "SELECT id, updated_at FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND status='APPROVED'",
          s.c,
          entityType,
          old.id,
        )
      : null;
    check(old.in_use === 1 || reference, 409, "Missing approved source");
    const data = snapshot(
      deps.revisionResolvers[entityType],
      a,
      old.id,
      projectId,
    );
    repo.capture(
      null,
      {
        entity_type: entityType,
        entity_key: entityKey,
        record_id: old.id,
        project_id: projectId,
        rev_no: 0,
        reason_type: "OTHER",
        reason: "Baseline",
        workflow_instance_id: reference?.id ?? null,
        status: "APPROVED_IN_FORCE",
        approved_at: reference?.updated_at ?? null,
        created_by: old.created_by,
      },
      data,
    );
  }
  return service.openRevision(
    a,
    { entityType, entityKey, projectId, recordId: row.id, ...reason },
    row.id + "-revision",
  );
}
export function submitVersion(deps, a, row) {
  const service = revisions(deps);
  if (row.source_id) {
    const revision = current(store(deps, a), row.id);
    check(revision, 409, "Revision unavailable");
    const result = service.submit(a, revision.id, row.id + "-submit");
    return workflow(deps).describe(a, result.workflowInstanceId);
  }
  return service.submitBaseline(
    a,
    {
      entityType,
      entityKey: identity(row),
      projectId: row.project_id,
      recordId: row.id,
    },
    row.id + "-baseline",
  );
}

// The category code is first known inside the final approval transaction.
export function itemBaseline(deps, a, item, decision) {
  const s = store(deps, a);
  const live = s.find("mdm_items", item);
  const at = instant(deps);
  const data = snapshot(revisionOwner(deps), a, item, live.project_id);
  register(deps.db, a, at).capture(
    null,
    {
      entity_type: entityType,
      entity_key: identity(live),
      record_id: item,
      project_id: live.project_id,
      rev_no: 0,
      reason_type: "OTHER",
      reason: "Baseline",
      workflow_instance_id: decision.id,
      status: "APPROVED_IN_FORCE",
      approved_at: at,
      created_by: decision.submitted_by,
    },
    data,
  );
}
