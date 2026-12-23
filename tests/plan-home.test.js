import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
test("Planning metrics, project isolation, approval queue and progress replay", async () => {
  const read = await login("lakshmi.v"),
    maker = await login("anitha.r"),
    site = await login("kiran.j");
  for (const [projectId, values, word] of [
    ["LVR-A", ["2027-09-21", 1, 55, 0], "On time"],
    ["NH44-B", ["2028-02-02", 4, 32, 1], "Late"],
    ["all", [1, 5, 87, 1], "Late"],
  ]) {
    const d = await read("plan/home?projectId=" + projectId);
    assert.deepEqual(
      d.tiles.map((t) => t.value),
      values,
    );
    assert.equal(d.tiles[0].word, word);
    if (projectId === "all") {
      assert.deepEqual(
        d.chart.map((c) => c.counts),
        [
          [168, 34, 84],
          [121, 22, 71],
        ],
      );
      assert.deepEqual(
        d.chart.map((c) => c.series.at(-1).actual),
        [59.4, 39.7],
      );
      assert.equal(d.blocked, 2);
      assert.ok(d.work.some((w) => w.protocol?.canAct.includes("approve")));
    }
  }
  assert.ok(
    (await read("ui/home/needs-you")).items.some((x) => x.docNo === "BL/00004"),
  );
  assert.ok(
    (await read("ui/launchpad")).modules.some(
      (x) => x.path === "/plan/home" && x.open,
    ),
  );
  assert.equal((await site("plan/home")).groups[0].budget, null);
  await site("plan/home?projectId=NH44-B", "GET", undefined, 403);
  await (
    await login("swathi.g")
  )("plan/home", "GET", undefined, 403);
  const body = { projectId: "LVR-A", day: "2026-12-19", actualBp: 6000 };
  await site("plan/progress", "POST", body, 403);
  const send = () =>
    maker("plan/progress", "POST", body, 200, "daily-progress");
  assert.deepEqual(await send(), await send());
});
import {
  value,
  rowToItem,
} from "../src/client/modules/plan/home/homeConfig.js";
test("Planning date formatting and workflow position", () => {
  assert.equal(value({ key: "finish", value: "2028-02-02" }, true), "2 Feb 28");
  assert.equal(rowToItem({ due: "2026-12-19", stepBar: { at: 2 } }).step, 2);
});
