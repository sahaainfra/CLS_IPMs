import { check } from "../eng/validators.js";
import { openRate, proposeRate } from "../mdm/pages.js";
import { atomic, store, today } from "../updates/store.js";
import {
  amendFlag as flag,
  landedRate,
  rateDifference,
  ratesView,
} from "../../../shared/procurement.js";
import {
  budgetInForce,
  budgetLine,
  chooseProject,
  procScope,
} from "./service.js";
// Rates that were approved on an order. One placed before the ERP counts from
// the day it was placed.
const approvedLines = `SELECT l.id,l.item_id,l.wbs_code,l.unit,l.rate_paise,l.freight_paise,o.project_id,o.id AS order_id,o.reference,p.name AS vendor,i.code,i.name AS item,
  CASE WHEN o.type='OPENING' THEN o.ordered_on ELSE o.approved_on END AS approved
  FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id JOIN mdm_catalog p ON p.id=o.vendor_id JOIN mdm_items i ON i.id=l.item_id
  WHERE l.company_id=? AND o.type IN ('PO','OPENING') AND o.state IN ('APPROVED','ISSUED','CLOSED') AND l.deleted_at IS NULL AND o.deleted_at IS NULL`;
const newest = " ORDER BY approved DESC,o.reference DESC,l.position";
// Each project has its own item code, so the same material goes by its name.
export function lastRates(g, itemId, limit = 5, projectIds = [g.projectId]) {
  return g.s
    .all(
      approvedLines +
        ` AND o.project_id IN (${projectIds.map(() => "?").join()})
          AND lower(i.name)=(SELECT lower(name) FROM mdm_items WHERE company_id=? AND id=?)` +
        newest +
        " LIMIT ?",
      g.s.c,
      ...projectIds,
      g.s.c,
      itemId,
      limit,
    )
    .map((r) => ({
      id: r.id,
      vendor: r.vendor,
      on: r.approved,
      project: r.project_id,
      ratePaise: r.rate_paise,
      landedPaise: landedRate({
        ratePaise: r.rate_paise,
        freightPaise: r.freight_paise,
      }),
      unit: r.unit,
      orderId: r.order_id,
      reference: r.reference,
      wbsCode: r.wbs_code,
      itemId: r.item_id,
      itemCode: r.code,
      item: r.item,
    }));
}
// The rate of the library in force for an item code, in the unit of the order.
const libraryRate = (g, code, unit) => {
  const row = g.s.one(
    "SELECT * FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='rates' AND code=? AND state='APPROVED' AND effective_on<=? AND deleted_at IS NULL ORDER BY effective_on DESC,updated_at DESC LIMIT 1",
    g.s.c,
    g.projectId,
    code,
    today(g.deps),
  );
  return row &&
    JSON.parse(row.details).unit?.toLowerCase() === unit.toLowerCase()
    ? row
    : null;
};
function chosen(deps, actor, projectId = "all") {
  check(actor?.userId, 401, "Sign in required");
  const { projects } = chooseProject(deps, actor, projectId, ratesView),
    mine = projects.filter((p) => projectId === "all" || p.code === projectId);
  check(mine.length, 403, "Procurement access denied");
  return {
    projects,
    scopes: mine.map((p) => procScope(deps, actor, p.code, ratesView, flag)),
  };
}
// The items that were bought, or the last rates of one of them.
export function purchaseRates(deps, actor, { itemId, projectId } = {}) {
  const { projects, scopes } = chosen(deps, actor, projectId),
    codes = scopes.map((g) => g.projectId),
    { s } = scopes[0];
  if (!itemId) {
    const items = new Map();
    for (const r of s.all(
      approvedLines +
        ` AND o.project_id IN (${codes.map(() => "?").join()})` +
        newest,
      s.c,
      ...codes,
    )) {
      const key = r.item.toLowerCase();
      if (!items.has(key))
        items.set(key, { id: r.item_id, name: r.item, codes: [] });
      const { codes: known } = items.get(key);
      if (!known.includes(r.code)) known.push(r.code);
    }
    return {
      projects,
      items: [...items.values()].sort((a, b) => a.name.localeCompare(b.name)),
    };
  }
  const item = s.find("mdm_items", String(itemId));
  check(item, 404, "Item unavailable");
  const known = new Map(
    scopes.map((g) => [g.projectId, { g, lines: budgetInForce(g).lines }]),
  );
  return {
    projects,
    item: { id: item.id, name: item.name },
    rows: lastRates(scopes[0], item.id, 5, codes).map((r) => {
      const { g, lines } = known.get(r.project),
        budget = budgetLine(lines, r.wbsCode, { id: r.itemId, name: r.item });
      return {
        ...r,
        budgetRatePaise: budget?.quantity_milli
          ? Math.round((budget.amount_paise * 1000) / budget.quantity_milli)
          : null,
        libraryRatePaise:
          libraryRate(g, r.itemCode, r.unit)?.rate_paise ?? null,
      };
    }),
  };
}
// The latest order rate of each item that is far from the library.
function suggestions(g) {
  const seen = new Set();
  return g.s
    .all(approvedLines + " AND o.project_id=?" + newest, g.s.c, g.projectId)
    .filter((r) => !seen.has(r.item_id) && seen.add(r.item_id))
    .flatMap((r) => {
      const rate = libraryRate(g, r.code, r.unit),
        gap = rate && r.rate_paise - rate.rate_paise;
      if (!rate || Math.abs(gap) * 100 <= rateDifference * rate.rate_paise)
        return [];
      const waiting = openRate(g.s, g.projectId, r.code);
      return [
        {
          id: r.id,
          project: g.projectId,
          itemCode: r.code,
          item: r.item,
          unit: r.unit,
          libraryRatePaise: rate.rate_paise,
          orderRatePaise: r.rate_paise,
          orderId: r.order_id,
          reference: r.reference,
          on: r.approved,
          differencePercent: Math.round((gap * 10000) / rate.rate_paise) / 100,
          state: waiting?.state ?? null,
          canSend:
            !waiting ||
            (waiting.state === "RETURNED" && waiting.created_by === g.s.me),
        },
      ];
    });
}
export function rateSuggestions(deps, actor, { projectId } = {}) {
  const { scopes } = chosen(deps, actor, projectId);
  return { rows: scopes.flatMap(suggestions) };
}
// Proposes the order rate to the library. The approval of the rate decides.
export function sendSuggestion(deps, actor, id, key) {
  check(actor?.userId, 401, "Sign in required");
  const line = store(deps, actor).find("proc_order_lines", String(id));
  check(line, 404, "Suggestion unavailable");
  const g = procScope(deps, actor, line.project_id, ratesView, flag),
    row = suggestions(g).find((r) => r.id === line.id);
  check(row, 409, "This suggestion has changed. Open the list again");
  check(row.canSend, 409, "A new rate of this item is waiting already");
  return atomic(deps.db, () => ({
    id: proposeRate(
      deps,
      actor,
      g.projectId,
      {
        code: row.itemCode,
        name: row.item,
        unit: row.unit,
        price: (row.orderRatePaise / 100).toFixed(2),
        effective: today(deps),
        source: "Last purchase order " + row.reference,
      },
      key,
    ),
  }));
}
