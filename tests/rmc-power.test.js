import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempDisposableSync } from "node:fs";
import { actor, login, db } from "./helpers/catchup.js";
import { files } from "../src/server/modules/core/files/service.js";
import { scheduledRates } from "../src/server/modules/plant/rates.js";
const projectId = "LVR-A",
  plantId = "CLS:LVR-A:rmc:plants",
  q = "?projectId=" + projectId + "&plantId=" + plantId;
test("Power, employee links, evidence, replacement and kWh per m³", async (t) => {
  const get = await login("ravi.t"),
    deny = await login("anitha.r"),
    p = "rmc/power-staff" + q + "&month=2026-12";
  await deny(p, "GET", undefined, 403);
  await deny("hse/esg/readings", "POST", { projectId }, 403);
  const data = await get(p);
  assert.equal(data.energy.kwh, 252);
  assert.equal(data.energy.perM3, 1.355);
  const staff = await get(
    "rmc/plants/" + plantId + "/staff?projectId=LVR-A&month=2026-12",
  );
  assert.equal(staff.rows.length, 3);
  assert.ok(
    !("amountPaise" in staff) && staff.rows.every((r) => !("amountPaise" in r)),
  );
  assert.ok(
    !("staffPerM3" in data) && data.rows.every((r) => !("staff" in r.split)),
  );
  const manager = await login("mahesh.r");
  const detail = await manager(p);
  assert.ok(detail.people.rows.some((r) => r.amountPaise > 0));
  assert.equal(detail.amountPaise, data.amountPaise);
  assert.ok(staff.rows.some((r) => r.source === "Payroll"));
  assert.ok(staff.rows.some((r) => r.source === "LABOUR"));
  const tmp = mkdtempDisposableSync("/tmp/meter-");
  t.after(() => tmp.remove());
  const file = () =>
    files({
      db,
      config: { mode: "test", demo: true, fileRoot: tmp.path },
    }).generatedMeter(
      actor("ravi.t"),
      { projectId, name: "grid.png" },
      readFileSync(new URL("../seeds/demo/meter-2298.png", import.meta.url)),
      crypto.randomUUID(),
    ).id;
  const b = {
    projectId,
    plantId,
    meterKind: "GRID",
    day: "2026-12-19",
    fileId: file(),
    meterValue: "2",
  };
  const write = (body, status = 200) =>
    get("hse/esg/readings", "POST", body, status);
  await write(b, 422);
  await write({ ...b, changed: true }, 422);
  assert.equal((await write({ ...b, meterValue: "2300.250" })).kwh, 2.25);
  assert.equal(
    (
      await write({
        ...b,
        fileId: file(),
        changed: true,
        reason: "Meter replaced",
      })
    ).kwh,
    0,
  );
  assert.equal((await get(p)).energy.kwh, 254.25);
});
test("Only complete closed costs are published once by manual and monthly sends", async () => {
  const get = await login("ravi.t"),
    month = "2026-11",
    body = { projectId, plantId, month };
  const path = "rmc/cost-report/send-to-library";
  const cost = await get("rmc/cost-report" + q + "&month=" + month);
  assert.equal(cost.rows[0].ratePaise, 486000);
  for (const row of cost.rows)
    assert.equal(
      Object.values(row.perM3).reduce((a, b) => a + b),
      row.ratePaise,
    );
  await get(path, "POST", { ...body, month: "2026-12" }, 409);
  const a = await get(path, "POST", body);
  assert.deepEqual(await get(path, "POST", body), a);
  scheduledRates({
    db,
    config: { mode: "test", demo: true },
    clock: () => Date.parse("2026-12-02T08:00:00Z"),
  });
  assert.equal(
    (await get("est/rates" + q + "&month=" + month)).rows.filter(
      (r) => r.grade === "M30",
    ).length,
    1,
  );
});
test("New period lines require the maker, an open month and the latest version", async () => {
  const get = await login("ravi.t"),
    deny = await login("mahesh.r");
  const b = { projectId, plantId, month: "2027-01" };
  const post = (action, body, status = 200) =>
    get("rmc/cost-periods/" + action, "POST", body, status);
  let data = await post("collect", b);
  const item = {
    ...b,
    version: data.version,
    kind: "MAINTENANCE",
    source: "Repair bill",
    amount: "655.23",
  };
  await deny("rmc/cost-periods/lines", "POST", item, 403);
  data = await post("lines", item);
  assert.equal(data.lines[0].amount_paise, 65523);
  await post("lines", item, 409);
  await post("close", { ...b, version: data.version }, 422);
  await post(
    "lines",
    { ...item, version: data.version, kind: "LABOUR", employeeId: "unknown" },
    422,
  );
  await post("lines", { ...item, month: "2026-11", version: 2 }, 409);
});

test("The day-two job publishes only complete snapshots and respects the auto-send setting", async () => {
  const maker = await login("ravi.t");
  const month = "2026-10",
    b = { projectId, plantId, month };
  const act = (op, extra = {}) =>
    maker("rmc/cost-periods/" + op, "POST", { ...b, ...extra });
  let period = await act("collect");
  for (const [kind, amount] of [
    ["MATERIAL", "40000"],
    ["LABOUR", "2000"],
    ["POWER", "500"],
  ]) {
    period = await act("lines", {
      kind,
      amount,
      version: period.version,
      source: "Prior period ledger",
      ...(kind === "MATERIAL" ? { grade: "M30", quantity: "10" } : {}),
    });
  }
  const closed = await act("close", { version: period.version });
  assert.equal(closed.rows[0].ratePaise, 425000);
  const lookup = async () =>
    (await maker("est/rates" + q + "&month=" + month)).rows;
  const run = (day) =>
    scheduledRates({
      db,
      config: { mode: "test", demo: true },
      clock: () => Date.parse("2026-11-0" + day + "T08:00:00Z"),
    });
  run(1);
  assert.equal((await lookup()).length, 0);
  const option = db.prepare(
    "UPDATE ui_options SET enabled=? WHERE company_id='CLS' AND code='plant.rates.auto_send'",
  );
  option.run(0);
  run(2);
  assert.equal((await lookup()).length, 0);
  option.run(1);
  run(2);
  run(2);
  const rates = await lookup();
  assert.equal(rates.length, 1);
  assert.equal(rates[0].ratePaise, 425000);
  assert.equal(rates[0].sourceKind, "PLANT");
});
