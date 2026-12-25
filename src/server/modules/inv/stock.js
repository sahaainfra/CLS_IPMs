import { can } from "../../platform/authz/index.js";
import {
  grnType,
  issueType,
  ledgerView,
  placeKey,
  stockFlag as flag,
  storesReport,
  transferType,
} from "../../../shared/stores.js";
import { check, valid } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import { placeFacts, projectFacts } from "./reorder.js";
import { pageOf } from "./requisitions.js";
import { chooseProject, invScope } from "./service.js";
// Every item of every store: how much, what is free, how long it lasts and the
// word that says what to do about it.
const lastDays = (s, storeId, itemId) =>
  s.one(
    `SELECT max(CASE WHEN in_milli>0 AND doc_type IN ('${grnType}','${transferType}') THEN moved_on END) AS received,
     max(CASE WHEN doc_type='${issueType}' THEN moved_on END) AS issued FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=?`,
    s.c,
    storeId,
    itemId,
  );
export function listStock(deps, actor, query = {}) {
  const { projectId = "all", storeId = "", q = "" } = query,
    { projects } = chooseProject(deps, actor, projectId, ledgerView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    ),
    paging = pageOf(query);
  check(chosen.length, 403, "Stores access denied");
  check(typeof q === "string" && q.length <= 80, 422, "Shorten the search");
  const scopes = new Map(
      chosen.map(({ code }) => [
        code,
        invScope(deps, actor, code, ledgerView, flag),
      ]),
    ),
    s = store(deps, actor),
    codes = [...scopes.keys()],
    marks = codes.map(() => "?").join(),
    stores = s.all(
      `SELECT id,project_id AS project,code,name FROM inv_stores WHERE company_id=? AND project_id IN (${marks}) AND deleted_at IS NULL ORDER BY project_id,code`,
      s.c,
      ...codes,
    );
  check(
    !storeId || stores.some((x) => x.id === storeId),
    403,
    "Stores access denied",
  );
  const word = "%" + q.trim().replace(/[\\%_]/g, "\\$&") + "%",
    found = s.all(
      `SELECT x.store_id,x.item_id,t.project_id,coalesce(k.value_paise,0) AS value_paise FROM (
        SELECT store_id,item_id FROM inv_stock WHERE company_id=? AND (quantity_milli>0 OR damaged_milli>0) AND deleted_at IS NULL
        UNION SELECT store_id,item_id FROM inv_reorder_levels WHERE company_id=? AND state='APPROVED' AND deleted_at IS NULL
        UNION SELECT t.to_store_id,coalesce(l.to_item_id,l.item_id) FROM inv_transfer_lines l JOIN inv_transfers t ON t.id=l.transfer_id
         WHERE l.company_id=? AND t.state='DISPATCHED' AND l.deleted_at IS NULL AND t.deleted_at IS NULL
       ) x JOIN inv_stores t ON t.id=x.store_id JOIN mdm_items i ON i.id=x.item_id
       LEFT JOIN inv_stock k ON k.store_id=x.store_id AND k.item_id=x.item_id AND k.deleted_at IS NULL
       WHERE t.company_id=? AND t.project_id IN (${marks}) AND t.deleted_at IS NULL AND (?='' OR t.id=?)
       AND (i.name LIKE ? ESCAPE '\\' OR i.code LIKE ? ESCAPE '\\') ORDER BY t.project_id,t.code,i.name,i.id`,
      s.c,
      s.c,
      s.c,
      s.c,
      ...codes,
      storeId,
      storeId,
      word,
      word,
    ),
    values = new Set(
      codes.filter((code) => can(actor, storesReport, { projectId: code })),
    ),
    facts = new Map(),
    of = (g) =>
      facts.get(g.projectId) ??
      facts.set(g.projectId, projectFacts(g)).get(g.projectId);
  const rows = found.slice(paging.skip, paging.skip + paging.size).map((x) => {
    const g = scopes.get(x.project_id),
      {
        draftBy: _,
        draftAt: __,
        suggested: ___,
        ...r
      } = placeFacts(g, of(g), x.store_id, x.item_id),
      last = lastDays(s, x.store_id, x.item_id),
      seen = values.has(x.project_id);
    return {
      ...r,
      project: x.project_id,
      store: stores.find((y) => y.id === x.store_id).name,
      valuePaise: seen ? r.valuePaise : null,
      ratePaise: seen ? r.ratePaise : null,
      lastReceipt: last.received,
      lastIssue: last.issued,
    };
  });
  return {
    projects,
    stores,
    day: today(deps),
    rows,
    // Of every row that was found, not only of this page.
    totalPaise: codes.every((code) => values.has(code))
      ? found.reduce((n, x) => n + x.value_paise, 0)
      : null,
    page: { page: paging.page, size: paging.size, total: found.length },
  };
}
// One store and item with the right to read its card.
export function cardPlace(deps, actor, { storeId, itemId } = {}) {
  check(actor?.userId, 401, "Sign in required");
  check(valid(storeId) && valid(itemId), 422, "Choose a store and an item");
  const s = store(deps, actor),
    place = s.find("inv_stores", storeId);
  check(place, 404, "Store unavailable");
  const g = invScope(deps, actor, place.project_id, ledgerView, flag),
    item = s.find("mdm_items", itemId);
  check(item?.project_id === place.project_id, 422, "Check store and item");
  return { g, place, item, key: placeKey(place.id, item.id) };
}
