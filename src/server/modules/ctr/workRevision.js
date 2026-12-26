import { budgetScope, createBudgetService, current } from "../bud/service.js";
import { check } from "../eng/validators.js";
import { evaluated, orderScope, live } from "./workOrders.js";
export function startRevision(deps, a, id, b) {
  const g = orderScope(deps, a, id);
  const items = evaluated(g),
    l = items.find((x) => x.id === b.itemId);
  check(!live(g.o), 409, "Choose a draft");
  return reviseLine(g, l);
}
export function reviseLine(g, l) {
  const scope = budgetScope(g.deps, g.actor, g.projectId, "bud.budget.amend");
  check(l?.gate.blocked && !l.gate.waiting, 409, "Choose a blocked item");
  const svc = createBudgetService(scope),
    reason = (g.o.reference + " · " + l.description).slice(0, 200);
  const budget = current(scope);
  check(budget, 409, "Approve a budget before revising it");
  const d = svc.amend(budget, {
    reason,
    reasonType: l.gate.reasonType,
  });
  const old = g.s.one(
    "SELECT * FROM bud_lines WHERE company_id=? AND budget_id=? AND source_line_id=?",
    g.s.c,
    d.id,
    l.budgetLineId,
  );
  const qty = old
    ? Math.max(
        old.quantity_milli,
        l.budgetUnit === l.unit ? l.gate.usedQty : 0,
        old.quantity_milli - l.gate.quantityLeft + l.gate.requestedQty,
      )
    : l.gate.requestedQty;
  check(qty > 0, 409, "Enter the budget quantity first");
  const ratePaise = Math.max(
    old?.rate_paise || 0,
    Math.ceil(((l.gate.used + l.gate.amountPaise) * 1000) / qty),
  );
  svc.adjust(d, {
    reason,
    lines: [
      {
        id: old?.id,
        wbsCode: l.budgetWbs,
        resource: l.resource,
        unit: l.budgetUnit || l.unit,
        quantityMilli: qty,
        ratePaise,
        category:
          old?.category ||
          (l.costCode === "LAB-CON" ? "LABOUR" : "SUBCONTRACT"),
      },
    ],
  });
  const line = g.s.one(
    "SELECT * FROM bud_lines WHERE company_id=? AND budget_id=? AND resource=? AND wbs_code=? AND deleted_at IS NULL",
    g.s.c,
    d.id,
    l.resource,
    l.budgetWbs,
  );
  if (!old && line.cost_code !== l.costCode)
    g.s.save("bud_lines", { cost_code: l.costCode }, line);
  return {
    id: d.id,
    revision: d.revision,
    state: d.state,
    reasonType: l.gate.reasonType,
    lineId: line.id,
  };
}
