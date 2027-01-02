// The plan beside the budget (ERP-091): done to date, planned to date, the words,
// the same totals for every way of looking, and who sees the money.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedSiteDay } from "../seeds/demo/siteDay.js";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { seedMeasuredDays } from "../seeds/demo/siteMeasure.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { budgetComparison } from "../src/server/modules/ctr/budgetComparison.js";
import {
  compare,
  plannedOf,
  workScopes,
} from "../src/server/modules/site/workComparison.js";
import { planWord } from "../src/shared/siteHome.js";

const deps = withSite(withEngg({ ...base, clock })),
  now = (time) => advance(Date.parse(time) - clock()),
  people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
const steel = "LVR-A.04.002",
  concrete = "LVR-A.03.004",
  piles = "NH44-B.03.002",
  of = (data, wbs) => data.lines.find((l) => l.wbs === wbs);
test.before(() => {
  now("2026-12-18T06:30:00Z");
  seedSiteDay(db, base.config);
});

test("the plan words change at five percentage points", () => {
  assert.equal(planWord(5000, 5500, 5), "ON_PLAN");
  assert.equal(planWord(4999, 5500, 5), "BEHIND");
  assert.equal(planWord(6000, 5500, 5), "ON_PLAN");
  assert.equal(planWord(6001, 5500, 5), "AHEAD");
  assert.equal(planWord(5000, 5201, 2), "BEHIND");
  assert.equal(planWord(null, 5500, 5), null);
  assert.equal(planWord(5000, null, 5), null);
});

test("planned to date: the quantities that are due, or else the days of the baseline", () => {
  const act = (starts, finish, quantity_milli, unit = "MT") => ({
    wbs_code: "A.1",
    starts,
    finish,
    quantity_milli,
    unit,
  });
  const full = [act("2026-01-01", "2026-01-10", 600), act("2026-02-01", "2026-02-10", 400)];
  assert.deepEqual(plannedOf(full, "A.1", "MT", 1000, "2026-01-31"), { milli: 600, bp: 6000, basis: "QUANTITY" });
  // Quantities that do not carry the whole line: the share of the days gone.
  assert.deepEqual(plannedOf(full, "A.1", "MT", 2000, "2026-02-05"), { milli: 1500, bp: 7500, basis: "TIME" });
  assert.equal(plannedOf(full, "B", "MT", 2000, "2026-02-05"), null);
  assert.equal(plannedOf(null, "A.1", "MT", 2000, "2026-02-05"), null);
});

test("done to date: certified before the ERP once, and only what is approved and cleared", () => {
  const scopes = () => workScopes(deps, actor("ramesh.p"), "LVR-A"),
    before = db.prepare("SELECT certified_milli n FROM ctr_work_order_items WHERE wbs_code=? AND certified_milli>0").get(steel).n;
  assert.equal(before, 1604500);
  // Slab 14 waits for its inspection: the three rows are not counted.
  assert.equal(of(compare(scopes()), steel).doneMilli, 1604500);
  db.exec("SAVEPOINT cleared");
  try {
    db.prepare("UPDATE site_daily_measures SET state='SUBMITTED' WHERE wbs_code=?").run(steel);
    assert.equal(of(compare(scopes()), steel).doneMilli, 1604500, "a row that is only sent does not count");
  } finally {
    db.exec("ROLLBACK TO cleared");
    db.exec("RELEASE cleared");
  }
});

test("the budget of a subcontract line is the figure of Step 17, never a second count", () => {
  for (const [who, projectId] of [["ramesh.p", "LVR-A"], ["venkat.s", "NH44-B"]]) {
    const ctr = budgetComparison(deps, actor(who), { projectId }),
      mine = compare(workScopes(deps, actor(who), projectId));
    assert.ok(mine.lines.length);
    for (const line of mine.lines) {
      const theirs = ctr.rows.find((r) => r.id === line.id.split("|")[0]);
      assert.deepEqual(
        [line.budgetPaise, line.committedPaise, line.pendingPaise, line.actualPaise, line.balancePaise, line.usedBp, line.budgetWord],
        [theirs.budgetPaise, theirs.orderPaise, theirs.pendingPaise, theirs.billedPaise, theirs.leftPaise, theirs.usedBp, theirs.word],
      );
    }
  }
});

test("the demo of 18 Dec: the lines with work this month", async () => {
  const pm = await as("ramesh.p"),
    data = await pm("site/work-comparison?projectId=LVR-A");
  assert.deepEqual(data.lines.map((l) => l.wbs), [concrete, steel]);
  const tmt = of(data, steel);
  assert.deepEqual(
    [tmt.budgetMilli, tmt.unit, tmt.budgetPaise, tmt.committedPaise, tmt.actualPaise, tmt.balancePaise, tmt.usedBp, tmt.budgetWord, tmt.planWord],
    [2140000, "MT", 1391000000, 1326800000, 994790000, 64200000, 9538, "CLOSE", "BEHIND"],
  );
  assert.equal(tmt.behindMilli, tmt.plannedMilli - tmt.doneMilli);
  const rcc = of(data, concrete);
  assert.deepEqual([rcc.budgetPaise, rcc.committedPaise, rcc.actualPaise, rcc.balancePaise, rcc.usedBp, rcc.budgetWord], [838800000, 782880000, 587160000, 55920000, 9333, "WITHIN"]);
  // A lump sum line has no quantity of its own: the largest item of its order.
  const bridge = await (await as("venkat.s"))("site/work-comparison?projectId=NH44-B"),
    bored = of(bridge, piles);
  assert.deepEqual([bored.unit, bored.budgetMilli, bored.quantityFrom, bored.budgetPaise], ["m", 2380000, "ORDER", 1620000000]);
});

test("the totals are the same for every way of looking", async () => {
  const pm = await as("ramesh.p"),
    ways = [];
  for (const by of ["line", "activity", "location"])
    ways.push(await pm("site/work-comparison?projectId=LVR-A&by=" + by));
  for (const data of ways) assert.deepEqual(data.totals, ways[0].totals);
  for (const data of ways.slice(1))
    for (const line of data.lines) {
      const done = data.rows.filter((r) => r.wbs === line.wbs).reduce((n, r) => n + r.doneMilli, 0);
      assert.equal(done, line.doneMilli, line.wbs);
      for (const row of data.rows) assert.equal(row.budgetPaise, undefined);
    }
});

test("money only with the right to cost, project scope, refusals and checks", async () => {
  const se = await as("kiran.j"),
    data = await se("site/work-comparison?projectId=LVR-A");
  assert.equal(data.seesMoney, false);
  for (const line of data.lines) {
    for (const key of ["budgetPaise", "committedPaise", "actualPaise", "balancePaise", "usedBp"])
      assert.equal(line[key], undefined);
    assert.ok(line.budgetWord);
  }
  assert.equal(data.totals.budgetPaise, undefined);
  const pm = await as("ramesh.p");
  await pm("site/work-comparison?projectId=NH44-B", "GET", undefined, 403);
  await pm("site/work-comparison?projectId=LVR-A&by=party", "GET", undefined, 422);
  await pm("site/work-comparison?projectId=LVR-A&to=2027-01-01", "GET", undefined, 422);
  await pm("site/work-comparison?projectId=LVR-A&from=2026-12-18&to=2026-12-01", "GET", undefined, 422);
  await pm("site/work-comparison?projectId=LVR-A&wbs=a&wbs=b", "GET", undefined, 422);
  assert.deepEqual((await pm("site/work-comparison?projectId=LVR-A&wbs=" + steel)).lines.map((l) => l.wbs), [steel]);
  const stores = await as("arvind.s");
  await stores("site/work-comparison", "GET", undefined, 403);
  await stores("site/work-comparison?projectId=LVR-A", "GET", undefined, 403);
});

// Last: it writes the joint measurements of the dashboard of Subcontracts.
test("the joint measurement counts on days without daily rows, and never twice", () => {
  seedDashboard({ db, config: base.config });
  seedMeasuredDays(db, base.config);
  const data = compare(workScopes(deps, actor("ramesh.p"), "LVR-A"));
  // JMS-0001 of the days before the daily measurement; the rows of slab 14 wait.
  assert.equal(of(data, steel).doneMilli, 1604500 + 25400);
  assert.equal(of(data, concrete).doneMilli, 13980000 + 398500);
});
