import { revisions } from "../../platform/revisions/index.js";
import { register, snapshot } from "../../platform/revisions/repository.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { store, instant } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
const entityType = "PLANT_ACTION";
export function planOwner(deps) {
  const view = (a, id) => {
    const s = store(deps, a),
      r = s.find("plant_actions", id);
    return (
      r?.kind === "pm-schedule" &&
      !!s.find("plant_pm_plans", id) &&
      can(a, "plant.register.view", { projectId: r.project_id })
    );
  };
  return {
    chain: "STANDARD_PROJECT_NO_MONEY",
    reasons: ["CORRECTION", "SCOPE_CHANGE", "OTHER"],
    canViewType: (a) =>
      isEnabled(deps.db, "ff.plant.p1705", deps.config.mode, a.companyId) &&
      isEnabled(deps.db, "ff.plant.register", deps.config.mode, a.companyId) &&
      can(a, "plant.register.view"),
    canView: view,
    canRevise: (a, id) =>
      view(a, id) &&
      can(a, "plant.machine.create", {
        projectId: store(deps, a).find("plant_actions", id).project_id,
      }),
    snapshot(a, id) {
      const s = store(deps, a),
        r = s.find("plant_actions", id),
        p = s.find("plant_pm_plans", id);
      return {
        projectId: r.project_id,
        amount: 0,
        summary: {
          docNo: r.number,
          machine: r.machine_id,
          day: r.day,
          unit: p.unit,
          interval: p.interval_count,
          last: p.last_day ?? p.last_milli,
          warning: p.warning,
          checklist: p.checklist,
          critical: p.critical,
          scope: p.class_id ?? "Machine",
        },
      };
    },
  };
}
export function submitSchedule(deps, a, r, b) {
  const s = store(deps, a),
    service = revisions(deps),
    projectId = b.projectId,
    recordId = r.id;
  if (!b.replacesId)
    return service.submitBaseline(
      a,
      { entityType, projectId, recordId, entityKey: r.id },
      r.id,
    );
  const old = s.find("plant_actions", b.replacesId),
    plan = s.find("plant_pm_plans", b.replacesId);
  const original = s.one(
    "SELECT id,updated_at FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND status='APPROVED' AND deleted_at IS NULL",
    s.c,
    entityType,
    b.replacesId,
  );
  check(
    original &&
      plan &&
      old?.project_id === projectId &&
      old.machine_id === b.machineId,
    422,
    "Choose the approved plan for this machine",
  );
  const current = s.one(
    "SELECT * FROM core_revisions WHERE company_id=? AND entity_type=? AND record_id=? AND deleted_at IS NULL",
    s.c,
    entityType,
    old.id,
  );
  check(
    !current || current.status === "APPROVED_IN_FORCE",
    409,
    "Service plan already revised",
  );
  const entityKey = current?.entity_key ?? old.id;
  if (!current) {
    const data = snapshot(
      deps.revisionResolvers[entityType],
      a,
      old.id,
      projectId,
    );
    register(deps.db, a, instant(deps)).capture(
      null,
      {
        entity_type: entityType,
        entity_key: entityKey,
        record_id: old.id,
        project_id: projectId,
        rev_no: 0,
        reason_type: "OTHER",
        reason: "Baseline",
        workflow_instance_id: original.id,
        status: "APPROVED_IN_FORCE",
        approved_at: original.updated_at,
        created_by: old.created_by,
      },
      data,
    );
  }
  const revision = service.openRevision(
    a,
    {
      entityType,
      entityKey,
      recordId,
      projectId,
      reasonType: b.reasonType,
      reason: b.reason,
    },
    r.id,
  );
  return service.submit(a, revision.id, r.id + "-submit");
}
