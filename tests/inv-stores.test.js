import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import {
  all,
  bridge,
  decide,
  inside,
  itemRow,
  key,
  lake,
  moment,
  refuses,
  row,
  storeId,
} from "./helpers/receipts.js";
import { seedDemo } from "../seeds/demo/index.js";
import { importStock } from "../src/server/modules/inv/openingStock.js";
import { createIssue } from "../src/server/modules/inv/issues.js";
import {
  changeBin,
  changeStore,
  createBin,
  createStore,
  listStores,
} from "../src/server/modules/inv/stores.js";
const now = moment("2026-12-18T06:00Z"),
  naresh = actor.bind(null, "naresh.p"),
  sand = "M-sand",
  fresh = "NEW-C";
// A third project with people and one item, and no store yet.
function newProject() {
  const copy = (table, where, change) => {
    const old = { ...row(`SELECT * FROM ${table} WHERE ${where}`), ...change };
    db.prepare(
      `INSERT INTO ${table}(${Object.keys(old).join()}) VALUES(${Object.keys(old)
        .map(() => "?")
        .join()})`,
    ).run(...Object.values(old));
    return old;
  };
  copy("proj_projects", "code='LVR-A'", {
    id: "test-" + fresh,
    code: fresh,
    number: "C-NEW",
    name: "New project",
  });
  for (const [login, role] of [
    ["naresh.p", "SK"],
    ["ramesh.p", "PM"],
  ])
    copy(
      "iam_assignments",
      `role_code='${role}' AND user_id=(SELECT id FROM iam_users WHERE login='${login}')`,
      { id: key(), project_id: fresh },
    );
  const item = itemRow(sand),
    id = "test-item-" + fresh;
  copy("mdm_items", `id='${item.id}'`, {
    id,
    project_id: fresh,
    code: "NEW-0001",
  });
  copy("mdm_item_profiles", `id='${item.id}'`, { id });
  return id;
}
const make = (more = {}, who = "naresh.p") =>
  createStore(now, actor(who), {
    projectId: lake,
    code: "LVR-S2",
    name: "Tower B store",
    kind: "SITE",
    ...more,
  });
const change = (r, body, who = "naresh.p") =>
  changeStore(now, actor(who), r.id, { version: r.version, ...body });
const opening = (projectId, place, item, rows = {}) =>
  importStock(
    now,
    naresh(),
    {
      projectId,
      storeId: place.id,
      asOf: "2026-12-18",
      dryRun: false,
      rows: [{ item, quantity: "20.000", unit: "m³", rate: "1,400", ...rows }],
    },
    key(),
  ).document;
const post = (id) => {
  decide(now, "ramesh.p", "INV_OPENING", id);
  decide(now, "lakshmi.v", "INV_OPENING", id);
};
test("a project without stores gets its first store, bin and stock from the page", () =>
  inside(() => {
    const item = newProject(),
      before = listStores(now, naresh(), { projectId: fresh });
    assert.deepEqual(before.rows, []);
    assert.equal(before.editable[0].project, fresh);
    assert.deepEqual(
      before.editable[0].keepers.map((p) => p.name),
      ["Naresh P"],
    );
    const made = make({
      projectId: fresh,
      code: "new-ms",
      name: "Main store",
      kind: "MAIN",
      storekeeperId: naresh().userId,
    });
    assert.deepEqual(
      [made.code, made.kindLabel, made.storekeeper, made.state, made.used],
      ["NEW-MS", "Main store", "Naresh P", "ACTIVE", false],
    );
    const { bins } = createBin(now, naresh(), made.id, {
      code: "r1",
      name: "Rack 1",
    });
    assert.deepEqual(
      bins.map((b) => [b.code, b.name]),
      [["R1", "Rack 1"]],
    );
    post(opening(fresh, made, "NEW-0001", { bin: "R1" }).id);
    assert.equal(
      row(
        "SELECT quantity_milli q FROM inv_stock WHERE store_id=? AND item_id=?",
        made.id,
        item,
      ).q,
      20000,
    );
    assert.equal(
      listStores(now, naresh(), { projectId: fresh }).rows[0].used,
      true,
    );
    // Every write is in the audit.
    assert.ok(
      all("SELECT * FROM core_audit WHERE record_id=?", made.id).length,
    );
  }));
test("material goes out of a store that was made on the page", () =>
  inside(() => {
    const made = make({ kind: "YARD" });
    post(opening(lake, made, itemRow(sand).code).id);
    createIssue(
      now,
      naresh(),
      {
        kind: "PLANT",
        storeId: made.id,
        plantId: "CLS:LVR-A:rmc:plants",
        lines: [
          {
            itemId: itemRow(sand).id,
            wbsCode: "LVR-A.01",
            quantityMilli: 5000,
          },
        ],
      },
      key(),
    );
    assert.equal(
      row("SELECT quantity_milli q FROM inv_stock WHERE store_id=?", made.id).q,
      15000,
    );
    // The code, the kind and the tank are fixed now. The name is not.
    const used = listStores(now, naresh(), { projectId: lake }).rows.find(
      (r) => r.id === made.id,
    );
    for (const body of [{ code: "LVR-S3" }, { kind: "MAIN" }])
      refuses(() => change(used, body), 409, /in use/);
    assert.equal(change(used, { name: "Yard B" }).name, "Yard B");
    refuses(() => change(used, { name: "Old" }), 409, /Record changed/);
  }));
test("only the Storekeeper of the project sets up a store", () => {
  for (const who of ["kiran.j", "yadagiri.m", "ramesh.p", "mahesh.r"])
    refuses(() => make({}, who), 403, /denied/);
  const old = listStores(now, naresh(), { projectId: lake }).rows[0];
  refuses(() => change(old, { name: "X" }, "yadagiri.m"), 403, /denied/);
  refuses(
    () => createBin(now, actor("yadagiri.m"), old.id, { code: "A", name: "A" }),
    403,
    /denied/,
  );
  const seen = listStores(now, actor("ramesh.p"), { projectId: lake });
  assert.deepEqual(
    [seen.editable, seen.setUpBy],
    [[], ["Naresh P", "Raju K"]],
  );
});
test("a store that cannot be right is refused", () =>
  inside(() => {
    refuses(() => make({ code: "lvr-ms" }), 409, /LVR-MS is the code of/);
    // A code of the other project is taken too.
    refuses(() => make({ code: "NH44-MS" }), 409, /NH44-MS is the code of/);
    refuses(() => make({ kind: "FUEL" }), 422, /tank of this project/);
    refuses(
      () =>
        make({
          kind: "FUEL",
          tankId: row(
            "SELECT id FROM proj_stores WHERE project_id=?",
            bridge,
          ).id,
        }),
      422,
      /tank of this project/,
    );
    refuses(() => make({ kind: "SHED" }), 422, /kind/);
    refuses(() => make({ code: "A B" }), 422, /code/);
    refuses(() => make({ name: " " }), 422, /name/);
    refuses(
      () => make({ storekeeperId: actor("kiran.j").userId }),
      422,
      /Storekeeper of this project/,
    );
    const tank = row(
        "SELECT p.id FROM proj_stores p WHERE p.project_id=? AND p.id NOT IN (SELECT site_store_id FROM inv_stores WHERE site_store_id IS NOT NULL)",
        lake,
      ).id,
      fuel = make({ kind: "FUEL", tankId: tank });
    assert.equal(fuel.tank, tank);
    refuses(
      () => make({ code: "LVR-F2", kind: "FUEL", tankId: tank }),
      409,
      /This tank belongs to/,
    );
    assert.equal(change(fuel, { kind: "YARD", tankId: null }).tank, null);
  }));
test("a store closes when nothing is left in it, and opens again", () =>
  inside(() => {
    const at = (id) =>
      listStores(now, naresh(), { projectId: lake }).rows.find(
        (r) => r.id === id,
      );
    refuses(
      () => change(at(storeId("LVR-MS")), { state: "CLOSED" }),
      409,
      /The store has stock/,
    );
    const made = make(),
      paper = opening(lake, made, itemRow(sand).code);
    refuses(
      () => change(at(made.id), { state: "CLOSED" }),
      409,
      /waits for approval/,
    );
    decide(now, "ramesh.p", "INV_OPENING", paper.id, "reject");
    const closed = change(at(made.id), { state: "CLOSED" });
    assert.equal(closed.state, "CLOSED");
    assert.throws(
      () => opening(lake, made, itemRow(sand).code),
      /store|active|closed/i,
    );
    assert.equal(change(closed, { state: "ACTIVE" }).state, "ACTIVE");
  }));
test("a bin is renamed, and removed when no paper names it", () =>
  inside(() => {
    const made = make(),
      add = (code, name = code) =>
        createBin(now, naresh(), made.id, { code, name }).bins.find(
          (b) => b.code === code,
        ),
      bin = add("A1"),
      put = (b, body) =>
        changeBin(now, naresh(), b.id, { version: b.version, ...body }).bins;
    refuses(() => add("A1"), 409, /A1 is the code of/);
    assert.equal(put(bin, { name: "Shelf 1" })[0].name, "Shelf 1");
    refuses(() => put(bin, { name: "Shelf 2" }), 409, /Record changed/);
    assert.deepEqual(put({ ...bin, version: 2 }, { remove: true }), []);
    assert.equal(add("A1", "Shelf 3").name, "Shelf 3");
    const paper = opening(lake, made, itemRow(sand).code, { bin: "A1" });
    assert.ok(paper.id);
    refuses(
      () =>
        changeBin(now, naresh(), bin.id, {
          version: row("SELECT version v FROM inv_bins WHERE id=?", bin.id).v,
          remove: true,
        }),
      409,
      /names this bin/,
    );
    const damaged = add("DAMAGED");
    refuses(() => put(damaged, { remove: true }), 409, /need this bin/);
  }));
test("the page sends each request once", async () => {
  const keeper = await login("naresh.p"),
    engineer = await login("kiran.j"),
    body = {
      projectId: lake,
      code: "LVR-S9",
      name: "Tower C store",
      kind: "SITE",
    };
  await engineer("inv/stores", "POST", body, 403);
  const one = await keeper("inv/stores", "POST", body, 201, "store-once"),
    two = await keeper("inv/stores", "POST", body, 201, "store-once");
  assert.equal(one.id, two.id);
  await keeper("inv/stores", "POST", body, 409);
  const { bins } = await keeper(
    "inv/stores/" + one.id + "/bins",
    "POST",
    { code: "B1", name: "Bin 1" },
    201,
  );
  await keeper("inv/bins/" + bins[0].id, "PATCH", {
    version: bins[0].version,
    remove: true,
  });
  await keeper("inv/stores/" + one.id, "PATCH", {
    version: one.version,
    state: "CLOSED",
  });
  assert.equal(
    (await engineer("inv/stores?projectId=LVR-A")).editable.length,
    0,
  );
});
test("the demo seed adds no store the second time", () => {
  const count = () => row("SELECT count(*) n FROM inv_stores").n,
    before = count();
  seedDemo(db, { mode: "test", password: "Not-Used-1!", demo: true });
  assert.equal(count(), before);
});
