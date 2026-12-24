import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login as signIn } from "./helpers/catchup.js";
import { kinds } from "../src/server/modules/fin/kinds.js";
import { listMappings } from "../src/server/modules/fin/service.js";
import { categoryList } from "../src/server/modules/mdm/categories.js";
import { store } from "../src/server/modules/updates/store.js";
const sessions = new Map();
const login = (who) => {
  if (!sessions.has(who)) sessions.set(who, signIn(who));
  return sessions.get(who);
};
// Tries a change of the masters and takes it back.
function tried(run) {
  db.exec("SAVEPOINT mapping_test");
  try {
    run(store(deps, actor("lakshmi.v")));
  } finally {
    db.exec("ROLLBACK TO mapping_test; RELEASE mapping_test");
  }
}
const kind = kinds.CATEGORY_MAPPING;
const set = (s, key, values) =>
  kind.write(s, key, { ...kind.read(s, key), ...values });
const of = (data, category) => data.rows.find((r) => r.category === category);
test("the demo mapping: accounts, cost code, items and no category left out", async () => {
  const data = await (await login("naveen.k"))("fin/category-mappings");
  const line = (key) => {
    const r = of(data, key);
    return [r.inventoryAccount, r.expenseAccount, r.costCode];
  };
  assert.deepEqual(line("CEMENT"), ["130001", "510001", "MAT-CEM"]);
  assert.equal(of(data, "STEEL").costCode, "MAT-STL");
  assert.equal(of(data, "PLANT_CONCRETE").costCode, "MAT-RMC");
  assert.deepEqual(line("SPARES"), ["130001", "560006", "PLT-OWN"]);
  for (const key of ["SERVICES", "WORKS"])
    assert.deepEqual(line(key), ["", "560001", "SUB-CIV"]);
  assert.deepEqual(data.unmapped, []);
  assert.equal(
    of(data, "CEMENT").items,
    db
      .prepare(
        "SELECT count(*) n FROM mdm_items WHERE code LIKE 'CEM-%' AND deleted_at IS NULL",
      )
      .get().n,
  );
  assert.ok(data.rows.every((r) => r.warning === null));
  await (
    await login("kiran.j")
  )("fin/category-mappings", "GET", undefined, 403);
});
test("an unmapped category is listed", () => {
  const lakshmi = actor("lakshmi.v");
  tried((s) => {
    set(s, "SPARES", { itemCategories: [] });
    const { unmapped } = listMappings(deps, lakshmi);
    assert.deepEqual(unmapped, [{ code: "BRG", name: "Bearings", items: 0 }]);
  });
});
test("a cost code on another account gives a warning with both accounts", () => {
  tried((s) => {
    set(s, "CEMENT", { costCode: "SUB-CIV" });
    assert.deepEqual(
      of(listMappings(deps, actor("lakshmi.v")), "CEMENT").warning,
      {
        text: "Cost code points to another account",
        costCodeAccount: "560001",
        expenseAccount: "510001",
      },
    );
  });
});
test("a category stands in one mapping only and must exist", () => {
  tried((s) => {
    assert.throws(() => set(s, "STEEL", { itemCategories: ["CEM"] }), {
      status: 422,
      message: "CEM is already mapped by Cement",
    });
    for (const itemCategories of [["NOPE"], ["BRG", "BRG"], "BRG", [4]])
      assert.throws(() => set(s, "SPARES", { itemCategories }), {
        status: 422,
      });
  });
});
test("the lines each mapping moves add up to the mapping revision", () => {
  const { rows } = listMappings(deps, actor("lakshmi.v"));
  const moved = rows
    .flatMap((r) => r.moves)
    .filter((m) => m.project === "NH44-B")
    .reduce((n, m) => n + m.lines, 0);
  const changed = db
    .prepare(
      `SELECT count(*) n FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id
 WHERE d.project_id='NH44-B' AND d.reason_type='COST_CODE_MAPPING' AND l.category IN ('MATERIAL','PLANT_CONCRETE') AND l.cost_code<>'MAT-OTH'`,
    )
    .get().n;
  assert.ok(moved > 0);
  assert.equal(moved, changed);
});
test("the Item Master category shows the accounts Finance gave", () => {
  const { rows } = categoryList(deps, actor("padma.l"), {});
  const gl = (code) => rows.find((r) => r.code === code).gl;
  assert.equal(gl("CEM"), "130001 / 510001 / MAT-CEM");
  assert.equal(gl("BRG"), "130001 / 560006 / PLT-OWN");
});
test("a category is mapped through a change request", async () => {
  const post = (values, status) =>
    login("naveen.k").then((send) =>
      send(
        "fin/changes",
        "POST",
        {
          reason: "Bearings are kept with consumables",
          items: [{ kind: "CATEGORY_MAPPING", key: "SPARES", values }],
        },
        status,
      ),
    );
  await post({ itemCategories: ["CEM"] }, 422);
  const c = await post({ itemCategories: [] }, 202);
  assert.deepEqual(c.items[0].changes, [
    { field: "itemCategories", old: ["BRG"], new: [] },
  ]);
});
