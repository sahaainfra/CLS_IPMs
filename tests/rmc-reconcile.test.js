import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
import { compare } from "../src/server/modules/rmc/weights.js";

const project = "NH44-B",
  plant = "CLS:NH44-B:rmc:plants",
  day = "2026-12-18";
const q =
  "?projectId=" + project + "&plantId=" + plant + "&from=" + day + "&to=" + day;
const report = "rmc/consumption" + q;
test("Use absolute tolerance on the unrounded difference and preserve its sign", () => {
  assert.equal(compare(1000000, 1020000, 2).state, "In limit");
  assert.equal(compare(1000000, 1020001, 2).state, "Over limit");
  assert.equal(compare(1000000, 975000, 2).percent, -2.5);
  assert.equal(compare(1000000, 975000, 2).state, "Over limit");
  assert.equal(compare(0, 100, 2).percent, null);
  assert.equal(compare(0, 0, 2).state, "In limit");
  assert.equal(compare(0, 100, 2).state, "Over limit");
  assert.equal(compare(100, null, 2).state, "Missing weight");
});
test("Material weights tie to approved loads, issue item and plant, day rollup and water meter", async () => {
  const get = await login("kiran.b");
  const a = await get(report + "&by=material");
  const b = await get(report + "&by=batch");
  const d = await get(report + "&by=day");
  assert.equal(a.total, 6);
  assert.equal(b.total, 33);
  assert.equal(d.total, 1);
  const raw = db
    .prepare(
      "SELECT actual_json FROM rmc_batches WHERE project_id=? AND day=? AND deleted_at IS NULL",
    )
    .all(project, day);
  for (const line of a.rows) {
    const m = line.material;
    const sum = raw.reduce((n, r) => n + JSON.parse(r.actual_json)[m], 0);
    assert.equal(line.actualMilli, sum);
    assert.equal(
      line.actualMilli,
      b.rows.reduce(
        (n, r) => n + r.lines.find((l) => l.material === m).actualMilli,
        0,
      ),
    );
    assert.equal(
      line.actualMilli,
      d.rows[0].lines.find((l) => l.material === m).actualMilli,
    );
  }
  const cement = a.rows.find((l) => l.material === "cement");
  assert.equal(cement.percent, 2.5);
  assert.equal(cement.state, "Over limit");
  assert.equal(cement.theoreticalMilli, 85880000);
  assert.equal(cement.actualMilli, 88027000);
  assert.equal(cement.issuedMilli, 88500000);
  assert.equal(cement.balanceMilli, 473000);
  assert.equal(a.gap.scale.dueOn, day);
  assert.deepEqual(a.gap.codes, ["B-2291", "B-2292"]);
  const water = a.rows.find((l) => l.material === "water");
  assert.equal(water.actualMilli, 39550000);
  assert.equal(water.issuedMilli, null);
  assert.ok(water.meter);
  assert.equal(b.rows[0].code, "B-2291");
  assert.equal(b.rows[0].lines[0].issuedMilli, null);
  assert.equal((await get(report + "&by=batch&status=Over%20limit")).total, 2);
  const silos = await get("rmc/plants/" + plant + "/silos" + q);
  const scale = await get("rmc/plants/" + plant + "/scales" + q);
  const issues = await get("inv/issues" + q);
  const silo = silos.rows.find((s) => s.material === "cement");
  assert.equal(silo.stockMilli, 12800000);
  assert.ok(
    scale.rows.some((s) => s.name === a.gap.scale.name && s.dueOn === day),
  );
  assert.equal(issues.rows.length, 6);
  assert.ok(issues.rows.every((r) => r.plantId === plant));
  assert.equal(
    issues.rows
      .filter((r) => r.itemId === silo.itemId)
      .reduce((n, r) => n + r.quantityMilli, 0),
    cement.issuedMilli,
  );
  // The bulk cement that the store gave to the plant, 148.000 t in kg.
  const days = await get(
    "rmc/consumption?projectId=NH44-B&by=day&from=2026-12-01&to=2026-12-17",
  );
  assert.equal(days.total, 17);
  assert.equal(
    days.rows
      .flatMap((r) => r.lines)
      .reduce((n, l) => n + (l.issuedMilli ?? 0), 0),
    148000000,
  );
});
test("Scoped plant reads validate access, calendar dates, grouping, IDs and filters", async () => {
  const get = await login("kiran.b"),
    deny = await login("gopal.k"),
    other = await login("ravi.t");
  for (const path of [
    "rmc/consumption",
    "rmc/plants/" + plant + "/silos",
    "rmc/plants/" + plant + "/scales",
    "inv/issues",
  ]) {
    await deny(path + q, "GET", undefined, 403);
    await other(path + q, "GET", undefined, 403);
    await other(path + q.replace("NH44-B", "LVR-A"), "GET", undefined, 403);
    await get(
      path + q.replace("projectId=NH44-B", "projectId=%20"),
      "GET",
      undefined,
      422,
    );
  }
  for (const suffix of [
    "&by=hour",
    "&status=bad",
    "&period=year",
    "&from=2026-02-30",
    "&from=2026-12-20&to=2026-12-01",
  ])
    await get(
      "rmc/consumption?projectId=" + project + suffix,
      "GET",
      undefined,
      422,
    );
  await get("inv/issues" + q.replace(day, "bad"), "GET", undefined, 422);
  for (const key of ["silos", "scales"])
    await get("rmc/plants/missing/" + key + q, "GET", undefined, 404);
  assert.ok(
    !(await deny("ui/navigation?projectId=NH44-B")).paths.includes(
      "/rmc/consumption",
    ),
  );
});
test("Project tolerance affects dashboard and reconciliation, without affecting another project", async () => {
  const get = await login("mahesh.r");
  const admin = await login("sridhar.v"),
    path = "core/parameters";
  const params = {
    projectId: project,
    code: "rmc.consumption.tolerance_pct",
    value: "4",
  };
  await get(path, "POST", params, 403);
  await admin(path, "POST", { ...params, value: "-2" }, 422);
  await admin(path, "POST", { ...params, value: "4.0005" }, 422);
  const key = crypto.randomUUID();
  const { id } = await admin(path, "POST", params, 200, key);
  assert.equal((await admin(path, "POST", params, 200, key)).id, id);
  try {
    const result = await get(report + "&by=material");
    assert.equal(result.rows[0].limit, 4);
    assert.equal(result.rows[0].state, "In limit");
    assert.equal(
      (await get(report + "&by=batch&status=Over%20limit")).total,
      1,
    );
    assert.equal(
      (await get("rmc/register?projectId=NH44-B")).totals.batchesOverLimit,
      1,
    );
    assert.equal(
      (await get("rmc/consumption?projectId=LVR-A&by=material")).rows[0].limit,
      2,
    );
  } finally {
    await admin(path, "PATCH", {
      projectId: project,
      id,
      version: 1,
      value: "2",
    });
    assert.equal((await get(report + "&by=material")).rows[0].limit, 2);
  }
});

test("Exports recheck all line counts, current weights and access before signing", async () => {
  const get = await login("kiran.b"),
    deny = await login("gopal.k");
  const path = "core/report-signoffs";
  const a = await get(report + "&by=material");
  const body = {
    projectId: project,
    reportKey: "rmc-consumption",
    period: day,
    fileName: "rmc-consumption-" + day + "-" + project + ".xlsx",
    rowCount: 6,
    filters: {
      by: "material",
      plantId: plant,
      from: day,
      to: day,
      digest: a.digest,
    },
  };
  await deny(path, "POST", body, 403);
  await get(path, "POST", { ...body, rowCount: 5 }, 409);
  await get(
    path,
    "POST",
    { ...body, filters: { ...body.filters, digest: "old" } },
    409,
  );
  const result = await get(path, "POST", body);
  assert.equal(result.signOff.length, 3);
  const batch = await get(report + "&by=batch&status=Over%20limit");
  await get(path, "POST", {
    ...body,
    rowCount: 12,
    filters: {
      ...body.filters,
      by: "batch",
      status: "Over limit",
      digest: batch.digest,
    },
  });
});
