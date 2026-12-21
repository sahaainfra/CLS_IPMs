import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
import {
  value,
  rowToItem,
  homeConfig,
} from "../src/client/modules/mdm/home/homeConfig.js";
test("Item Master metrics, record links and chip counts match scoped lists", async () => {
  const get = await login("gopal.r");
  for (const [p, totals, chart] of [
    [
      "all",
      [6420, 8, 14, 23],
      [
        [1840, 1210],
        [920, 240],
        [610, 180],
        [610, 810],
      ],
    ],
    ["LVR-A", [3980, 5, 9, 15], [[1840], [920], [610], [610]]],
    ["NH44-B", [2440, 3, 5, 8], [[1210], [240], [180], [810]]],
  ]) {
    const d = await get("mdm/home?projectId=" + p);
    assert.deepEqual(
      d.tiles.map((t) => t.value),
      totals,
    );
    assert.deepEqual(
      d.chart.data.map((r) => r.slice(1)),
      chart,
    );
    assert.equal(d.work.length, p === "all" ? 6 : 3);
    assert.ok(d.standard.snapshot && d.asOf);
    if (p === "all") {
      assert.deepEqual(
        d.chips.map((c) => c.count),
        [6, 1, 1, 2],
      );
      const item = rowToItem(d.work[0]);
      assert.equal(item.step, 2);
      assert.equal(item.label, "In progress");
      assert.equal(item.date, "19 Dec");
      assert.equal(value("inUse", d.tiles[0].value), "6,420");
    }
    for (const tile of homeConfig.tiles)
      assert.ok(
        d.tiles
          .find((t) => t.key === tile.key)
          .link.startsWith(tile.to + "?q="),
      );
    for (const row of d.work)
      assert.ok(row.link.includes("id=") && row.approval);
  }
  const launch = await get("ui/launchpad");
  assert.equal(launch.modules.find((r) => r.path === "/mdm/home").open, 4);
  assert.ok(
    (await get("ui/home/needs-you")).items.some(
      (r) => r.module === "mdm" && r.title.includes("AAC block"),
    ),
  );
  const pm = await login("ramesh.p");
  const d = await pm("mdm/home");
  assert.equal(d.tiles.length, 3);
  assert.equal(d.tiles[0].value, 3980);
  assert.ok(!d.work.some((r) => r.kind === "duplicate"));
  await pm("mdm/home?projectId=NH44-B", "GET", undefined, 403);
  await get("mdm/home?projectId=bad%20value", "GET", undefined, 422);
  await get("pay/components", "GET", undefined, 403);
  const denied = await login("kiran.j");
  await denied("mdm/home", "GET", undefined, 403);
  for (const ext of ["pdf", "xlsx"]) {
    const payload = {
      reportKey: "mdm-dashboard",
      projectId: "all",
      period: "2026-12",
      fileName: "mdm-dashboard-2026-12-20-all." + ext,
      rowCount: 6,
    };
    const { signOff } = await get("core/report-signoffs", "POST", payload);
    assert.equal(signOff.length, 3);
    await denied("core/report-signoffs", "POST", payload, 403);
  }
});
