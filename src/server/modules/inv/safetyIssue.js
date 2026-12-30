// The issue slip of PPE. Safety makes it with its own right and never writes stock:
// the slip, the stock, the cost and the event of Accounts are the ones of every issue.
import { issueFlag } from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { instant, today } from "../updates/store.js";
import { averageOf, fits, handOut, siteStore } from "./issues.js";
import { unitOf } from "./posting.js";
import { freeStock } from "./requisitions.js";
import { nextNumber } from "./service.js";
import { storesOf } from "./stores.js";
// The stores of the project that give material to people.
export const openStores = (g) =>
  storesOf(g)
    .filter((x) => x.state === "ACTIVE" && x.kind !== "FUEL")
    .map((x) => ({ id: x.id, name: x.name }));
export const stockLeft = (g, storeId, itemId) => freeStock(g.s, storeId, itemId, today(g.deps)).freeMilli;
// `lines`: [{ item, milli }], one for each item. `firm`: the subcontractor with its
// work order, or null for our own workers. `cost`: { costCode, budgetLineId, resource }.
export function issueForSafety(g, { storeId, lines, firm, order, wbsCode, receiver, at, cost, note }, key) {
  const { s, deps } = g,
    place = openStores(g).some((x) => x.id === storeId) && s.find("inv_stores", storeId);
  check(isEnabled(deps.db, issueFlag, deps.config.mode, s.c), 409, "The issues of Stores are switched off");
  check(place, 422, "Choose a store");
  const day = today({ clock: () => Date.parse(at) }),
    rows = lines.map((l) => {
      const row = { ...l, unit: unitOf(s, l.item.id), storeId: place.id };
      check(row.unit, 422, l.item.name + " has no stock unit yet");
      fits(g, row);
      return row;
    });
  const id = s.save("inv_issue_slips", {
    project_id: g.projectId,
    reference: nextNumber(g, "ISS", key, true),
    kind: firm ? "SUBCON" : "WBS",
    purpose: "PPE",
    store_id: place.id,
    day,
    wbs_code: wbsCode,
    note,
    subcontractor_id: firm?.partner_id ?? null,
    work_order_id: order?.id ?? null,
    receiver_name: receiver,
    state: "DRAFT",
  });
  rows.forEach((l, position) =>
    s.save("inv_issues", {
      project_id: g.projectId,
      slip_id: id,
      position,
      store_id: siteStore(s, place),
      inv_store_id: place.id,
      item_id: l.item.id,
      day,
      quantity_milli: l.milli,
      unit: l.unit,
      wbs_code: wbsCode,
      budget_line_id: cost.budgetLineId,
      cost_code: cost.costCode,
      recovery_paise: firm ? averageOf(s, l) : null,
    }),
  );
  handOut(g, id, at, "", cost.resource);
  return s.find("inv_issue_slips", id);
}
// The workers confirm their own pieces. When the last one has, the slip is confirmed.
export const slipConfirmed = (g, slip, name) =>
  slip.acknowledged_at ||
  g.s.save(
    "inv_issue_slips",
    { acknowledged_by: g.actor.userId, acknowledged_at: instant(g.deps), acknowledged_how: "APP", acknowledged_name: name },
    slip,
  );
