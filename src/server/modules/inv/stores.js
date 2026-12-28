import { check, valid } from "../eng/validators.js";
import {
  damagedBin,
  openingFlag,
  scrapBin,
  storeEdit,
  storeKinds,
  storesHome,
} from "../../../shared/stores.js";
import { can } from "../../platform/authz/index.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { chooseProject, invScope } from "./service.js";
export const storesOf = (g) =>
  g.s.all(
    "SELECT * FROM inv_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
    g.s.c,
    g.projectId,
  );
const binsOf = (s, id) =>
  s.all(
    "SELECT id,code,name,version FROM inv_bins WHERE company_id=? AND store_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
    id,
  );
const tanksOf = (g) =>
  g.s.all(
    "SELECT id,code,name FROM proj_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
    g.s.c,
    g.projectId,
  );
// Whoever is a Storekeeper of the project now.
const keepersOf = (g) =>
  g.s.all(
    `SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments r ON r.user_id=u.id AND r.company_id=u.company_id
     WHERE u.company_id=? AND u.deleted_at IS NULL AND r.deleted_at IS NULL AND r.role_code='SK' AND (r.project_id IS NULL OR r.project_id=?)
     AND (r.expires_on IS NULL OR r.expires_on>=?) ORDER BY u.name`,
    g.s.c,
    g.projectId,
    today(g.deps),
  );
export function listStores(deps, actor, { projectId } = {}) {
  const { projects, project } = chooseProject(
      deps,
      actor,
      projectId,
      storesHome,
    ),
    chosen =
      !projectId || projectId === "all"
        ? projects.map((p) => p.code)
        : [project],
    scopes = chosen.map((code) =>
      invScope(deps, actor, code, storesHome, openingFlag),
    ),
    mine = scopes.filter((g) =>
      can(actor, storeEdit, { projectId: g.projectId }),
    );
  return {
    projects,
    // Where this person may set up a store, and whom to ask elsewhere.
    editable: mine.map((g) => ({
      project: g.projectId,
      keepers: keepersOf(g),
      tanks: tanksOf(g),
    })),
    setUpBy: [
      ...new Set(scopes.flatMap((g) => keepersOf(g).map((p) => p.name))),
    ],
    rows: scopes.flatMap((g) => storesOf(g).map((r) => rowOf(g, r))),
  };
}
const rowOf = (g, r) => ({
  id: r.id,
  version: r.version,
  project: r.project_id,
  code: r.code,
  name: r.name,
  kind: r.kind,
  kindLabel: storeKinds[r.kind],
  storekeeper: r.storekeeper_id ? g.s.person(r.storekeeper_id)?.name : null,
  storekeeperId: r.storekeeper_id,
  tank: r.kind === "FUEL" ? r.site_store_id : null,
  state: r.state,
  used: usedStore(g.s, r.id),
  bins: binsOf(g.s, r.id),
});
// ---------- setting stores up on the page ----------
// Every paper that names a store. A store that one of them names keeps its
// code, its kind and its tank.
const papersOf = [
  ["inv_stock_moves", "store_id"],
  ["inv_opening_lines", "store_id"],
  ["inv_grns", "store_id"],
  ["inv_requisitions", "store_id"],
  ["inv_issue_slips", "store_id"],
  ["inv_returns", "store_id"],
  ["inv_transfers", "from_store_id"],
  ["inv_transfers", "to_store_id"],
  ["inv_counts", "store_id"],
  ["inv_adjustments", "store_id"],
  ["inv_gate_passes", "store_id"],
  ["inv_scraps", "store_id"],
  ["inv_reorder_levels", "store_id"],
  ["inv_reconciliations", "store_id"],
];
const usedStore = (s, id) =>
  papersOf.some(([table, column]) =>
    s.one(
      `SELECT 1 FROM ${table} WHERE company_id=? AND ${column}=? AND deleted_at IS NULL`,
      s.c,
      id,
    ),
  );
const over = "'REJECTED','WITHDRAWN','CANCELLED'";
// A paper that is not finished, by the states that finish it.
const openPapers = [
  ["Goods receipt", "inv_grns", "store_id", `'POSTED',${over}`],
  ["Requisition", "inv_requisitions", "store_id", `'CLOSED','ISSUED',${over}`],
  ["Issue", "inv_issue_slips", "store_id", `'POSTED',${over}`],
  ["Return", "inv_returns", "store_id", `'POSTED',${over}`],
  ["Transfer", "inv_transfers", "from_store_id", `'RECEIVED',${over}`],
  ["Transfer", "inv_transfers", "to_store_id", `'RECEIVED',${over}`],
  ["Stock count", "inv_counts", "store_id", `'POSTED',${over}`],
  ["Adjustment", "inv_adjustments", "store_id", `'APPROVED',${over}`],
  ["Gate pass", "inv_gate_passes", "store_id", `'CLOSED',${over}`],
  ["Reconciliation", "inv_reconciliations", "store_id", `'APPROVED',${over}`],
];
// What still keeps a store open, or an empty text.
function leftIn(s, id) {
  const has = (from, ...v) => s.one("SELECT 1 FROM " + from, ...v);
  if (
    has(
      "inv_stock WHERE company_id=? AND store_id=? AND (quantity_milli>0 OR damaged_milli>0) AND deleted_at IS NULL",
      s.c,
      id,
    )
  )
    return "The store has stock";
  if (
    has(
      "inv_reservations WHERE company_id=? AND store_id=? AND quantity_milli>0 AND deleted_at IS NULL",
      s.c,
      id,
    )
  )
    return "Stock of the store is reserved";
  if (
    has(
      `inv_opening_lines l JOIN inv_opening_stock o ON o.id=l.opening_id WHERE l.company_id=? AND l.store_id=? AND o.state NOT IN ('APPROVED',${over}) AND l.deleted_at IS NULL AND o.deleted_at IS NULL`,
      s.c,
      id,
    )
  )
    return "Stock before the ERP waits for approval";
  for (const [word, table, column, done] of openPapers) {
    const paper = s.one(
      `SELECT reference FROM ${table} WHERE company_id=? AND ${column}=? AND state NOT IN (${done}) AND deleted_at IS NULL ORDER BY reference LIMIT 1`,
      s.c,
      id,
    );
    if (paper) return word + " " + paper.reference + " is open";
  }
  return "";
}
const textOf = (v, max, word) => {
  const text = typeof v === "string" ? v.trim() : "";
  check(text && text.length <= max, 422, word);
  return text;
};
const codeOf = (v) => {
  const code = textOf(v, 20, "Enter the code").toUpperCase();
  check(/^[A-Z0-9][A-Z0-9/-]*$/.test(code), 422, "Check the code");
  return code;
};
// The unique key counts every row, so a code is never used a second time.
function freeCode(g, code, self = "") {
  const old = g.s.one(
    "SELECT name FROM inv_stores WHERE company_id=? AND code=? COLLATE NOCASE AND id<>?",
    g.s.c,
    code,
    self,
  );
  check(!old, 409, code + " is the code of " + old?.name);
  return code;
}
function keeperOf(g, id) {
  if (!id) return null;
  check(
    keepersOf(g).some((p) => p.id === id),
    422,
    "Choose a Storekeeper of this project",
  );
  return id;
}
function tankOf(g, kind, tank, self = "") {
  if (kind !== "FUEL") {
    check(!tank, 422, "Only a fuel tank needs a tank of the project");
    return null;
  }
  check(
    tanksOf(g).some((x) => x.id === tank),
    422,
    "Choose the tank of this project",
  );
  const old = g.s.one(
    "SELECT name FROM inv_stores WHERE company_id=? AND site_store_id=? AND id<>? AND deleted_at IS NULL",
    g.s.c,
    tank,
    self,
  );
  check(!old, 409, "This tank belongs to " + old?.name);
  return tank;
}
const answer = (g, id) => rowOf(g, g.s.find("inv_stores", id));
export function createStore(deps, actor, b) {
  const g = invScope(deps, actor, b?.projectId, storeEdit, openingFlag);
  check(Object.hasOwn(storeKinds, b.kind ?? ""), 422, "Choose the kind");
  return atomic(deps.db, () =>
    answer(
      g,
      g.s.save("inv_stores", {
        project_id: g.projectId,
        code: freeCode(g, codeOf(b.code)),
        name: textOf(b.name, 80, "Enter the name"),
        kind: b.kind,
        site_store_id: tankOf(g, b.kind, b.tankId || null),
        storekeeper_id: keeperOf(g, b.storekeeperId),
        state: "ACTIVE",
      }),
    ),
  );
}
// A store with the right to set it up. Another project's answers 403.
function storeScope(deps, actor, id) {
  check(actor?.userId, 401, "Sign in required");
  const row = store(deps, actor).find("inv_stores", String(id));
  check(row, 404, "Store unavailable");
  return {
    g: invScope(deps, actor, row.project_id, storeEdit, openingFlag),
    row,
  };
}
export function changeStore(deps, actor, id, b) {
  const { g, row } = storeScope(deps, actor, id),
    { s } = g;
  check(b?.version === row.version, 409, "Record changed");
  return atomic(deps.db, () => {
    const next = {};
    if (b.name !== undefined) next.name = textOf(b.name, 80, "Enter the name");
    if (b.storekeeperId !== undefined)
      next.storekeeper_id =
        b.storekeeperId === row.storekeeper_id
          ? row.storekeeper_id
          : keeperOf(g, b.storekeeperId);
    if ([b.code, b.kind, b.tankId].some((v) => v !== undefined)) {
      const kind = b.kind ?? row.kind;
      check(Object.hasOwn(storeKinds, kind), 422, "Choose the kind");
      const tank = b.tankId === undefined ? row.site_store_id : b.tankId,
        code = b.code === undefined ? row.code : codeOf(b.code);
      if (
        code !== row.code ||
        kind !== row.kind ||
        (tank || null) !== row.site_store_id
      ) {
        check(
          !usedStore(s, row.id),
          409,
          "The store is in use. Its code, kind and tank stay as they are",
        );
        Object.assign(next, {
          code: freeCode(g, code, row.id),
          kind,
          site_store_id: tankOf(
            g,
            kind,
            kind === "FUEL" ? tank || null : b.tankId || null,
            row.id,
          ),
        });
      }
    }
    if (b.state !== undefined && b.state !== row.state) {
      check(
        ["ACTIVE", "CLOSED"].includes(b.state),
        422,
        "Choose Active or Closed",
      );
      const left = b.state === "CLOSED" && leftIn(s, row.id);
      check(!left, 409, left + ". Finish it before you close the store");
      next.state = b.state;
    }
    check(Object.keys(next).length, 422, "Nothing to change");
    s.save("inv_stores", next, row);
    return answer(g, row.id);
  });
}
const binPapers = [
  "inv_opening_lines",
  "inv_grn_lines",
  "inv_return_lines",
  "inv_scraps",
];
export function createBin(deps, actor, id, b) {
  const { g, row } = storeScope(deps, actor, id);
  return atomic(deps.db, () => {
    const code = codeOf(b?.code),
      name = textOf(b.name, 80, "Enter the name"),
      old = g.s.one(
        "SELECT * FROM inv_bins WHERE company_id=? AND store_id=? AND code=? COLLATE NOCASE",
        g.s.c,
        row.id,
        code,
      );
    check(!old || old.deleted_at, 409, code + " is the code of " + old?.name);
    // The unique key counts a removed bin too, so it comes back.
    if (old) g.s.save("inv_bins", { name, deleted_at: null }, old);
    else
      g.s.save("inv_bins", {
        project_id: g.projectId,
        store_id: row.id,
        code,
        name,
      });
    return answer(g, row.id);
  });
}
export function changeBin(deps, actor, id, b) {
  check(actor?.userId, 401, "Sign in required");
  const bin = store(deps, actor).find("inv_bins", String(id));
  check(bin, 404, "Bin unavailable");
  const { g, row } = storeScope(deps, actor, bin.store_id),
    { s } = g;
  check(b?.version === bin.version, 409, "Record changed");
  return atomic(deps.db, () => {
    if (b.remove === true) {
      check(
        ![damagedBin, scrapBin].includes(bin.code),
        409,
        "Damaged and scrap material need this bin",
      );
      check(
        !binPapers.some((table) =>
          s.one(
            `SELECT 1 FROM ${table} WHERE company_id=? AND bin_id=? AND deleted_at IS NULL`,
            s.c,
            bin.id,
          ),
        ),
        409,
        "A stock paper names this bin",
      );
      s.save("inv_bins", { deleted_at: instant(deps) }, bin);
    } else
      s.save("inv_bins", { name: textOf(b.name, 80, "Enter the name") }, bin);
    return answer(g, row.id);
  });
}
// Sets a store up. A store that is there already stays as it is.
export function setUpStore(g, b) {
  check(
    valid(b.code) && valid(b.name) && Object.hasOwn(storeKinds, b.kind),
    422,
    "Check the store",
  );
  const old = g.s.one(
    "SELECT * FROM inv_stores WHERE company_id=? AND code=? AND deleted_at IS NULL",
    g.s.c,
    b.code,
  );
  if (old) return old.id;
  const place = g.s.find("proj_stores", b.siteStoreId);
  check(
    b.siteStoreId ? place?.project_id === g.projectId : b.kind !== "FUEL",
    422,
    "Choose the tank of this project",
  );
  return g.s.save("inv_stores", {
    project_id: g.projectId,
    code: b.code,
    name: b.name,
    kind: b.kind,
    site_store_id: place?.id ?? null,
    storekeeper_id: b.storekeeperId ?? null,
    state: "ACTIVE",
  });
}
// The level at which an item of a store is ordered again.
export function setLevel(g, { storeId, itemId, minimumMilli, leadDays }) {
  const store = g.s.find("inv_stores", storeId);
  check(store?.project_id === g.projectId, 422, "Check store and item");
  check(
    Number.isSafeInteger(minimumMilli) && minimumMilli >= 0,
    422,
    "Check the quantity",
  );
  const old = g.s.one(
    "SELECT id FROM inv_reorder_levels WHERE company_id=? AND store_id=? AND item_id=? AND state='APPROVED' AND deleted_at IS NULL",
    g.s.c,
    storeId,
    itemId,
  );
  return (
    old?.id ??
    g.s.save("inv_reorder_levels", {
      project_id: g.projectId,
      store_id: storeId,
      item_id: itemId,
      minimum_milli: minimumMilli,
      lead_days: leadDays ?? null,
      state: "APPROVED",
    })
  );
}
// What Stores needs to know of an item: the unit it is kept in, how long it
// lasts and what its cut pieces are called.
export function setItemRule(g, { itemId, unit, shelfLifeDays, scrapItemId }) {
  const old = g.s.find("mdm_item_profiles", itemId);
  check(old && valid(unit), 422, "Check the item");
  const next = {
    stock_unit: unit,
    shelf_life_days: shelfLifeDays ?? null,
    scrap_item_id: scrapItemId ?? null,
  };
  if (Object.entries(next).some(([k, v]) => old[k] !== v))
    g.s.save("mdm_item_profiles", next, old);
}
