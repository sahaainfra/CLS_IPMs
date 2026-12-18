import test from "node:test";
import assert from "node:assert/strict";
import { homeConfig as config } from "../src/client/modules/core/home/homeConfig.js";
import {
  allowed,
  counts,
} from "../src/client/platform/workdesk/workFilters.js";
test("core dashboard projects, links and scope", () => {
  assert.deepEqual(counts(config.rows), {
    All: 6,
    Late: 1,
    Waiting: 1,
    Done: 2,
  });
  assert.equal(config.rows.filter((r) => r.project === "LVR-A").length, 3);
  assert.ok(config.rows.every((r) => r.to && config.steps[r.step]));
  assert.equal(config.tiles.length, 4);
  for (const entry of [...config.tiles, config.mainAction]) {
    assert.ok(!allowed(entry, []));
    assert.ok(allowed(entry, [entry.permission]));
  }
});
