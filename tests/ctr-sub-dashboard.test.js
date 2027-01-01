import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { subcontractRows } from "./helpers/subcontractRows.js";
import { pace } from "../src/server/modules/ctr/dashboard.js";
const { placed, itemsOf } = subcontractRows(db);
const order = placed("WOP-0001"),
  id = order.subcontractor_id;
const path = "ctr/subcontractors/" + id + "/dashboard";
test("progress includes both ten-point boundaries", () => {
  assert.deepEqual(
    [39.99, 40, 60, 60.01, null].map((x) => pace(x, 50)),
    ["Behind", "On track", "On track", "Ahead", "Unknown"],
  );
});
test("dashboard reconciles to opening documents and the filtered budget", async () => {
  const get = await login("mahesh.r");
  const {
    rows: [r],
  } = await get(path + "?projectId=LVR-A");
  const sum = (k) => itemsOf(order).reduce((n, i) => n + i[k], 0);
  assert.equal(
    r.orders[0].certified,
    Math.round((sum("certified_paise") * 10000) / sum("amount_paise")) / 100,
  );
  assert.equal(r.balances.value, sum("amount_paise"));
  assert.equal(r.balances.measured, sum("certified_paise"));
  assert.equal(r.balances.billed, sum("certified_paise"));
  assert.equal(
    r.balances.left,
    order.advance_paid_paise - order.advance_recovered_paise,
  );
  assert.equal(r.balances.retention, order.retention_held_paise);
  assert.deepEqual(
    r.budget,
    await get(
      "ctr/budget-comparison?projectId=LVR-A&by=workorder&subcontractorId=" +
        id,
    ),
  );
  await get(
    "ctr/subcontractors/compare?projectId=LVR-A&ids=" + id + "," + id,
    "GET",
    undefined,
    422,
  );
});
test("project boundaries and cost redaction", async () => {
  const site = await login("kiran.j");
  const { rows } = await site(path);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].balances, null);
  assert.equal(rows[0].orders[0].value, undefined);
  assert.doesNotMatch(JSON.stringify(rows), /Paise":\d/);
  await site(path + "?projectId=NH44-B", "GET", undefined, 403);
  await (
    await login("kavitha.n")
  )(path, "GET", undefined, 403);
});
test("monthly ratings preserve weighted evidence and require correction reasons", async () => {
  const call = await login("anil.m"),
    url = "ctr/sub-ratings/run";
  const payload = {
    projectId: "LVR-A",
    period: "2026-11",
    entries: [
      {
        subcontractorId: id,
        progress: 80,
        quality: 100,
        safety: 95,
        compliance: 100,
      },
    ],
  };
  await call(url, "POST", payload, 422);
  await call(url, "POST", { ...payload, reason: "Updated inspection" }, 201);
  const { rows } = await call(
    "ctr/sub-ratings?projectId=LVR-A&subcontractorId=" + id,
  );
  assert.deepEqual(
    rows.map((r) => [r.run, r.score, r.band]),
    [
      [2, 91, "A"],
      [1, 83.05, "B"],
    ],
  );
  await (
    await login("kiran.j")
  )(url, "POST", payload, 403);
});
test("trade comparison returns approved rate cards only with cost rights", async () => {
  const call = await login("mahesh.r");
  const { rows } = await call(
    "ctr/subcontractors?projectId=LVR-A&trade=Electrical",
  );
  const ids = rows
    .filter((r) => ["VEW", "SSE"].includes(r.code))
    .map((r) => r.id);
  assert.equal(ids.length, 2);
  const url = "ctr/subcontractors/compare?projectId=LVR-A&ids=" + ids.join(",");
  const comparison = await call(url);
  assert.equal(comparison.rows.length, 2);
  assert.ok(
    comparison.rows.every((r) =>
      r.rates.some((v) => v.item === "Point wiring"),
    ),
  );
  const hidden = await (await login("kiran.j"))(url);
  assert.ok(hidden.rows.every((r) => r.rates === null));
});
test("site records, remarks and consecutive D reviews", async () => {
  const call = await login("anil.m");
  const {
    rows: [row],
  } = await call(path + "?projectId=LVR-A");
  // The register of Quality (ERP-107) names the NCR of beam B14 with its severity and days.
  assert.deepEqual(row.site.ncrsBySeverity, [{ severity: "MAJOR", references: ["NCR-0019"], days: [row.site.ncrsBySeverity[0].days[0]] }]);
  assert.ok(row.site.ncrsBySeverity[0].days[0] >= 9);
  const pm = await login("ramesh.p");
  const url = "ctr/sub-ratings/" + row.ratings[0].id + "/remarks";
  await pm(url, "POST", { projectId: "LVR-A", remark: "Reviewed" }, 201);
  await call(url, "POST", { projectId: "LVR-A", remark: "Reviewed" }, 403);
  for (const period of ["2026-08", "2026-09"]) {
    const {
      rows: [result],
    } = await call(
      "ctr/sub-ratings/run",
      "POST",
      {
        projectId: "LVR-A",
        period,
        entries: [
          {
            subcontractorId: id,
            progress: 10,
            quality: 10,
            safety: 10,
            compliance: 10,
          },
        ],
      },
      201,
    );
    assert.equal(result.reviewClass, period === "2026-09");
  }
});
test("snapshot signs off server totals and enforces cost access", async () => {
  const q = path + "?projectId=LVR-A&format=pdf";
  const pdf = await (await login("mahesh.r"))(q);
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  await (
    await login("kiran.j")
  )(q, "GET", undefined, 403);
});
test("workflow age, audit transitions, disputed responses and approved penalties", async () => {
  const { s, measured } = subcontractRows(db);
  const fields = {
    project_id: "LVR-A",
    work_order_id: order.id,
    // The penalties of this month are counted.
    day: new Date(Date.now() + 19800000).toISOString().slice(0, 10),
    words: "Test observation",
    amount_paise: 1860000,
  };
  const note = s.save("ctr_debit_notes", {
    ...fields,
    kind: "REPAIR",
    reference: "SDN-8064",
    state: "SENT",
  });
  s.save(
    "ctr_debit_notes",
    { answer: "DISPUTED", answer_words: "Private response" },
    s.find("ctr_debit_notes", note),
  );
  s.save("ctr_debit_notes", {
    ...fields,
    kind: "SAFETY",
    reference: "SDN-8065",
    state: "APPROVED",
    amount_paise: 450000,
  });
  measured(order, "JMS-8064", [], { state: "TO_SIGN" });
  const get = await login("mahesh.r");
  const {
    rows: [r],
  } = await get(path + "?projectId=LVR-A");
  assert.equal(r.balances.disputedNotes, 1860000);
  assert.equal(r.balances.approvedNotes, 450000);
  assert.equal(r.safetyPenalties, 1);
  assert.deepEqual(r.alerts, {
    behind: r.orders.filter((o) => o.pace === "Behind").length,
    overdue: r.pipeline.filter((p) => p.due && p.due.slice(0, 10) < r.day)
      .length,
    ending: r.guarantees.length,
  });
  assert.ok(
    r.pipeline.some(
      (d) => d.reference === "JMS-8064" && Number.isInteger(d.age),
    ),
  );
  const states = r.activity
    .filter((x) => x.reference === "SDN-8064")
    .map((x) => x.state);
  assert.deepEqual(states.sort(), ["DISPUTED", "SENT"]);
  assert.doesNotMatch(JSON.stringify(r.activity), /Private response/);
});
test("previous month includes historic opening certificates without current month bills", async () => {
  const { monthEnd } = await import("../src/server/modules/ctr/monthEnd.js");
  const { projectData } = await import("../src/server/modules/ctr/home.js");
  const { actor, deps } = await import("./helpers/catchup.js");
  const { s } = subcontractRows(db);
  const previous = monthEnd(
    projectData(deps, actor("mahesh.r"), s, "LVR-A"),
    id,
    "2026-12-18",
  );
  assert.equal(previous.through, "2026-11-30");
  assert.equal(previous.billed, 1581950000);
  assert.equal(previous.measured, previous.billed);
  assert.equal(previous.left, 52773000);
  assert.equal(previous.retention, 79097500);
  assert.equal(previous.approvedNotes, 0);
  const site = await login("kiran.j");
  assert.equal((await site(path)).rows[0].previous, null);
});
test("monthly progress uses month-end certification, relief days and actual evidence", async () => {
  const { earnedProgress } =
    await import("../src/server/modules/ctr/ratingEvidence.js");
  const orders = [
    {
      ordered_on: "2026-01-01",
      ends_on: "2026-01-11",
      certified: 20,
      value: 100,
    },
  ];
  assert.equal(earnedProgress(orders, "2026-01-06", 0), 40);
  assert.equal(earnedProgress(orders, "2026-01-06", 1), 50);
  assert.equal(earnedProgress(orders, "2026-01-06", 5), null);
  const call = await login("anil.m");
  const {
    rows: [result],
  } = await call(
    "ctr/sub-ratings/run",
    "POST",
    {
      projectId: "LVR-A",
      period: "2026-11",
      reason: "Use dated certificates",
      entries: [
        { subcontractorId: id, quality: 85, safety: 90, compliance: 100 },
      ],
    },
    201,
  );
  assert.equal(result.components.evidence.through, "2026-11-30");
  assert.equal(result.components.progress, 100);
  assert.equal(result.components.evidence.planned, null);
  assert.equal(result.components.evidence.excludedDays, 0);
});
test("monthly batch publishes assessed firms only and never silently rerates", async () => {
  const manager = await login("anil.m");
  const site = await login("kiran.j");
  const run = "ctr/sub-ratings/run",
    stage = "ctr/sub-ratings/assessments";
  const period = "2026-07",
    entry = {
      period,
      projectId: "LVR-A",
      subcontractorId: id,
      quality: 90,
      safety: 95,
      compliance: 100,
    };
  await site(run, "POST", { period }, 403);
  await site(stage, "POST", entry, 403);
  await manager(stage, "POST", { ...entry, safety: 110 }, 422);
  await manager(stage, "POST", entry);
  const staged = await manager(path + "?projectId=LVR-A");
  assert.equal(staged.rows[0].assessments[0].quality, 90);
  assert.equal((await site(path)).rows[0].assessments, undefined);
  const incomplete = await manager(run, "POST", { period }, 201);
  assert.ok(
    incomplete.pending.some(
      (p) => p.subcontractorId === id && p.missing === "progress",
    ),
  );
  assert.ok(
    incomplete.pending.some(
      (p) => p.projectId === "NH44-B" && p.missing === "assessment",
    ),
  );
  assert.equal(incomplete.rows.length, 0);
  await manager(stage, "POST", { ...entry, progress: 80 });
  const result = await manager(run, "POST", { period }, 201);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].projectId, "LVR-A");
  assert.equal(result.rows[0].score, 88.5);
  const again = await manager(run, "POST", { period, projectId: "LVR-A" }, 201);
  assert.equal(again.rows.length, 0);
  assert.ok(again.alreadyRated.some((r) => r.subcontractorId === id));
  assert.ok(again.pending.every((p) => p.projectId === "LVR-A"));
  await manager(stage, "POST", entry, 409);
});

test("six closed calendar months exclude older results and superseded runs", async () => {
  const { recentRatings } =
    await import("../src/server/modules/ctr/ratings.js");
  const records = ["2027-01", "2026-12", "2026-12", "2026-07", "2026-06"].map(
    (period, i) => ({ period, i }),
  );
  assert.deepEqual(recentRatings(records, "2027-01-02"), [
    records[1],
    records[3],
  ]);
});

test("backdated ratings reconcile consecutive D reviews after corrections", async () => {
  const call = await login("anil.m");
  const rate = async (period, score) => {
    const {
      rows: [result],
    } = await call(
      "ctr/sub-ratings/run",
      "POST",
      {
        projectId: "LVR-A",
        period,
        reason: "Checked supporting documents",
        entries: [
          {
            subcontractorId: id,
            progress: score,
            quality: score,
            safety: score,
            compliance: score,
          },
        ],
      },
      201,
    );
    return result.reviewClass;
  };
  const task = () =>
    db
      .prepare("SELECT completed_at FROM ui_work_items WHERE id=?")
      .get("ctr:rating:LVR-A:" + id + ":2025-02");
  assert.equal(await rate("2025-02", 20), false);
  assert.equal(await rate("2025-01", 20), true);
  assert.equal(task().completed_at, null);
  assert.equal(await rate("2025-01", 80), false);
  assert.ok(task().completed_at);
  assert.equal(await rate("2025-01", 20), true);
  assert.equal(task().completed_at, null);
});

test("open NCRs keep reported severity and unclassified references separate", async () => {
  const { groupNcrs } =
    await import("../src/server/modules/ctr/siteRecords.js");
  assert.deepEqual(
    groupNcrs([
      { reference: "NCR-1", severity: "Major" },
      "Beam B14",
      { reference: "NCR-2", severity: "Minor" },
      { reference: "NCR-3", severity: "Major" },
    ]),
    [
      { severity: "Major", references: ["NCR-1", "NCR-3"] },
      { severity: null, references: ["Beam B14"] },
      { severity: "Minor", references: ["NCR-2"] },
    ],
  );
});
