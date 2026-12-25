import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import { storyRows } from "./helpers/storesStory.js";
import { invHome, invNeeds } from "../src/server/modules/inv/home.js";
import { withInv } from "../src/server/modules/inv/index.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { uiHome } from "../src/server/modules/ui/home.js";
const clock = () => Date.parse("2026-12-18T06:00Z");
const deps = withBudget(
  withProc(withInv({ db, clock, config: { mode: "test", demo: true } })),
);
const lake = "LVR-A",
  bridge = "NH44-B";
const home = (who, projectId = "all", storeId = "") =>
  invHome(deps, actor(who), { projectId, storeId });
const values = (h) => Object.fromEntries(h.tiles.map((t) => [t.key, t.value]));
const chips = (h) => Object.fromEntries(h.chips.map((c) => [c.key, c.count]));
const placeOf = (code) =>
  db.prepare("SELECT id FROM inv_stores WHERE code=?").get(code).id;
test("before any receipt the home counts the stock and what is due", () => {
  const h = home("ramesh.p");
  assert.deepEqual(values(h), {
    // The two loads of PO-0398 are received, the third waits for its photo.
    deliveries: 0,
    receipts: 1,
    awaited: 0,
    // The rest of SRQ-0014.
    allocate: 1,
    // Cement and M-sand after the slips of the batching plant.
    low: 2,
    out: 2,
    // ADJ-0001 of the count.
    waiting: 1,
    // STO-0001 from the other site.
    transit: 1,
    stockValue: 1905489_00,
    slow: 1,
  });
  assert.deepEqual(
    h.runningOut.map((r) => [r.item, r.stock, r.days]),
    [
      ["Cement OPC 53 grade", "94.000 t", 5],
      ["M-sand", "34.000 m³", 3],
    ],
  );
  const late = home("venkat.s").deliveries;
  assert.deepEqual(
    late.map((d) => [d.reference, d.quantity, d.lateDays]),
    [["OPN-0002", "12.000 MT", 8]],
  );
});
test("each tile counts its own papers", () => {
  storyRows(deps);
  const lakeview = home("ramesh.p", lake),
    nh44 = home("venkat.s", bridge),
    both = home("mahesh.r");
  const { deliveries, stockValue, ...rest } = values(lakeview);
  assert.equal(deliveries, 0);
  assert.deepEqual(rest, {
    receipts: 1,
    awaited: 1,
    allocate: 2,
    low: 2,
    out: 2,
    waiting: 2,
    transit: 1,
    slow: 1,
  });
  assert.deepEqual(
    [values(nh44).transit, values(nh44).out, values(nh44).slow],
    [1, 0, 1],
  );
  // One transfer between the two projects is one paper.
  assert.equal(values(both).transit, 1);
  assert.equal(values(both).stockValue, stockValue + values(nh44).stockValue);
  const tile = (h, key) => h.tiles.find((t) => t.key === key);
  assert.deepEqual(
    [tile(nh44, "slow").paise, tile(nh44, "slow").afterPaise],
    [4920000, 3936000],
  );
  assert.equal(tile(lakeview, "awaited").oldest, 3);
  assert.equal(tile(lakeview, "awaited").tone, "error");
  assert.deepEqual(chips(lakeview), {
    all: 7,
    // STO-0001 left on the day before.
    today: 5,
    "waiting with me": 1,
    "waiting for photo": 1,
    "in transit": 1,
  });
  // The chart ends with the stock of today.
  assert.equal(
    lakeview.chart.rows.reduce((n, r) => n + r.value.at(-1), 0),
    stockValue,
  );
  assert.ok(lakeview.chart.rows.some((r) => r.issued.at(-1) > 0));
});
test("the days of stock come from the last 14 days and name the next load", () => {
  const { runningOut } = home("ramesh.p", lake),
    [cement, sand] = ["Cement OPC 53 grade", "M-sand"].map((item) =>
      runningOut.find((r) => r.item === item),
    );
  // 94.000 t at 18.706 t a day, and 40.000 t on the road.
  assert.deepEqual(
    [cement.stock, cement.days, cement.withTransit],
    ["94.000 t", 5, 7],
  );
  assert.deepEqual(
    cement.next.map((n) => [n.reference, n.quantity, n.on]),
    [
      ["STO-0001", "40.000 t", null],
      ["PO-0412", "3,200.000 bag", "2027-01-04"],
    ],
  );
  assert.deepEqual([sand.stock, sand.days, sand.next], ["34.000 m³", 3, []]);
});
test("one store shows only its own stock and papers", () => {
  const yard = home("ramesh.p", lake, placeOf("LVR-YD"));
  assert.equal(values(yard).slow, 0);
  assert.equal(values(yard).low, 1);
  assert.deepEqual(
    yard.runningOut.map((r) => r.item),
    ["M-sand"],
  );
  assert.equal(yard.chart.rows.length, 1);
  assert.equal(values(yard).receipts, 1);
  assert.equal(values(home("ramesh.p", lake, placeOf("LVR-MS"))).receipts, 0);
  assert.equal(values(home("ramesh.p", lake, placeOf("LVR-MS"))).deliveries, 0);
  assert.throws(
    () => home("ramesh.p", lake, placeOf("NH44-MS")),
    (e) => e.status === 403,
  );
});
test("each person sees the figures of their rights and their needs", () => {
  assert.throws(
    () => home("naresh.p", bridge),
    (e) => e.status === 403,
  );
  // A site engineer sees no value and no ageing.
  const engineer = home("kiran.j", lake);
  assert.deepEqual(
    ["awaited", "stockValue", "slow"].filter((k) => k in values(engineer)),
    [],
  );
  assert.equal(engineer.chart, null);
  const titles = (who, project) =>
    invNeeds(deps, actor(who), project).map((n) => n.title);
  assert.deepEqual(titles("naresh.p", lake), [
    "GRN-0003",
    "STO-0001 · To receive",
  ]);
  assert.deepEqual(titles("sunil.t", lake), [
    "Material came without a PO. Get the PO ready and link it here.",
    "Cement OPC 53 grade · Runs out soon",
    "M-sand · Runs out soon",
  ]);
  assert.deepEqual(titles("ramesh.p", lake), []);
  const work = uiHome(deps)(actor("naresh.p"), lake).work;
  assert.ok(work.some((r) => r.id.startsWith("inv-")));
});
test("the route answers with the right and refuses without it", async () => {
  const naresh = await login("naresh.p"),
    data = await naresh("inv/home?projectId=LVR-A");
  assert.equal(data.module, "inv");
  assert.ok(data.standard);
  assert.deepEqual(
    data.stores.map((r) => r.code),
    ["LVR-MS", "LVR-YD"],
  );
  await naresh("inv/home?projectId=NH44-B", "GET", undefined, 403);
  await (
    await login("kavitha.n")
  )("inv/home", "GET", undefined, 403);
  const { modules } = await naresh("ui/launchpad");
  assert.ok(modules.some((m) => m.path === "/inv"));
});
