import "../inv/events.js";
import { on } from "../../platform/events/index.js";
import { store } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";

// An MRC can cover several work orders. Allocate by net issue quantity, leaving
// the shares already reserved by an SMR out, without reallocating those shares.
export function claimsForStores(p, actor, d) {
  if (!isEnabled(d.db, "ff.ctr.p1712", d.config.mode, actor.companyId)) return;
  const s = store(d, actor),
    r = s.find("inv_reconciliations", p.docId || "");
  if (!r || r.state !== "APPROVED" || r.project_id !== p.projectId) return;
  for (const x of p.recoveries || []) {
    if (!(x.amountPaise > 0)) continue;
    const rows = s.all(
      `SELECT i.id,o.id orderId,i.quantity_milli-coalesce(i.returned_milli,0) qty,c.id claim
 FROM inv_issues i JOIN inv_issue_slips h ON h.id=i.slip_id LEFT JOIN ctr_material_links k ON k.slip_id=h.id AND k.acknowledged_at IS NOT NULL AND k.deleted_at IS NULL
 JOIN ctr_work_orders o ON o.id=coalesce(k.work_order_id,h.work_order_id) AND o.project_id=h.project_id AND o.company_id=h.company_id
 JOIN ctr_subcontractors f ON f.id=o.subcontractor_id
 LEFT JOIN ctr_material_claims c ON c.issue_line_id=i.id
 WHERE h.company_id=? AND h.project_id=? AND h.state='POSTED' AND h.day BETWEEN ? AND ?
 AND h.deleted_at IS NULL AND i.deleted_at IS NULL AND i.item_id=? AND (f.partner_id=? OR f.id=?) AND (? IS NULL OR h.store_id=?)
 AND i.returnable=0 AND EXISTS (SELECT 1 FROM ctr_wo_free_issue l WHERE l.item_id=i.item_id AND l.work_order_id=o.id AND l.deleted_at IS NULL)
 ORDER BY h.day,h.reference,i.position`,
      s.c,
      r.project_id,
      r.from_on,
      r.to_on,
      x.itemId,
      x.subcontractorId,
      x.subcontractorId,
      r.store_id,
      r.store_id,
    );
    const total = rows.reduce((n, l) => n + l.qty, 0);
    let used = 0;
    for (const l of rows) {
      if (!l.qty) continue;
      const before = Math.round((used * x.amountPaise) / total);
      used += l.qty;
      if (l.claim) continue;
      s.save("ctr_material_claims", {
        project_id: p.projectId,
        work_order_id: l.orderId,
        issue_line_id: l.id,
        source_id: r.id,
        source_ref: r.reference,
        kind: "MRC",
        amount_paise: Math.round((used * x.amountPaise) / total) - before,
      });
    }
  }
}
on("inv.reconciliation.approved", claimsForStores);
// Another module that gives material on a work order and says what comes back.
const others = [];
export const registerRecovery = (read) => others.push(read);
export function storesAdjustments(g, reserved, add) {
  const { s, o } = g;
  // { id, name, source, slipId, lineId, cost, wbsCode, costCode, resource }
  for (const x of others.flatMap((read) => read(g))) {
    if (reserved.has(x.id) || !(x.cost > 0)) continue;
    add("MATERIAL", x.name, x.cost, x.source, {
      sourceId: x.id,
      claim: true,
      slipId: x.slipId,
      lineId: x.lineId,
      cost: x.cost,
      proof: [
        {
          // The credit goes where the issue put its cost: its cost code at its WBS.
          costCode: x.costCode,
          place: x.wbsCode,
          resource: x.resource,
          cost: x.cost,
          name: x.source,
        },
      ],
    });
  }
  for (const l of s.all(
    `SELECT c.*,i.item_id,i.wbs_code,i.unit,i.rate_paise,h.id slipId,h.acknowledged_at,k.acknowledged_at assigned FROM ctr_material_claims c JOIN inv_issues i ON i.id=c.issue_line_id JOIN inv_issue_slips h ON h.id=i.slip_id LEFT JOIN ctr_material_links k ON k.slip_id=h.id AND k.deleted_at IS NULL WHERE c.company_id=? AND c.work_order_id=? AND c.deleted_at IS NULL AND c.kind='MRC' AND c.amount_paise>0 ORDER BY c.source_ref,c.id`,
    s.c,
    o.id,
  )) {
    if (reserved.has(l.id) || (!l.acknowledged_at && !l.assigned)) continue;
    add("MATERIAL", "Stores reconciliation", l.amount_paise, l.source_ref, {
      sourceId: l.id,
      claim: true,
      slipId: l.slipId,
      cost: l.amount_paise,
      proof: [
        {
          itemId: l.item_id,
          wbs_code: l.wbs_code,
          cost: l.amount_paise,
          unit: l.unit,
          rate_paise: l.rate_paise,
          name: l.source_ref,
          excess_milli: Math.round((l.amount_paise * 1000) / l.rate_paise),
        },
      ],
    });
  }
}
