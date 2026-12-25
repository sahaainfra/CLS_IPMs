import { check, valid } from "../eng/validators.js";
import { openingFlag, storeKinds, storesHome } from "../../../shared/stores.js";
import { chooseProject, invScope } from "./service.js";
export const storesOf = (g) =>
  g.s.all(
    "SELECT * FROM inv_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
    g.s.c,
    g.projectId,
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
        : [project];
  return {
    projects,
    rows: chosen.flatMap((code) => {
      const g = invScope(deps, actor, code, storesHome, openingFlag);
      return storesOf(g).map((r) => ({
        id: r.id,
        project: r.project_id,
        code: r.code,
        name: r.name,
        kind: r.kind,
        kindLabel: storeKinds[r.kind],
        storekeeper: r.storekeeper_id
          ? g.s.person(r.storekeeper_id)?.name
          : null,
        tank: r.kind === "FUEL" ? r.site_store_id : null,
        state: r.state,
        bins: g.s.all(
          "SELECT id,code,name FROM inv_bins WHERE company_id=? AND store_id=? AND deleted_at IS NULL ORDER BY code",
          g.s.c,
          r.id,
        ),
      }));
    }),
  };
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
