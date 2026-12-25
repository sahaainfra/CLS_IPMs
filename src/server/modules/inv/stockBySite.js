import { can } from "../../platform/authz/index.js";
import {
  reqCreate,
  spareDays,
  storesHome,
  storesReport,
  transferCreate,
  transferFlag as flag,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { offset, store, today } from "../updates/store.js";
import { averageRate } from "./posting.js";
import { freeStock, pageOf } from "./requisitions.js";
import { chooseProject } from "./service.js";
// The stock of every store side by side. Each project has its own item codes, so
// items are put together by their name and unit, and by what an approved
// transfer said is the same material.
export function sameItems(s) {
  const rows = s.all(
      `SELECT i.id,i.project_id,i.code,i.name,p.stock_unit AS unit,p.category_code AS category FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id
       WHERE i.company_id=? AND i.deleted_at IS NULL AND p.stock_unit IS NOT NULL ORDER BY i.project_id,i.code`,
      s.c,
    ),
    parent = new Map(rows.map((r) => [r.id, r.id])),
    root = (id) => {
      while (parent.get(id) !== id) id = parent.get(id);
      return id;
    },
    names = new Map();
  for (const r of rows) {
    const key = (r.name + "|" + r.unit).toLowerCase();
    if (names.has(key)) parent.set(root(r.id), root(names.get(key)));
    else names.set(key, r.id);
  }
  for (const { a, b } of s.all(
    `SELECT DISTINCT l.item_id AS a,l.to_item_id AS b FROM inv_transfer_lines l JOIN inv_transfers t ON t.id=l.transfer_id
     WHERE l.company_id=? AND l.to_item_id<>l.item_id AND t.state IN ('APPROVED','DISPATCHED','RECEIVED') AND l.deleted_at IS NULL AND t.deleted_at IS NULL`,
    s.c,
  ))
    if (parent.has(a) && parent.has(b)) parent.set(root(a), root(b));
  const groups = new Map();
  for (const r of rows) {
    const key = root(r.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return {
    rows,
    groupOf: (id) => groups.get(parent.has(id) ? root(id) : id),
    groups,
  };
}
// Issues of the last full days, and what open requisitions still ask for.
function needOf(s, storeId, itemId, day) {
  const used = s.one(
      "SELECT coalesce(sum(out_milli),0) AS n FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=? AND doc_type='INV_ISSUE' AND moved_on BETWEEN ? AND ?",
      s.c,
      storeId,
      itemId,
      offset(day, -spareDays),
      offset(day, -1),
    ).n,
    asked = s.one(
      `SELECT coalesce(sum(l.quantity_milli-l.allocated_milli),0) AS n FROM inv_requisition_lines l JOIN inv_requisitions r ON r.id=l.requisition_id
       WHERE l.company_id=? AND r.store_id=? AND l.item_id=? AND r.state IN ('SUBMITTED','APPROVED') AND l.quantity_milli>l.allocated_milli AND l.deleted_at IS NULL AND r.deleted_at IS NULL`,
      s.c,
      storeId,
      itemId,
    ).n;
  return { used, asked };
}
export function stockCell(s, storeId, itemId, day) {
  const free = freeStock(s, storeId, itemId, day),
    { used, asked } = needOf(s, storeId, itemId, day),
    k = s.one(
      "SELECT * FROM inv_stock WHERE company_id=? AND store_id=? AND item_id=? AND deleted_at IS NULL",
      s.c,
      storeId,
      itemId,
    );
  return {
    storeId,
    itemId,
    quantityMilli: free.stockMilli,
    freeMilli: free.freeMilli,
    heldMilli: free.heldMilli,
    reservedMilli: free.reservedMilli,
    damagedMilli: k?.damaged_milli ?? 0,
    valuePaise: k?.value_paise ?? 0,
    ratePaise: averageRate(k?.value_paise ?? 0, free.stockMilli),
    usedMilli: used,
    days: used ? Math.round((free.freeMilli * spareDays) / used) : null,
    spareMilli: Math.max(0, free.freeMilli - used - asked),
  };
}
const guard = (deps, actor) =>
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
export function stockBySite(deps, actor, query = {}) {
  check(actor?.userId, 401, "Sign in required");
  guard(deps, actor);
  const { projectId = "all", itemIds = "", categoryId = "", q = "" } = query,
    { projects } = chooseProject(deps, actor, projectId, storesHome),
    s = store(deps, actor),
    day = today(deps),
    // Both projects side by side, also when one of them is chosen elsewhere.
    codes = projects.map((p) => p.code),
    marks = codes.map(() => "?").join(),
    values = new Set(
      codes.filter((code) => can(actor, storesReport, { projectId: code })),
    ),
    stores = s.all(
      `SELECT id,project_id,code,name,kind FROM inv_stores WHERE company_id=? AND project_id IN (${marks}) AND state='ACTIVE' AND deleted_at IS NULL ORDER BY project_id,code`,
      s.c,
      ...codes,
    ),
    held = s.all(
      `SELECT store_id,item_id FROM inv_stock WHERE company_id=? AND project_id IN (${marks}) AND (quantity_milli>0 OR damaged_milli>0) AND deleted_at IS NULL`,
      s.c,
      ...codes,
    ),
    road = s.all(
      `SELECT t.id,t.reference,t.project_id,t.to_project_id,t.from_store_id,t.to_store_id,l.item_id,l.to_item_id,l.dispatched_milli AS milli,l.value_paise AS paise
       FROM inv_transfer_lines l JOIN inv_transfers t ON t.id=l.transfer_id WHERE t.company_id=? AND t.state='DISPATCHED' AND l.dispatched_milli>0
       AND (t.project_id IN (${marks}) OR t.to_project_id IN (${marks})) AND t.deleted_at IS NULL AND l.deleted_at IS NULL ORDER BY t.reference,l.position`,
      s.c,
      ...codes,
      ...codes,
    );
  check(projects.length, 403, "Access denied");
  check(typeof q === "string" && q.length <= 80, 422, "Shorten the search");
  const { groups } = sameItems(s),
    wanted = new Set(String(itemIds).split(",").filter(Boolean)),
    word = q.trim().toLowerCase(),
    paging = pageOf(query);
  const seen = [...groups.values()]
      .map((items) => items.filter((i) => codes.includes(i.project_id)))
      .filter((items) =>
        items.some(
          (i) =>
            held.some((h) => h.item_id === i.id) ||
            road.some((r) => [r.item_id, r.to_item_id].includes(i.id)),
        ),
      ),
    categories = s.all(
      `SELECT DISTINCT code,name FROM mdm_catalog WHERE company_id=? AND page='categories' AND project_id IN (${marks}) AND deleted_at IS NULL ORDER BY name`,
      s.c,
      ...codes,
    ),
    chips = [
      ...new Map(
        categories
          .filter((c) =>
            seen.some((items) => items.some((i) => i.category === c.code)),
          )
          .map((c) => [c.code, c]),
      ).values(),
    ],
    found = seen
      .filter(
        (items) =>
          (!wanted.size || items.some((i) => wanted.has(i.id))) &&
          (!categoryId || items.some((i) => i.category === categoryId)) &&
          (!word ||
            items.some((i) =>
              (i.name + " " + i.code).toLowerCase().includes(word),
            )),
      )
      .sort((a, b) => a[0].name.localeCompare(b[0].name));
  const row = (items) => {
    const cells = stores
        .map((x) => ({
          x,
          item: items.find(
            (i) =>
              i.project_id === x.project_id &&
              held.some((h) => h.store_id === x.id && h.item_id === i.id),
          ),
        }))
        .filter((c) => c.item)
        .map(({ x, item }) => {
          const cell = stockCell(s, x.id, item.id, day);
          return values.has(x.project_id)
            ? cell
            : { ...cell, valuePaise: null, ratePaise: null };
        }),
      transit = road
        .filter((r) =>
          items.some((i) => [r.item_id, r.to_item_id].includes(i.id)),
        )
        .map((r) => ({
          id: r.id,
          reference: r.reference,
          fromStoreId: r.from_store_id,
          toStoreId: r.to_store_id,
          project: codes.includes(r.project_id)
            ? r.project_id
            : r.to_project_id,
          quantityMilli: r.milli,
          valuePaise:
            values.has(r.project_id) || values.has(r.to_project_id)
              ? r.paise
              : null,
        })),
      add = (key) =>
        [...cells, ...transit].reduce((n, c) => n + (c[key] ?? 0), 0);
    return {
      id: items[0].id,
      name: items[0].name,
      also: [...new Set(items.map((i) => i.name))].slice(1),
      unit: items[0].unit,
      codes: items.map((i) => i.code),
      cells,
      transit,
      totalMilli: add("quantityMilli"),
      totalPaise: values.size ? add("valuePaise") : null,
    };
  };
  return {
    projects,
    day,
    stores: stores.map((x) => ({
      id: x.id,
      project: x.project_id,
      code: x.code,
      name: x.name,
    })),
    categories: chips,
    canRequest: codes.some((code) =>
      can(actor, transferCreate, { projectId: code }),
    ),
    rows: found.slice(paging.skip, paging.skip + paging.size).map(row),
    page: { page: paging.page, size: paging.size, total: found.length },
  };
}
// ---------- find stock ----------
// How far a store is, from what the project addresses say: the same project,
// then the same state, then the closest PIN code.
const place = (s, projectId) => {
  const p = s.one(
      "SELECT pin_code,state_code FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      projectId,
    ),
    site = s.one(
      "SELECT pin_code,state_code FROM proj_sites WHERE company_id=? AND project_id=? AND pin_code IS NOT NULL AND deleted_at IS NULL ORDER BY code LIMIT 1",
      s.c,
      projectId,
    );
  return {
    state: site?.state_code ?? p?.state_code ?? null,
    pin: Number(site?.pin_code ?? p?.pin_code) || null,
  };
};
function distance(from, to) {
  if (from.projectId === to.projectId) return [0, 0];
  const near = from.pin && to.pin ? Math.abs(from.pin - to.pin) : Infinity;
  return [from.state && from.state === to.state ? 1 : 2, near];
}
// It looks into every store of the company by design: the other site may have
// what this one needs. It tells the quantity and the rate, nothing else.
export function findStock(deps, actor, query = {}) {
  if (query.fromStoreId) return findNeed(deps, actor, query);
  const { itemId, qty, toStoreId } = query;
  check(actor?.userId, 401, "Sign in required");
  guard(deps, actor);
  const s = store(deps, actor),
    to = s.find("inv_stores", String(toStoreId ?? "")),
    item = s.find("mdm_items", String(itemId ?? "")),
    milli = Number(qty);
  check(to && item?.project_id === to.project_id, 422, "Check store and item");
  check(
    [transferCreate, reqCreate, storesReport].some((right) =>
      can(actor, right, { projectId: to.project_id }),
    ),
    403,
    "Stores access denied",
  );
  check(Number.isSafeInteger(milli) && milli > 0, 422, "Enter a quantity");
  const day = today(deps),
    values = can(actor, storesReport, { projectId: to.project_id }),
    items = sameItems(s).groupOf(item.id) ?? [],
    here = { projectId: to.project_id, ...place(s, to.project_id) };
  const rows = items
    .flatMap((i) =>
      s
        .all(
          `SELECT x.id,x.name,x.project_id FROM inv_stock k JOIN inv_stores x ON x.id=k.store_id
           WHERE k.company_id=? AND k.item_id=? AND k.quantity_milli>0 AND x.id<>? AND x.state='ACTIVE' AND k.deleted_at IS NULL AND x.deleted_at IS NULL`,
          s.c,
          i.id,
          to.id,
        )
        .map((x) => ({ i, x, cell: stockCell(s, x.id, i.id, day) })),
    )
    .filter((r) => r.cell.spareMilli > 0)
    .map(({ i, x, cell }) => ({
      far: distance(here, {
        projectId: x.project_id,
        ...place(s, x.project_id),
      }),
      storeId: x.id,
      store: x.name,
      project: x.project_id,
      itemId: i.id,
      item: i.name,
      unit: i.unit,
      freeMilli: cell.freeMilli,
      spareMilli: cell.spareMilli,
      enough: cell.spareMilli >= milli,
      ratePaise: values ? cell.ratePaise : null,
    }))
    .sort(
      (a, b) =>
        a.far[0] - b.far[0] ||
        (a.far[1] === b.far[1] ? 0 : a.far[1] - b.far[1]) ||
        b.spareMilli - a.spareMilli,
    )
    .map(({ far: _, ...r }) => r);
  return {
    unit: items[0]?.unit ?? null,
    toStoreId: to.id,
    itemId: item.id,
    quantityMilli: milli,
    canRequest: can(actor, transferCreate, { projectId: to.project_id }),
    rows,
  };
}
// The other way round: who could use what lies in a store. A store needs an item
// when its open requisitions and the use of the last days are more than its free
// stock. The others are named too, for a call to the site.
function findNeed(deps, actor, { itemId, fromStoreId }) {
  check(actor?.userId, 401, "Sign in required");
  guard(deps, actor);
  const s = store(deps, actor),
    from = s.find("inv_stores", String(fromStoreId)),
    item = s.find("mdm_items", String(itemId ?? ""));
  check(
    from && item?.project_id === from.project_id,
    422,
    "Check store and item",
  );
  check(
    [transferCreate, storesReport].some((right) =>
      can(actor, right, { projectId: from.project_id }),
    ),
    403,
    "Stores access denied",
  );
  const day = today(deps),
    items = sameItems(s).groupOf(item.id) ?? [],
    cell = stockCell(s, from.id, item.id, day),
    here = { projectId: from.project_id, ...place(s, from.project_id) };
  const rows = s
    .all(
      "SELECT id,name,project_id,kind FROM inv_stores WHERE company_id=? AND id<>? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY project_id,code",
      s.c,
      from.id,
    )
    .filter((x) => (x.kind === "FUEL") === (from.kind === "FUEL"))
    .map((x) => {
      const same = items.find((i) => i.project_id === x.project_id),
        { used, asked } = same
          ? needOf(s, x.id, same.id, day)
          : { used: 0, asked: 0 },
        free = same ? freeStock(s, x.id, same.id, day).freeMilli : 0;
      return {
        far: distance(here, {
          projectId: x.project_id,
          ...place(s, x.project_id),
        }),
        storeId: x.id,
        store: x.name,
        project: x.project_id,
        known: !!same,
        freeMilli: free,
        needMilli: Math.max(0, used + asked - free),
      };
    })
    .sort(
      (a, b) =>
        b.needMilli - a.needMilli ||
        b.known - a.known ||
        a.far[0] - b.far[0] ||
        (a.far[1] === b.far[1] ? 0 : a.far[1] - b.far[1]),
    )
    .map(({ far: _, ...r }) => r);
  return {
    unit: items[0]?.unit ?? null,
    fromStoreId: from.id,
    itemId: item.id,
    freeMilli: cell.freeMilli,
    canRequest: can(actor, transferCreate, { projectId: from.project_id }),
    rows,
  };
}
