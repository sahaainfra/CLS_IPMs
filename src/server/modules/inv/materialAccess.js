import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
// Only the papers behind a posted, assigned work-order issue cross this boundary.
export function maySeeMaterial(
  d,
  a,
  projectId,
  { issueId = "", returnId = "", gatePassId = "" } = {},
) {
  if (
    !projectId ||
    !a?.userId ||
    !can(a, "ctr.matrecon.view", { projectId }) ||
    !isEnabled(d.db, "ff.ctr.p1712", d.config.mode, a.companyId)
  )
    return false;
  if (![issueId, returnId, gatePassId].every((v) => typeof v === "string"))
    return false;
  return !!d.db
    .prepare(
      `SELECT 1 FROM inv_issue_slips h LEFT JOIN ctr_material_links k ON k.slip_id=h.id AND k.acknowledged_at IS NOT NULL AND k.deleted_at IS NULL
 JOIN ctr_work_orders o ON o.id=coalesce(k.work_order_id,h.work_order_id) AND o.company_id=h.company_id AND o.project_id=h.project_id
 JOIN ctr_subcontractors f ON f.id=o.subcontractor_id AND f.company_id=h.company_id
 WHERE h.company_id=? AND h.project_id=? AND h.state='POSTED' AND h.deleted_at IS NULL AND o.deleted_at IS NULL AND f.deleted_at IS NULL
 AND ((h.kind='SUBCON' AND f.partner_id=h.subcontractor_id) OR (h.kind='WBS' AND k.id IS NOT NULL))
 AND (h.id=? OR h.gate_pass_id=? OR EXISTS(SELECT 1 FROM inv_returns r WHERE r.id=? AND r.slip_id=h.id AND r.company_id=h.company_id AND r.deleted_at IS NULL))`,
    )
    .get(a.companyId, projectId, issueId, gatePassId, returnId);
}
