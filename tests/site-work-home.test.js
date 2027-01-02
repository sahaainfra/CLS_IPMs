// The Site work dashboard (ERP-091): every tile from its records, the decisions,
// the work list, the rights, the rows of Home and the month close.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedSiteDay } from "../seeds/demo/siteDay.js";
import { seedSiteRequestRows } from "../seeds/demo/siteRequests.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { getWorkHome } from "../src/server/modules/site/workHome.js";
import { siteNeeds } from "../src/server/modules/site/needsYou.js";
import { putSettings } from "../src/server/modules/site/options.js";
import { runClose } from "../src/server/modules/updates/close.js";

const deps = withSite(withEngg({ ...base, clock })),
  now = (time) => advance(Date.parse(time) - clock()),
  key = () => crypto.randomUUID(),
  home = (who, projectId) => getWorkHome(deps, { actor: actor(who), query: { projectId } }),
  tile = (data, k) => data.tiles.find((t) => t.key === k),
  count = (sql, ...args) => db.prepare(sql).get(...args).n,
  people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
function undone(fn) {
  return () => {
    db.exec("SAVEPOINT one_test");
    try {
      fn();
    } finally {
      db.exec("ROLLBACK TO one_test");
      db.exec("RELEASE one_test");
    }
  };
}
test.before(() => {
  now("2026-12-18T06:30:00Z");
  seedSiteDay(db, base.config);
  seedSiteRequestRows(db, base.config);
});

test("the tiles of Lakeview on 18 Dec, each from its records", () => {
  const data = home("ramesh.p", "LVR-A"),
    value = (k) => tile(data, k)?.value;
  assert.deepEqual([value("items"), tile(data, "items").overdue], [5, 1]);
  assert.equal(value("items"), count("SELECT count(*) n FROM site_work_items WHERE project_id='LVR-A' AND state NOT IN ('CLOSED','REJECTED') AND deleted_at IS NULL"));
  assert.equal(value("due"), 2, "the labour and the measurement of the day");
  assert.equal(value("requests"), 1);
  assert.deepEqual([value("short"), tile(data, "short").shortBp, tile(data, "short").day], [1, 2750, "2026-12-17"]);
  assert.equal(value("measure"), 0);
  assert.deepEqual([value("hindrances"), tile(data, "hindrances").days], [1, 9]);
  assert.equal(value("gang"), 16950000);
  assert.equal(value("behind"), 2);
  assert.equal(value("reports"), 0);
  assert.equal(data.chipCounts.All, 5);
  assert.equal(data.chipCounts.Overdue, 1);
  assert.equal(data.work[0].reference, "WI-0099", "the overdue one first");
  const bridge = home("venkat.s", "NH44-B");
  assert.deepEqual([tile(bridge, "measure").value, tile(bridge, "short").shortBp, tile(bridge, "items").blocked], [1, 833, 1]);
  assert.deepEqual(bridge.labour[0].firms, [{ firm: "Krishna Piling", present: 22, committed: 24, shortBp: 833 }]);
});

test("today's entries stop being due once they are sent, and not on a day off", undone(() => {
  db.prepare("UPDATE site_daily_measure_sheets SET day='2026-12-18',state='SUBMITTED' WHERE project_id='NH44-B'").run();
  assert.equal(tile(home("venkat.s", "NH44-B"), "due").value, 1);
  now("2026-12-20T06:30:00Z"); // a Sunday
  try {
    assert.equal(tile(home("venkat.s", "NH44-B"), "due").value, 0);
  } finally {
    now("2026-12-18T06:30:00Z");
  }
}));

test("what needs a decision names slab 14 and the requisition outside the plan", () => {
  const lake = home("ramesh.p", "LVR-A").decisions,
    slab = lake.find((d) => d.kind === "BEHIND" && d.wbs === "LVR-A.04.002");
  assert.match(slab.week.title, /^Slab 14/);
  const rcc = lake.find((d) => d.kind === "BEHIND" && d.wbs === "LVR-A.03.004");
  assert.equal(rcc.week, null, "the shuttering in m² is not the work of the concrete line");
  assert.equal(slab.short.firm, "Bhavani Constructions");
  assert.ok(lake.some((d) => d.kind === "CLOSE" && d.wbs === "LVR-A.04.002"));
  const request = home("venkat.s", "NH44-B").decisions.find((d) => d.kind === "REQUEST");
  assert.deepEqual([request.reference, request.names, request.notInPlan], ["SRQ-0022", ["Venkat S"], true]);
});

test("a person sees the blocks of the own rights, and money only with the right to cost", () => {
  const se = home("kiran.j", "LVR-A");
  assert.equal(tile(se, "gang"), undefined);
  assert.deepEqual(se.gang, []);
  assert.equal(se.seesMoney, false);
  assert.ok(!JSON.stringify(se.comparison).includes("budgetPaise"));
  assert.equal(tile(se, "behind").value, 2);
});

test("the hindrances go with their option", undone(() => {
  putSettings(deps, { actor: actor("ramesh.p"), body: { projectId: "LVR-A", key: "site.opt.hindrance", value: false, reason: "Not used here" } }, key());
  assert.equal(tile(home("ramesh.p", "LVR-A"), "hindrances"), undefined);
}));

test("the routes: every refusal, also without an id", async () => {
  const pm = await as("ramesh.p");
  const data = await pm("site/work-home?projectId=LVR-A");
  assert.equal(data.module, "site");
  assert.deepEqual(data.projects.map((p) => p.code), ["LVR-A"]);
  await pm("site/work-home?projectId=NH44-B", "GET", undefined, 403);
  await pm("site/work-home?projectId=a%26b", "GET", undefined, 403);
  const design = await as("arvind.s");
  await design("site/work-home", "GET", undefined, 403);
  await design("site/work-home?projectId=LVR-A", "GET", undefined, 403);
});

test("the rows of Home and My work, by role", () => {
  const titles = (who, projectId) => siteNeeds(deps, actor(who), projectId).map((n) => n.title + " | " + n.detail);
  assert.ok(titles("kiran.j", "LVR-A").some((t) => t.startsWith("WI-0104") && t.endsWith("Due")));
  assert.ok(titles("kiran.j", "LVR-A").some((t) => t.startsWith("Daily measurement")));
  assert.ok(titles("ramesh.p", "LVR-A").some((t) => t.includes("TMT") && t.includes("Behind the plan")));
  assert.deepEqual(titles("ramesh.p", "NH44-B"), [], "another project");
  assert.deepEqual(titles("arvind.s", "LVR-A"), []);
});

test("an open paper keeps Site work from Final, and the superior is told after the department day", undone(() => {
  db.prepare("UPDATE site_daily_labour SET day='2026-12-13',state='SUBMITTED' WHERE reference=(SELECT min(reference) FROM site_daily_labour WHERE project_id='NH44-B')").run();
  now("2027-01-06T06:30:00Z"); // after the department day of December, before the MIS day
  try {
    runClose(deps, actor("mahesh.r"), "2026-12");
    const items = db.prepare("SELECT code,project_id p,state,checks,superior FROM mis_close_items WHERE module='site' AND period='2026-12' ORDER BY code,project_id").all();
    assert.equal(items.length, 8);
    const labour = items.find((x) => x.code === "site.labour" && x.p === "NH44-B");
    assert.equal(labour.state, "Late");
    assert.match(labour.checks, /Not checked/);
    assert.ok(labour.superior);
    assert.ok(count("SELECT count(*) n FROM mis_escalations WHERE recipient=?", labour.superior) > 0);
    assert.equal(items.find((x) => x.code === "site.labour" && x.p === "LVR-A").checks, '{"lines":[]}');
    assert.equal(home("ramesh.p", "LVR-A").standard.close.count, 4);
  } finally {
    now("2026-12-18T06:30:00Z");
  }
}));
