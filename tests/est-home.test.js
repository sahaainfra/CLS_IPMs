import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
import { rowToItem, value } from "../src/client/modules/est/home/homeConfig.js";
const read = () => login("lakshmi.k");
const tiles = (h) => h.tiles.map((t) => t.value);
test("Estimates totals, work, approval, newest BOQ and allocation agree in all scopes", async () => {
  const get = await read();
  for (const [scope, expected] of [
    ["all", [4, 29, 9, 3]],
    ["LVR-A", [2, 14, 3, 2]],
    ["NH44-B", [2, 15, 6, 1]],
  ]) {
    const h = await get("est/home?projectId=" + scope);
    assert.deepEqual(tiles(h), expected);
    assert.equal(h.work.length, scope === "all" ? 7 : scope === "LVR-A" ? 4 : 3) /* RA-EI-04 of Lakeview (ERP-137) */;
    assert.equal(h.rates.length, 4);
    for (const [index, t] of h.tiles.entries()) {
      const response = await get(
        "est/estimates?projectId=" + scope + "&filter=" + t.key,
      );
      assert.equal(
        [1, 2].includes(index)
          ? response.rows.reduce((n, r) => n + r[t.key], 0)
          : response.rows.length,
        expected[index],
      );
    }
    for (const [code, ...parts] of h.chart.data) {
      const est = h.work.find(
        (r) => r.project === code && r.kind === "ESTIMATE",
      );
      const result = await get(
        "est/estimates/" + est.id + "/resources?projectId=" + code,
      );
      assert.deepEqual(
        result.rows.map((r) => r.percent),
        parts,
      );
      assert.deepEqual(
        parts,
        code === "LVR-A" ? [58, 17, 7, 9, 9] : [52, 12, 16, 11, 9],
      );
    }
  }
  const h = await get("est/home");
  const a = h.work.find((r) => r.code === "EST-0012");
  assert.equal(a.approval, "SUBMITTED");
  assert.equal(a.sellingPaise, 147850000000);
  assert.equal(value("unpriced", 132840), "1,32,840");
  assert.equal(rowToItem(a).step, 1);
  assert.equal(rowToItem(a).openPermission, "est.estimate.view");
  assert.equal(h.work.find((r) => r.code === "RA-0231").approval, "APPROVED");
  assert.ok(
    (await get("ui/home/needs-you")).items.some(
      (r) => r.module === "est" && r.id === a.id,
    ),
  );
  assert.equal(
    (await get("ui/launchpad")).modules.find((r) => r.path === "/est/home")
      .open,
    5,
  );
  for (const { tab, count } of h.rates)
    assert.equal((await get("est/rates?tab=" + tab)).rows.length, count);
  await get("est/rates?tab=invalid", "GET", undefined, 422);
  await get("est/estimates?filter=invalid", "GET", undefined, 422);
});
test("Project isolation, read-only cost redaction and module permission", async () => {
  const denied = await login("kiran.j"),
    pm = await login("ramesh.p");
  await denied("est/home", "GET", undefined, 403);
  await pm("est/home?projectId=NH44-B", "GET", undefined, 403);
  const home = await pm("est/home");
  assert.equal(home.chart, null);
  assert.deepEqual(tiles(home), [2, 14, 3, 2]);
  const id = home.work.find((r) => r.kind === "ESTIMATE").id;
  await pm("est/estimates/" + id + "/resources", "GET", undefined, 403);
  for (const data of [
    home,
    await pm("est/register"),
    await pm("est/rates"),
    await pm("est/estimates?id=" + id),
  ])
    assert.doesNotMatch(JSON.stringify(data), /paise|margin|markup|profit/i);
  await pm("est/estimates", "POST", { projectId: "LVR-A" }, 403);
  await pm(
    "est/estimates/" + id + "/reprice",
    "POST",
    { projectId: "LVR-A" },
    403,
  );
});
test("Published price change marks an otherwise current item stale", async () => {
  const get = await read();
  db.exec("SAVEPOINT rate_test");
  try {
    db.exec(
      "UPDATE mdm_catalog SET rate_paise=rate_paise+1 WHERE code='CURING' AND page='rates'",
    );
    assert.equal(tiles(await get("est/home"))[2], 10);
  } finally {
    db.exec("ROLLBACK TO rate_test;RELEASE rate_test");
  }
});
test("Re-price only unlocked estimates, retry without duplicate drafts or writes", async () => {
  const get = await read(),
    h = await get("est/home");
  for (const r of h.work.filter((r) => r.kind === "ESTIMATE")) {
    const path = "est/estimates/" + r.id + "/reprice",
      b = { projectId: r.project, version: r.version };
    if (r.project === "LVR-A") {
      await get(path, "POST", b, 409);
      continue;
    }
    const result = await get(path, "POST", b, 200, "reprice");
    assert.equal(result.updated, 6);
    assert.deepEqual(await get(path, "POST", b, 200, "reprice"), result);
    await get(path, "POST", b, 409);
    assert.equal(tiles(await get("est/home?projectId=NH44-B"))[2], 0);
  }
  const path = "est/estimates",
    b = {
      projectId: "NH44-B",
      title: "Bridge tender",
      region: "AP",
      due: "2030-12-31",
    };
  await get(path, "POST", { ...b, title: "" }, 422);
  const created = await get(path, "POST", b, 200, "create");
  assert.deepEqual(await get(path, "POST", b, 200, "create"), created);
  assert.equal((await get(path + "?id=" + created.id)).record.title, b.title);
  assert.equal(tiles(await get("est/home"))[0], 5);
});

test("Dashboard flag hides Estimates work, navigation, resources and writes together", async () => {
  const get = await read(),
    home = await get("est/home");
  const estimate = home.work.find((r) => r.kind === "ESTIMATE");
  db.exec("SAVEPOINT est_gate");
  try {
    db.prepare(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.est.p0901' AND scope='company' AND target='CLS'",
    ).run();
    await get("est/home", "GET", undefined, 404);
    await get(
      "est/estimates/" + estimate.id + "/resources",
      "GET",
      undefined,
      404,
    );
    await get("est/estimates", "POST", { projectId: estimate.project }, 404);
    assert.ok(!(await get("ui/navigation")).paths.includes("/est/home"));
    assert.ok(
      !(await get("ui/home/needs-you")).items.some((r) => r.module === "est"),
    );
  } finally {
    db.exec("ROLLBACK TO est_gate;RELEASE est_gate");
  }
});
