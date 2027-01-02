// Slow and non-moving stock in the books (ERP-178): the age of every item as Stores counts
// it, the value reduction that the books hold as a provision, the papers that made it, and
// the scrap that waits for its sale.
import { ageBuckets } from "../../../../shared/stores.js";
import { agedStock } from "../../inv/ageing.js";
import { unitOf } from "../../inv/posting.js";
import { closingStock, stockScope } from "./ledger.js";
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0),
  waste = ["SLOW", "NON_MOVING"];
const reductions = (g, project) =>
  g.s
    .all(
      `SELECT d.id,d.reference,d.month,d.state,d.posted_on,d.amount_paise,(SELECT coalesce(sum(l.posted_paise),0) FROM inv_value_reduction_lines l WHERE l.reduction_id=d.id AND l.deleted_at IS NULL) posted,
        (SELECT j.number FROM core_posting_queue q JOIN fin_journals j ON j.id=q.journal_id WHERE q.company_id=d.company_id AND q.doc_id=d.id AND q.event_name='inv.value_reduction.posted' AND q.deleted_at IS NULL LIMIT 1) journal
       FROM inv_value_reductions d WHERE d.company_id=? AND d.project_id=? AND d.state<>'WITHDRAWN' AND d.deleted_at IS NULL ORDER BY d.month DESC,d.reference DESC LIMIT 60`,
      g.s.c,
      project,
    )
    .map((r) => ({ id: r.id, reference: r.reference, month: r.month, state: r.state, postedOn: r.posted_on, amountPaise: r.state === "APPROVED" ? r.posted : r.amount_paise, journal: r.journal }));
// Scrap of the works stands in the store at no value until Accounts sells it.
const scrap = (g, project) =>
  g.s
    .all(
      `SELECT k.item_id,x.name store,i.code,i.name item,k.quantity_milli milli,k.value_paise paise FROM inv_stock k JOIN inv_stores x ON x.id=k.store_id JOIN mdm_items i ON i.id=k.item_id
       WHERE k.company_id=? AND k.project_id=? AND k.quantity_milli>0 AND k.item_id IN (SELECT scrap_item_id FROM inv_scraps WHERE company_id=k.company_id AND project_id=k.project_id AND deleted_at IS NULL) AND k.deleted_at IS NULL ORDER BY i.name,x.code`,
      g.s.c,
      project,
    )
    .map((r) => ({ itemId: r.item_id, code: r.code, item: r.item, store: r.store, unit: unitOf(g.s, r.item_id), quantityMilli: r.milli, valuePaise: r.paise }));
/** GET /fin/stock/slow. The age is always the age of today. */
export function slowStock(deps, a, q = {}) {
  const g = stockScope(deps, a, { projectId: q.projectId }),
    books = new Map(closingStock(g).map((p) => [p.id, p])),
    names = new Map(g.s.all("SELECT id,name FROM inv_stores WHERE company_id=? AND deleted_at IS NULL", g.s.c).map((x) => [x.id, x.name]));
  return {
    day: g.day,
    projects: g.projects.map(({ code, name }) => {
      const rows = agedStock({ deps, actor: a, s: g.s, projectId: code }),
        bucketOf = (days) => ageBuckets.findLastIndex(([, from]) => days >= from);
      return {
        id: code,
        name,
        costPaise: sum(rows, "costPaise"),
        reducedPaise: sum(rows, "reducedPaise"),
        currentPaise: sum(rows, "currentPaise"),
        provision: books.get(code).provision,
        buckets: ageBuckets.map(([label], i) => {
          const list = rows.filter((r) => bucketOf(r.days) === i);
          return { label, items: list.length, costPaise: sum(list, "costPaise"), reducedPaise: sum(list, "reducedPaise"), currentPaise: sum(list, "currentPaise") };
        }),
        rows: rows
          .filter((r) => waste.includes(r.band) || r.reducedPaise)
          .sort((x, y) => y.days - x.days || y.costPaise - x.costPaise)
          .slice(0, 200)
          .map((r) => ({
            id: r.id,
            item: r.item,
            code: r.code,
            store: names.get(r.storeId),
            unit: r.unit,
            quantityMilli: r.quantityMilli,
            days: r.days,
            band: r.band,
            costPaise: r.costPaise,
            reducedPaise: r.reducedPaise,
            currentPaise: r.currentPaise,
          })),
        reductions: reductions(g, code),
        scrap: scrap(g, code),
      };
    }),
  };
}
