import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
let session;
const user = () => (session ??= login("srinu.m"));
const path = "plant/reports";
const p = "NH44-B";
const query = (from = "2026-12-01", owner = "all") =>
  "?projectId=" + p + "&from=" + from + "&to=2026-12-31&owner=" + owner;
const read = async (key, ...args) =>
  (await user())(path + "/" + key + query(...args));
const checks = {
  "equipment-register": (r) => assert.equal(r.totals.count, 17),
  "machine-papers": (r) =>
    assert.ok(
      r.rows.some((x) => x.tag === "TP-08" && x.status === "Ended") &&
        r.rows.some((x) => x.status === "Missing"),
    ),
  "by-project-status": (r) => assert.equal(r.totals.machines, 17),
  "daily-shift-log": (r) =>
    assert.deepEqual([r.rows.length, r.totals.hours], [3, 18]),
  "monthly-hours": (r) =>
    assert.deepEqual(
      [r.rows.find((x) => x.tag === "PR-2").days, r.totals.hours],
      [2, 18],
    ),
  "use-idle": (r) =>
    assert.deepEqual([r.totals.idle, r.totals.available], [2, 24]),
  "operator-attendance": (r) =>
    assert.deepEqual([r.totals.shifts, r.totals.days], [3, 3]),
  "diesel-issues": (r) => assert.equal(r.totals.litres, 265.2),
  "tank-book": (r) => assert.equal(r.totals.book, 2014.8),
  "running-idle-limit": (r) =>
    assert.equal(r.rows.find((x) => x.tag === "EX-4").running, 14.2),
  "store-vs-pmv": (r) =>
    assert.deepEqual([r.totals.store, r.totals.pmv], [180, 265.2]),
  "owning-operating-cost": (r) => assert.equal(r.totals.total, 161000),
  "machine-rates": (r) =>
    assert.equal(r.rows.find((x) => x.tag === "EX-4").rate, 1960),
  "hire-bills": (r) =>
    assert.deepEqual([r.totals.total, r.rows[0].status], [9500, "DRAFT"]),
  "hire-vs-own": (r) =>
    assert.deepEqual([r.totals.hired, r.totals.owned], [0, 161000]),
  breakdowns: (r) =>
    assert.deepEqual([r.totals.count, r.totals.breakdown], [3, 2]),
  "service-due": (r) => assert.equal(r.rows[0].day, "2026-12-27"),
  // Nothing is approved here yet, and the held bill waits for its certificate.
  "service-register": (r) => assert.equal(r.totals.count, 0),
  "service-payments": (r) =>
    assert.deepEqual(
      [r.rows[0].number, r.rows[0].missing, r.totals.total],
      ["MSB-0002", "Work certified", 21240],
    ),
};
for (const [key, verify] of Object.entries(checks))
  test("Report rows and totals · " + key, async () => {
    const r = await read(
      key,
      ["machine-rates", "hire-bills"].includes(key) ? "2026-11-01" : undefined,
    );
    assert.equal(r.totals.count, r.rows.length);
    for (const c of r.columns)
      assert.ok(r.rows.every((x) => Object.hasOwn(x, c.key)));
    verify(r);
  });
test("Project, ownership, data permissions and dashboard totals", async () => {
  const api = await user(),
    other = await login("ganesh.p"),
    operator = await login("gopal.k"),
    none = await login("kiran.j");
  const menu = await api(path + query());
  assert.deepEqual(
    [
      menu.reports.length,
      menu.tiles.machines,
      menu.tiles.hours,
      menu.tiles.diesel,
    ],
    [19, 17, 18, 265.2],
  );
  const prices = await read("machine-rates", "2026-11-01", "hired");
  assert.deepEqual(
    prices.rows.map((r) => r.daily).sort((a, b) => a - b),
    [9500, 9800, 10200],
  );
  assert.equal(menu.chart.find((x) => x.label === "Piling rig").hours, 12);
  assert.equal(
    (await read("monthly-hours", undefined, "hired")).totals.hours,
    12,
  );
  assert.equal((await read("monthly-hours", undefined, "own")).totals.hours, 6);
  const restricted = await operator(path + query());
  assert.equal(restricted.tiles.diesel, null);
  for (const { key } of menu.reports) {
    const url = path + "/" + key + query();
    await other(url, "GET", undefined, 403);
    await none(url, "GET", undefined, 403);
    if (!restricted.reports.some((r) => r.key === key))
      await operator(url, "GET", undefined, 403);
  }
  assert.ok(!restricted.reports.some((r) => r.key === "machine-rates"));
  await api(
    path + "/equipment-register" + query("2027-01-01"),
    "GET",
    undefined,
    422,
  );
  await api(
    path + "/equipment-register" + query(undefined, "bad"),
    "GET",
    undefined,
    422,
  );
});
test("Plant downloads recheck source and approvals, use the role chain for registers and log once per download", async () => {
  const api = await user();
  for (const key of ["monthly-hours", "diesel-issues"]) {
    const result = await read(key),
      single = result.single;
    const reportKey = "plant-" + key,
      url = "core/report-signoffs";
    const body = {
      projectId: p,
      reportKey,
      fileName: reportKey + "-2026-12-21-" + p + ".pdf",
      period: "December 2026",
      filters: {
        from: result.from,
        to: result.to,
        owner: result.owner,
        digest: result.digest,
      },
      rowCount: result.rows.length,
      ...single,
    };
    await api(url, "POST", { ...body, rowCount: 0 }, 409);
    await api(
      url,
      "POST",
      { ...body, docType: "PLANT_LOG", docId: "foreign" },
      403,
    );
    const request = crypto.randomUUID(),
      doc = await api(url, "POST", body, 200, request);
    assert.equal(doc.id, (await api(url, "POST", body, 200, request)).id);
    assert.equal(
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM core_report_signoffs WHERE request_key=?",
        )
        .get(request).n,
      1,
    );
    assert.deepEqual(
      doc.signOff.map((s) => s.designation),
      ["Plant & Machinery Supervisor", "Plant & Equipment Manager", "Director"],
    );
    if (single) assert.ok(doc.approved && doc.signOff.every((s) => s.name));
    else assert.ok(doc.signOff.every((s) => !s.name));
  }
});
