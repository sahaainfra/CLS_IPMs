import { files } from "../core/files/service.js";
import { check } from "../eng/validators.js";
import { scope } from "./subBills.js";

// Keep proof restricted to the slips and receipts behind this recovery.
export function evidence(d, r) {
  const g = scope(d, r.actor, r.params.id),
    { s, o, projectId: p } = g;
  const x = JSON.parse(g.bill.bill_json || "{}").rows?.find(
    (row) => row.sourceId === r.params.source,
  );
  check(x, 404, "Recovery unavailable");
  const result = { reference: x.source, note: x.note, slips: [], files: [] };
  if (!["MATERIAL", "CHARGE"].includes(x.code)) return result;
  result.slips = s.all(
    `SELECT h.reference,h.id,h.day,i.quantity_milli quantity,i.unit,i.rate_paise rate,i.returned_milli returned,
 g.reference receipt,g.id receiptId,t.reference returnNote,t.id returnId FROM inv_issue_slips h JOIN inv_issues i ON h.id=i.slip_id
 LEFT JOIN inv_stock_uses u ON u.line_id=i.id AND u.doc_type='INV_ISSUE' AND u.company_id=h.company_id AND u.deleted_at IS NULL
 LEFT JOIN inv_grn_lines gl ON gl.id=u.grn_line_id AND gl.deleted_at IS NULL
 LEFT JOIN inv_grns g ON g.id=gl.grn_id AND g.project_id=h.project_id AND g.company_id=h.company_id AND g.deleted_at IS NULL
 LEFT JOIN inv_returns t ON t.slip_id=h.id AND t.deleted_at IS NULL
 WHERE h.company_id=? AND h.project_id=? AND ((h.work_order_id=? AND h.subcontractor_id=?) OR EXISTS(SELECT 1 FROM ctr_material_links k WHERE k.slip_id=h.id AND k.work_order_id=? AND k.acknowledged_at IS NOT NULL AND k.deleted_at IS NULL)) AND h.deleted_at IS NULL AND i.deleted_at IS NULL
 AND (i.id=? OR i.id=? OR i.id IN (SELECT issue_line_id FROM ctr_material_claims WHERE id=? AND deleted_at IS NULL) OR EXISTS(SELECT 1 FROM ctr_material_accounts a JOIN ctr_material_account_lines m ON m.account_id=a.id JOIN ctr_wo_free_issue f ON f.id=m.free_issue_id
 WHERE m.account_id=? AND f.item_id=i.item_id AND (f.wbs_code IS NULL OR f.wbs_code=i.wbs_code)
 AND (h.day BETWEEN a.period_from AND a.period_to OR t.day BETWEEN a.period_from AND a.period_to OR (a.final=1 AND m.due_milli>0 AND h.day<=a.period_to))
 AND NOT EXISTS(SELECT 1 FROM ctr_material_claims c WHERE c.issue_line_id=i.id AND c.kind='MRC' AND c.deleted_at IS NULL) AND m.deleted_at IS NULL)) ORDER BY h.day,h.id LIMIT 100`,
    s.c,
    p,
    o.id,
    g.firm.partner_id,
    o.id,
    x.lineId ?? "",
    x.sourceId,
    x.sourceId,
    x.sourceId,
  );
  const ids = [
    x.sourceId,
    ...result.slips
      .flatMap((l) => [l.id, l.receiptId, l.returnId])
      .filter(Boolean),
  ];
  for (const f of s.all(
    `SELECT DISTINCT f.id,f.name FROM core_record_files r JOIN core_files f ON f.id=r.file_id WHERE r.entity_id IN (SELECT value FROM json_each(?))
 AND f.company_id=? AND f.project_id=? AND f.deleted_at IS NULL AND r.deleted_at IS NULL LIMIT 100`,
    JSON.stringify(ids),
    s.c,
    p,
  )) {
    try {
      result.files.push({ ...f, url: files(d).get(r.actor, f.id).previewUrl });
    } catch (e) {
      if (e.status !== 403) throw e;
    }
  }
  return result;
}
// A debit note names its cost code and WBS. Without a budget line of that code
// there, the credit still goes to the code.
function unbudgeted(s, l) {
  const code =
    l.place &&
    s.one(
      "SELECT code,name FROM fin_cost_codes WHERE company_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      l.costCode ?? "",
    );
  const heads = {
    MAT: "MATERIAL",
    LAB: "LABOUR",
    PLT: "EQUIPMENT",
    SUB: "SUBCONTRACT",
  };
  return (
    code && {
      id: null,
      wbs_code: l.place,
      cost_code: code.code,
      category: heads[code.code.slice(0, 3)] ?? "OVERHEAD",
      resource: l.resource ?? code.name,
    }
  );
}
export function credit(g, x) {
  const { s, o, bill: b, projectId: p } = g;
  const lines =
    x.code === "MATERIAL"
      ? x.proof
      : [
          {
            budgetLine: x.budgetLine,
            costCode: x.costCode,
            cost: x.cost ?? x.amount,
            place: x.wbs,
          },
        ];
  let posted = 0;
  const places = [];
  for (const [i, l] of lines.entries()) {
    if (!l.cost) continue;
    if (!l.budgetLine && !l.costCode && !l.itemId) continue;
    const budget = s.one(
      `SELECT l.* FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id
 WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND d.deleted_at IS NULL AND d.state='APPROVED'
 AND ((?<>'' AND l.id=?) OR (?='' AND (l.item_id=? OR l.cost_code=?) AND l.wbs_code IN
 (SELECT wbs_code FROM ctr_work_order_items WHERE work_order_id=? AND deleted_at IS NULL)))
 AND (? IS NULL OR l.wbs_code=?) ORDER BY l.id LIMIT 1`,
      s.c,
      p,
      l.budgetLine || "",
      l.budgetLine || "",
      l.budgetLine || "",
      l.itemId || "",
      l.costCode || "",
      o.id,
      l.wbs_code || l.place || null,
      l.wbs_code || l.place || null,
    ) ?? unbudgeted(s, l);
    check(budget, 409, "Check the recovery cost code");
    const amount = Math.min(x.amount - posted, l.cost);
    if (amount <= 0) continue;
    s.save("bud_cost_entries", {
      project_id: p,
      wbs_code: budget.wbs_code,
      cost_code: budget.cost_code,
      cost_head: budget.category,
      item: budget.resource,
      line_ref: budget.id,
      kind: "ACTUAL",
      amount_paise: -amount,
      quantity_milli: 0,
      doc_no: b.reference,
      event_id: b.id + "-" + x.sourceId + "-" + i,
    });
    posted += amount;
    places.push({
      wbsCode: budget.wbs_code,
      budgetLineId: budget.id ?? null,
      costCode: budget.cost_code,
      amountPaise: amount,
    });
  }
  return { posted, places };
}
