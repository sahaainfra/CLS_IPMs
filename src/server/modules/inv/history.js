import {
  gatepassType,
  papers,
  storesReport,
  transferEntity,
} from "../../../shared/stores.js";
import { writeAudit } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
// The audit trail of a Stores paper: its own record, its lines, its approval
// and its prints, in one list.
const lines = {
  inv_opening_stock: ["inv_opening_lines", "opening_id"],
  inv_requisitions: ["inv_requisition_lines", "requisition_id"],
  inv_grns: ["inv_grn_lines", "grn_id"],
  inv_issue_slips: ["inv_issues", "slip_id"],
  inv_returns: ["inv_return_lines", "return_id"],
  inv_transfers: ["inv_transfer_lines", "transfer_id"],
  inv_gate_passes: ["inv_gate_pass_lines", "gate_pass_id"],
  inv_counts: ["inv_count_lines", "count_id"],
  inv_adjustments: ["inv_adjustment_lines", "adjustment_id"],
  inv_value_reductions: ["inv_value_reduction_lines", "reduction_id"],
  inv_reconciliations: ["inv_reconciliation_lines", "reconciliation_id"],
};
const typesOf = (entity) =>
  Object.keys(papers).filter((type) => papers[type].entity === entity);
export function recordFiles(deps, entity) {
  const own = deps.fileResolvers[entity];
  return (actor, id) => {
    const s = store(deps, actor),
      row = valid(id) && s.find(entity, id);
    if (!row) return null;
    const rule = own?.(actor, id) ?? {
      projectId: row.project_id,
      // The approval of the paper decides who opens it.
      canView: typesOf(entity).some((type) =>
        deps.workflowResolvers[type]?.canView(actor, id, row.project_id),
      ),
      canAttach: false,
    };
    // The history of a transfer is open at both sites.
    const auditProjectId = [row.project_id, row.to_project_id].find(
      (projectId) => projectId && can(actor, "core.audit.view", { projectId }),
    );
    return {
      ...rule,
      auditProjectId,
      hides: !can(actor, storesReport, {
        projectId: auditProjectId ?? row.project_id,
      }),
      get related() {
        const [table, key] = lines[entity] ?? [];
        return [
          ...s
            .all(
              "SELECT id FROM wf_instances WHERE company_id=? AND doc_id=? AND doc_type LIKE 'INV_%'",
              s.c,
              id,
            )
            .map((w) => ["wf_instances", w.id]),
          ...(table
            ? s
                .all(
                  `SELECT id FROM ${table} WHERE company_id=? AND ${key}=? ORDER BY position LIMIT 100`,
                  s.c,
                  id,
                )
                .map((l) => [table, l.id])
            : []),
        ];
      },
    };
  };
}
export const withHistory = (deps) => {
  for (const { entity } of Object.values(papers))
    if (lines[entity]) deps.fileResolvers[entity] = recordFiles(deps, entity);
};
// A paper that was opened to print or taken as a file stays in its history.
const printed = {
  grns: "inv_grns",
  issues: "inv_issue_slips",
  returns: "inv_returns",
  transfers: transferEntity,
  "gate-passes": papers[gatepassType].entity,
  adjustments: "inv_adjustments",
  reconciliations: "inv_reconciliations",
};
export function notePrint(deps, actor, path, id, paper) {
  const entity = printed[path.split("/")[2]],
    s = store(deps, actor),
    row =
      entity &&
      s.one(
        `SELECT id FROM ${entity} WHERE company_id=? AND (id=? OR reference=?)`,
        s.c,
        id,
        id,
      );
  if (!row) return;
  writeAudit(
    deps.db,
    s.c,
    entity,
    row.id,
    null,
    paper.pages
      ? { event: "print" }
      : { event: "download", name: paper.fileName },
    actor.userId,
  );
}
