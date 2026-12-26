import { say } from "../src/shared/words/say.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  counts,
  filterRows,
  groups,
  address,
  readAddress,
  allowed,
} from "../src/client/platform/workdesk/workFilters.js";
test("project groups, chips, access and route round trip", () => {
  const rows = [
    { project: "A", status: "Late" },
    { project: "B", status: "Done" },
  ];
  assert.deepEqual(counts(rows), { All: 2, Late: 1, Waiting: 0, Done: 1 });
  assert.equal(groups(rows).length, 2);
  assert.deepEqual(filterRows(rows, "Late"), [rows[0]]);
  assert.equal(allowed({ permission: "admin" }, []), false);
  assert.deepEqual(readAddress(address("/work", "B", "Done", "A&1")), {
    path: "/work",
    project: "B",
    chip: "Done",
    id: "A&1",
  });
});
import {
  visibleTiles,
  normalizeItem,
} from "../src/client/platform/workdesk/workFilters.js";
test("configured tiles and normalized status respect access and language", () => {
  const config = {
    tiles: [{ id: "public" }, { id: "secret", permission: "admin" }],
  };
  assert.deepEqual(visibleTiles(config, []), [config.tiles[0]]);
  assert.equal(visibleTiles(config, ["admin"]).length, 2);
  const item = normalizeItem(
    { tone: "late", statusKey: "Late", due: "Today" },
    () => say("te", "Late"),
  );
  assert.equal(item.label, say("te", "Late"));
  assert.equal(counts([item]).Late, 1);
});
