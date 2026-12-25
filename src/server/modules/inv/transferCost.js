import { workNotGiven } from "../../../shared/stores.js";
import { budgetInForce } from "../proc/service.js";
import { placeOf, sameUnit } from "./grns.js";
import { averageRate, share } from "./posting.js";
// How a transfer is costed: docs/erp/INV_TRANSFER_COSTING.md. The receiving site
// takes the sending store's average at dispatch and the costs of the transfer,
// spread over what left the store. No mark-up is ever added.
export const transferLines = (s, id) =>
  s.all(
    "SELECT * FROM inv_transfer_lines WHERE company_id=? AND transfer_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
export const costsOf = (s, id) =>
  s.all(
    "SELECT * FROM inv_transfer_costs WHERE company_id=? AND transfer_id=? AND deleted_at IS NULL ORDER BY entered_on,rowid",
    s.c,
    id,
  );
// Each part takes what is left up to it, so that the parts add up to the paisa.
export function split(paise, parts) {
  const all = parts.reduce((n, x) => n + x, 0);
  let before = 0;
  return parts.map((part) => {
    const from = all ? share(paise, before, all) : 0;
    before += part;
    return (all ? share(paise, before, all) : 0) - from;
  });
}
// The costs of a truck over its lines: by quantity, or by value where the lines
// have different units.
export function spreadCosts(paise, lines) {
  const one = new Set(lines.map((l) => l.unit.toLowerCase())).size === 1;
  return split(
    paise,
    lines.map((l) => (one ? l.dispatched_milli : l.value_paise)),
  );
}
// What each part of a line is worth at the landed rate.
export function landedParts(l) {
  const [good, damaged, short] = split(l.landed_paise, [
    l.received_milli,
    l.damaged_milli,
    l.short_milli,
  ]);
  return { good, damaged, short };
}
export const landedRate = (l) =>
  averageRate(l.landed_paise, l.dispatched_milli);
const has = (l, item) =>
  l.item_id === item.id || l.resource.toLowerCase() === item.name.toLowerCase();
// The line of the budget that a project's stock of an item belongs to.
export function homeOf(g, item, wbsCode) {
  const line =
      !wbsCode &&
      budgetInForce(g).lines.find((l) => l.wbs_code && has(l, item)),
    place = placeOf(g, item, wbsCode || line?.wbs_code);
  return {
    wbs_code: place.wbs_code ?? workNotGiven,
    budget_line_id: place.budget_line_id,
    cost_code: place.cost_code,
    resource: place.resource,
  };
}
const side = (projectId, x) => ({
  projectId,
  wbsCode: x.wbs_code ?? workNotGiven,
  costCode: x.cost_code,
  budgetLine: x.budget_line_id,
});
// The budget may count in another unit. Its quantities are then left alone.
const counted = (s, budgetLineId, unit, milli) => {
  const line = budgetLineId && s.find("bud_lines", budgetLineId);
  return line && !sameUnit(line.unit, unit) ? 0 : milli;
};
const nameIn = (s, x, item) =>
  (x.budget_line_id && s.find("bud_lines", x.budget_line_id)?.resource) ||
  item.name;
export const costIn = (s, projectId, place, item, unit, more) => ({
  side: "in",
  to: side(projectId, place),
  item: nameIn(s, place, item),
  ...more,
  quantityMilli: counted(s, place.budget_line_id, unit, more.quantityMilli),
});
// What leaves the sending project's cost: from the lines its receipts had
// booked it on, and the rest from the line that holds the item in the budget.
export function costOut(s, t, l) {
  const uses = s
      .all(
        "SELECT * FROM inv_stock_uses WHERE company_id=? AND doc_type='INV_TRANSFER' AND line_id=? AND grn_line_id IS NOT NULL AND deleted_at IS NULL ORDER BY rowid",
        s.c,
        l.id,
      )
      .map((u) => {
        const r = s.find("inv_grn_lines", u.grn_line_id);
        return { milli: u.quantity_milli, place: r.cost_code ? r : l };
      }),
    rest = l.dispatched_milli - uses.reduce((n, u) => n + u.milli, 0),
    pieces = [...uses, { milli: rest, place: l }].filter((p) => p.milli > 0),
    paise = split(
      l.value_paise,
      pieces.map((p) => p.milli),
    ),
    item = s.find("mdm_items", l.item_id);
  return pieces.map(({ milli, place }, i) => ({
    eventId: l.id + ":value:" + i,
    side: "out",
    from: side(t.project_id, place),
    to: side(t.project_id, place),
    item: nameIn(s, place, item),
    amountPaise: paise[i],
    quantityMilli: counted(s, place.budget_line_id, l.unit, milli),
  }));
}
