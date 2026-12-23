import test from "node:test";
import assert from "node:assert/strict";
import { db, login, deps } from "./helpers/catchup.js";
import { seedPlanRows } from "../seeds/demo/two-projects.js";
test("Planning is replay safe with real decisions, links, revisions and evidence", async () => {
  assert.throws(() => seedPlanRows(db, { demo: false, mode: "test" }));
  assert.equal(seedPlanRows(db, deps.config), 0);
  const get = await login("mahesh.r");
  const load = async (path) => (await get("plan/" + path)).rows;
  for (const [p, count, critical, links, late] of [
    ["LVR-A", 286, 38, 341, 2],
    ["NH44-B", 214, 31, 262, 3],
  ]) {
    const a = await load("activities?projectId=" + p);
    const tasks = new Map(a.map((t) => [t.code, t]));
    for (const edge of await load("dependencies?projectId=" + p)) {
      assert.ok(
        tasks.get(edge.predecessor).finish < tasks.get(edge.successor).starts,
        edge.predecessor + " before " + edge.successor,
      );
    }
    assert.deepEqual(
      [
        a.length,
        a.filter((x) => x.critical).length,
        a.filter((x) => x.late).length,
        (await load("dependencies?projectId=" + p)).length,
      ],
      [count, critical, late, links],
    );
    assert.ok((await get("proj/projects/" + p + "/milestones")).rows.length);
  }
  const base = (await load("baselines")).sort((a, b) =>
    a.reference.localeCompare(b.reference),
  );
  assert.deepEqual(
    base.map((d) => d.baseline_no),
    [0, 0, 1, 1],
  );
  assert.equal(base[2].protocol.steps[2].state, "SKIPPED");
  const d = base[3];
  assert.equal(d.protocol.cycle, 2);
  assert.deepEqual(d.protocol.waitingWith.names, ["Lakshmi V"]);
  assert.equal(d.payload.savedPaise, 1419000000);
  assert.equal(d.payload.overheadPaise, 250819672);
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM core_record_files WHERE entity_id=?")
      .get(d.id).n,
    13,
  );
  assert.deepEqual(
    (await load("weekly-plans"))
      .filter((x) => x.payload.closed)
      .map((d) => d.ppc),
    [82, 71],
  );
  assert.equal((await load("delays"))[0].state, "APPROVED");
  for (const r of [
    "constraints",
    "lookahead/board",
    "progress",
    "calendars",
    "schedules",
  ])
    assert.ok((await load(r)).length);
});
