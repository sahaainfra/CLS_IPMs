// What was used against what should have been used (ERP-178). Nothing is worked out a
// second time here: the theory of Stores (Step 16: budget norms, mix design, machine hours)
// comes from `pulled` and `judged`, the check of the client's contract from Client billing
// (ERP-136), and the free material from the accounts of Subcontracts.
import { homeView as billView } from "../../../../shared/bill.js";
import { can } from "../../../platform/authz/index.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { view as freeView } from "../../ctr/materialIssues.js";
import { categoryOf } from "../../inv/holds.js";
import { judged, pulled } from "../../inv/reconciliations.js";
import { valueOf } from "../../inv/posting.js";
import { yearStart } from "../../../../shared/finBooks.js";
import { stockScope } from "./ledger.js";
// The materials that the books compare: cement, steel, aggregate and sand.
const compared = ["CEM", "STL", "AGG"];
const share = (part, all) => (all ? Math.round((part * 10000) / all) : null);
// The last check that Client billing kept, with every material of it.
function clientCheck(g, project) {
  if (!can(g.actor, billView, { projectId: project })) return { hidden: true, rows: [] };
  const { s } = g,
    last = s.one(
      `SELECT c.reference,c.checked_on,c.bill_id,b.reference bill FROM bill_consumption_checks c LEFT JOIN bill_bills b ON b.id=c.bill_id
       WHERE c.company_id=? AND c.project_id=? AND c.checked_on<=? AND c.deleted_at IS NULL ORDER BY c.checked_on DESC,c.reference DESC LIMIT 1`,
      s.c,
      project,
      g.day,
    );
  return {
    hidden: false,
    reference: last?.reference ?? null,
    on: last?.checked_on ?? null,
    bill: last?.bill ?? null,
    rows: last
      ? s
          .all(
            "SELECT * FROM bill_consumption_checks WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL ORDER BY difference_bp DESC,material",
            s.c,
            project,
            last.reference,
          )
          .map((c) => ({
            material: c.material,
            unit: c.unit,
            shouldMilli: c.theoretical_milli,
            usedMilli: c.actual_milli,
            differenceMilli: c.actual_milli - c.theoretical_milli,
            bp: c.difference_bp,
            plusBp: c.plus_bp,
            minusBp: c.minus_bp,
            word: c.word === "WITHIN" ? "WITHIN" : c.word === "NOT_KNOWN" ? "NOT_KNOWN" : "BEYOND",
            under: c.word === "BELOW",
            beyondMilli: c.beyond_milli,
            ratePaise: c.rate_paise,
            beyondPaise: c.word === "ABOVE" && c.rate_paise ? valueOf(c.beyond_milli, c.rate_paise) : null,
          }))
      : [],
  };
}
// The same question from the stores alone, for a period.
function byStores(g, project, from, to) {
  const { s } = g,
    own = { deps: g.deps, actor: g.actor, s, projectId: project },
    items = s
      .all(
        "SELECT DISTINCT i.* FROM inv_stock_moves m JOIN mdm_items i ON i.id=m.item_id WHERE m.company_id=? AND m.project_id=? AND m.moved_on BETWEEN ? AND ? AND m.deleted_at IS NULL",
        s.c,
        project,
        from,
        to,
      )
      .filter((i) => compared.includes(categoryOf(own, i)?.code))
      .map((i) => i.id);
  if (!items.length) return [];
  return pulled(own, { storeId: null, itemIds: items, from, to })
    .map(({ item, parts, allowance, ratePaise }) => {
      const j = judged(parts, allowance, ratePaise),
        known = j.shouldMilli !== null,
        over = known && j.excessMilli > 0;
      return {
        itemId: item.id,
        code: item.code,
        item: item.name,
        unit: item.unit,
        shouldMilli: j.shouldMilli,
        usedMilli: j.netMilli,
        differenceMilli: known ? j.netMilli - j.shouldMilli : null,
        bp: known ? share(j.netMilli - j.shouldMilli, j.shouldMilli) : null,
        plusBp: allowance,
        word: known ? (over ? "BEYOND" : "WITHIN") : j.word === "UNUSED" ? "UNUSED" : "NOT_KNOWN",
        why: known || j.word === "UNUSED" ? null : j.word,
        beyondMilli: over ? j.excessMilli : 0,
        ratePaise,
        beyondPaise: over ? j.excessPaise : null,
        works: parts.map((p) => ({ kind: p.kind, name: p.name, usedMilli: p.netMilli, shouldMilli: p.shouldMilli, why: p.why })),
      };
    })
    .filter((r) => r.word !== "UNUSED");
}
// What a subcontractor got free and has to account for.
function freeMaterial(g, project) {
  if (!can(g.actor, freeView, { projectId: project })) return [];
  return g.s
    .all(
      `SELECT a.id,a.reference,a.state,a.period_from,a.period_to,a.recovery_paise,o.reference work_order,m.name firm,l.due_milli,l.excess_milli,l.recovery_paise line_paise,i.name item,coalesce(p.stock_unit,p.unit) unit
       FROM ctr_material_accounts a JOIN ctr_work_orders o ON o.id=a.work_order_id LEFT JOIN ctr_subcontractors x ON x.id=o.subcontractor_id LEFT JOIN mdm_catalog m ON m.id=x.partner_id
       JOIN ctr_material_account_lines l ON l.account_id=a.id AND l.deleted_at IS NULL JOIN ctr_wo_free_issue f ON f.id=l.free_issue_id JOIN mdm_items i ON i.id=f.item_id LEFT JOIN mdm_item_profiles p ON p.id=i.id
       WHERE a.company_id=? AND a.project_id=? AND a.state NOT IN ('WITHDRAWN','CANCELLED') AND a.period_from<=? AND a.deleted_at IS NULL ORDER BY a.reference DESC,i.name LIMIT 60`,
      g.s.c,
      project,
      g.day,
    )
    .map((r) => ({
      id: r.id + "~" + r.item,
      reference: r.reference,
      state: r.state,
      from: r.period_from,
      to: r.period_to,
      workOrder: r.work_order,
      firm: r.firm,
      item: r.item,
      unit: r.unit,
      dueMilli: r.due_milli,
      excessMilli: r.excess_milli,
      recoveryPaise: r.line_paise,
    }));
}
/** GET /fin/stock/reconciliation */
export function reconciliation(deps, a, q = {}) {
  const g = stockScope(deps, a, q),
    from = q.from ? String(q.from) : yearStart(g.day);
  check(date(from) && from <= g.day, 422, "Choose the first and the last day");
  return {
    day: g.day,
    today: g.now,
    from,
    projects: g.projects.map(({ code, name }) => ({
      id: code,
      name,
      client: clientCheck(g, code),
      stores: byStores(g, code, from, g.day),
      free: freeMaterial(g, code),
    })),
  };
}
