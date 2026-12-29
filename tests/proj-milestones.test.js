import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { beforeWithheld } from "./helpers/beforeWithheld.js";
import { access } from "../src/server/modules/proj/provision.js";
import { atomic } from "../src/server/modules/updates/store.js";
import {
  statusFor,
  fortnight,
  postMilestoneMoney,
  scheduledMilestones,
} from "../src/server/modules/proj/milestones.js";
import {
  ldFrom,
  fromClauses,
} from "../src/client/modules/proj/contractTerms.js";
const base = "proj/projects/NH44-B/milestones",
  lake = "proj/projects/LVR-A/milestones",
  day = "2026-12-18",
  path = (m) => "proj/milestones/" + m.id;
const setDay = (d) => advance(Date.parse(d + "T06:00:00Z") - clock());
test("Six status words, five point threshold, fortnight cadence and LD terms", () => {
  const m = {
    planned: "2027-01-17",
    plannedPct: 50,
    contractual: true,
    withheldPaise: 200,
  };
  assert.equal(statusFor(m, day, 44).status, "At risk");
  assert.equal(statusFor(m, day, 45).status, "Due soon");
  assert.equal(statusFor(m, "2026-12-17", 38).status, "Planned");
  assert.equal(statusFor(m, "2027-01-18", 38).status, "Late");
  assert.equal(
    statusFor({ ...m, waived: true }, "2027-02-01", 38).status,
    "Waived",
  );
  const r = statusFor({ ...m, actual: "2027-01-19" }, "2027-01-20", 38);
  assert.deepEqual(
    [r.status, r.lateDays, r.toWithholdPaise],
    ["Achieved", 2, 200],
  );
  assert.deepEqual(
    fortnight("2026-01-01", "2026-02-15", []).map((m) => m.planned),
    ["2026-01-16", "2026-01-31", "2026-02-15"],
  );
  assert.deepEqual(ldFrom("0.5 % of the contract value a week, cap 10 %"), {
    rate: "0.5",
    unit: "week",
    cap: "10",
  });
  assert.deepEqual(ldFrom("0.05 % of the contract price a day, cap 10 %"), {
    rate: "0.05",
    unit: "day",
    cap: "10",
  });
  assert.deepEqual(ldFrom("Refer to the contract"), {});
});
test("Contract milestones, time, LD, stage, payments and role boundaries", async () => {
  setDay(day);
  beforeWithheld(db);
  const read = await login("sravani.t"),
    deny = await login("swathi.g"),
    site = await login("kiran.j");
  const a = await read(lake),
    b = await read(base),
    by = (code) => [...a.rows, ...b.rows].find((r) => r.code === code);
  assert.equal(a.rows.length, 7);
  assert.equal(b.rows.filter((m) => m.paymentLinked && m.stage).length, 4);
  assert.equal(by("M-05").lateDays, 12);
  assert.equal(by("M-10").earlyDays, 6);
  assert.equal(by("M-14").status, "Due soon");
  const m = by("M-04");
  assert.deepEqual(
    [m.basis, m.plannedPaise, m.actualPaise, m.lateDays, m.toWithholdPaise],
    ["VALUE_SHARE", 21500000000, null, 20, 860000000],
  );
  assert.equal(m.ld.ratePaise, 43000000);
  assert.equal(m.ld.capPaise, 8600000000);
  assert.equal(by("M-09").ld, null);
  assert.equal(by("M-13").stage.name, "Substructure");
  assert.equal(b.micro.kept, 1);
  assert.equal(b.micro.missed, 1);
  const tower = "bill/control-tower?projectId=NH44-B";
  assert.equal((await read(tower)).billedPaise, 29240000000);
  await deny(base, "GET", undefined, 403);
  await site(base, "GET", undefined, 403);
  await site("bill/control-tower?projectId=LVR-A", "GET", undefined, 403);
  for (const suffix of ["", "/micro", "/usual"])
    await site(lake + suffix, "POST", {}, 403);
  for (const method of ["DELETE", "PATCH"])
    await site(path(by("M-14")), method, {}, 403);
  const g = access(deps, actor("naveen.k"), "project", "NH44-B");
  const hold = {
    id: m.id,
    on: day,
    bill: "RA-01",
    reason: "Delay",
    withheldPaise: 860000000,
  };
  atomic(db, () => {
    assert.throws(() => postMilestoneMoney(g, { ...hold, id: by("M-13").id }), {
      status: 422,
    });
    const first = postMilestoneMoney(g, hold);
    assert.equal(postMilestoneMoney(g, hold), first);
    postMilestoneMoney(g, {
      id: m.id,
      on: day,
      bill: "RA-02",
      reason: "Partial refund",
      releasedPaise: 210000000,
    });
    assert.throws(() =>
      postMilestoneMoney(g, {
        id: m.id,
        on: day,
        bill: "RA-03",
        reason: "Too much",
        releasedPaise: 650000001,
      }),
    );
  });
  assert.deepEqual((await read(base)).totals, {
    withheldPaise: 860000000,
    releasedPaise: 210000000,
    heldPaise: 650000000,
  });
  assert.equal((await read(tower)).heldPaise, 650000000);
  assert.equal(
    (await read(base)).rows.find((r) => r.id === m.id).toWithholdPaise,
    0,
  );
  assert.equal(
    (await read("proj/home?projectId=NH44-B")).tiles.find(
      (t) => t.key === "held",
    ).value,
    650000000,
  );
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_posting_queue WHERE event_name LIKE 'proj.milestone.%'",
      )
      .get().n,
    2,
  );
  setDay("2027-03-15");
  assert.equal(
    (await (await login("sravani.t"))(base)).rows.find((r) => r.code === "M-13")
      .status,
    "At risk",
  );
  setDay(day);
});
test("Versioned changes, date history, extension control, achievement, waiver, deletion and replay", async () => {
  const read = await login("sravani.t");
  const get = async (code) =>
    (await read(base)).rows.find((m) => m.code === code);
  const m = await get("M-09"),
    c = await get("M-13");
  await read(
    path(c),
    "PATCH",
    { version: c.version, planned: "2027-04-01", reason: "Weather" },
    422,
  );
  const move = { version: m.version, planned: "2026-12-20" };
  await read(path(m), "PATCH", move, 422);
  const changed = await read(path(m), "PATCH", {
    ...move,
    reason: "Access restored",
  });
  assert.equal(changed.history[0].from, "2026-12-15");
  await read(path(m), "PATCH", { ...move, reason: "Access restored" }, 409);
  const waived = await read(path(m), "PATCH", {
    version: changed.version,
    status: "WAIVED",
    reason: "Scope dropped",
  });
  assert.equal(waived.status, "Waived");
  const add = { name: "Survey", code: "M-99", basis: "TIME", days: 15 };
  await read(lake, "POST", { ...add, days: undefined }, 422);
  await read(lake, "POST", { ...add, planned: "2025-03-17" }, 422);
  const r = await read(lake, "POST", add, 200, "created");
  assert.equal(r.planned, "2025-03-16");
  assert.deepEqual(await read(lake, "POST", add, 200, "created"), r);
  await read(lake, "POST", add, 409);
  await read(lake, "POST", { ...add, code: "M-97", withheldPct: 110 }, 422);
  const clauses = fromClauses(
    db.prepare("SELECT * FROM proj_clauses WHERE project_id='LVR-A'").all(),
  );
  assert.ok(!clauses["Milestone terms"].some((r) => r.item === "M-99"));
  const live = await read("proj/projects/LVR-A/terms");
  assert.equal(
    live.terms["Milestone terms"].find((r) => r.item === "M-99").Days,
    "15",
  );
  const del = { version: r.version };
  await read(path(r), "DELETE", del, 200, "del");
  await read(path(r), "DELETE", del, 200, "del");
  const target = (await read(lake)).rows.find((r) => r.code === "M-14");
  const done = {
    version: target.version,
    actual: day,
    status: "ACHIEVED",
    note: "Proof received",
  };
  const result = await read(path(target), "PATCH", done, 200, "mark");
  assert.equal(result.earlyDays, 4);
  assert.equal(result.actualPaise, 91760000000);
  await read(path(target), "PATCH", done, 200, "mark");
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM wf_outbox WHERE event='proj.milestone.achieved'",
      )
      .get().n,
    1,
  );
});
test("Fortnight preview, named list and usual codes are idempotent. Late notifications are emitted once", async () => {
  const read = await login("sravani.t"),
    url = base + "/micro";
  const { rows } = await read(url, "POST", { preview: true });
  assert.equal(rows[0].code, "F-40");
  await read(url, "POST", { rows }, 422);
  const named = { rows: rows.map((r) => ({ ...r, name: "Check " + r.code })) };
  assert.equal((await read(url, "POST", named)).rows.length, rows.length);
  assert.equal((await read(url, "POST", named)).rows.length, 0);
  assert.equal((await read(base + "/usual", "POST", {})).rows.length, 1);
  assert.equal((await read(base + "/usual", "POST", {})).rows.length, 0);
  const count = () =>
    db
      .prepare(
        "SELECT count(*) n FROM wf_outbox WHERE event='proj.milestones.late'",
      )
      .get().n;
  scheduledMilestones(deps);
  const n = count();
  assert.ok(n > 0);
  scheduledMilestones(deps);
  assert.equal(count(), n);
});
test("Project payment amounts and billed achievement values respect both read permissions", async () => {
  setDay(day);
  const manager = await login("sravani.t");
  const site = await login("kiran.j");
  const g = access(deps, actor("sravani.t"), "project", "LVR-A");
  const ctrMilestoneId = atomic(db, () =>
    g.s.save("ctr_milestones", {
      project_id: g.projectId,
      contract_id: g.s.one(
        "SELECT id FROM proj_contracts WHERE company_id=? AND project_id=?",
        g.s.c,
        g.projectId,
      ).id,
      code: "C-30",
      amount_paise: 1200000,
    }),
  );
  const body = {
    name: "Finishes",
    code: "M-30",
    basis: "VALUE_SHARE",
    plannedBp: 7500,
    withheldBp: 125,
    contractual: true,
    paymentLinked: true,
    planned: "2026-12-30",
    ctrMilestoneId,
    valueSource: "BILLED",
  };
  await manager(base, "POST", body, 422);
  const m = await manager(lake, "POST", body);
  assert.equal(m.days, m.timeFromStartDays);
  assert.equal(m.paysPaise, 1200000);
  assert.equal(m.status, "At risk");
  assert.equal(m.plannedPaise, 111000000000);
  await manager(
    path(m),
    "PATCH",
    { version: m.version, paymentLinked: false },
    422,
  );
  await manager(path(m), "DELETE", { version: m.version }, 409);
  const saved = await manager(path(m), "PATCH", {
    version: m.version,
    actual: day,
  });
  assert.equal(saved.actualPaise, 85840000000);
  const restricted = (await site(lake)).rows.find((r) => r.id === m.id);
  assert.equal(restricted.paysPaise, null);
  assert.equal(restricted.ctrMilestoneId, undefined);
  assert.equal(restricted.actualPaise, null);
});
