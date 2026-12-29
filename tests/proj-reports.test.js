import assert from "node:assert/strict";
import test from "node:test";
import { login, db } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
test("Project reports enforce scope, reconcile amounts and validate downloads against live data", async () => {
  advance(Date.parse("2026-12-18T06:00Z") - clock());
  const get = await login("sravani.t"),
    site = await login("kiran.j"),
    deny = await login("swathi.g");
  const a = "LVR-A",
    b = "NH44-B",
    read = (key, id = "all") => get("proj/reports/" + key + "?projectId=" + id);
  const menu = await get("proj/reports");
  assert.equal(menu.reports.length, 27);
  assert.equal(new Set(menu.reports.map((r) => r.group)).size, 7);
  const docs = {};
  for (const { key } of menu.reports) {
    const d = (docs[key] = await read(key));
    assert.equal(d.totals.count, d.rows.length, key);
    assert.ok(d.columns.length > 1);
    assert.ok(
      d.rows.every((r) => d.columns.every((c) => Object.hasOwn(r, c.key))),
      key,
    );
    assert.equal(
      d.chain,
      [
        "advances-and-recovery",
        "retention-and-defects-period",
        "money-in-and-out",
        "payments-received",
        "withheld-and-released",
        "billing-basis-by-part",
        "stage-wise-payment-schedule",
        "claimable-and-claimed",
      ].includes(key)
        ? "projmoney"
        : "project",
    );
  }
  assert.ok(
    docs["project-data-sheet"].rows.some(
      (r) => r.value === "Rupees One Hundred Forty-Eight Crore only",
    ),
  );
  const comparison = docs["contract-summary"];
  assert.deepEqual(
    comparison.columns.slice(1).map((c) => c.label),
    [a, b],
  );
  assert.ok(
    comparison.rows.some(
      (r) =>
        r.value0 === "₹148,00,00,000.00" && r.value1 === "₹86,00,00,000.00",
    ),
  );
  const adv = (await read("advances-and-recovery", a)).totals;
  assert.equal(adv.paidPaise - adv.recoveredPaise, 2250000000);
  assert.equal(adv.remainingPaise, 2250000000);
  const bank = (await get("ctr/bank-guarantees?projectId=" + b)).rows;
  const guarantee = (await read("guarantees-and-expiry", b)).rows[0];
  assert.equal(
    bank.find((r) => r.number === guarantee.name).amount_paise,
    guarantee.amountPaise,
  );
  assert.equal(
    (await read("payments-received", b)).totals.receivedPaise,
    21400000000,
  );
  assert.equal(
    (
      await get(
        "proj/reports/money-in-and-out?projectId=NH44-B&from=2026-11-01&to=2026-11-30",
      )
    ).rows.length,
    0,
  );
  await get("proj/reports/key-dates?from=bad", "GET", undefined, 422);
  await get(
    "proj/reports/boq-with-wbs-codes?version=bad",
    "GET",
    undefined,
    422,
  );
  assert.deepEqual(
    [guarantee.amountPaise, guarantee.daysToExpiry, guarantee.warning],
    [2580000000, 286, "Ends before completion (92 days)"],
  );
  const defects = (await read("dlp-register", b)).rows;
  assert.ok(defects.some((r) => r.months === 48 && r.end === "2031-12-31"));
  assert.ok(
    defects.some((r) => r.months === 12 && r.startsFrom === "Handover"),
  );
  const eot = (await read("completion-time-and-extensions", a)).rows[0];
  assert.deepEqual(
    [eot.daysLeft, eot.askedDays, eot.approval],
    [286, 92, "SUBMITTED"],
  );
  assert.match(eot.reason, /^EOT:/);
  // SPS-14 withheld it (ERP-130), so nothing more is to be withheld.
  const late = (await read("withheld-and-released", b)).rows.find(
    (r) => r.code === "M-04",
  );
  assert.deepEqual([late.withheldPaise, late.toWithholdPaise], [860000000, 0]);
  assert.equal((await read("milestones-register", b)).rows.length, 7);
  assert.equal((await read("milestone-achievement", b)).micro.length, 3);
  assert.ok(
    docs["stage-wise-payment-schedule"].rows.some(
      (r) => r.amountPaise === 888000000,
    ),
  );
  assert.equal(
    (await read("claimable-and-claimed", b)).totals.claimablePaise,
    4902000000,
  );
  const boq = await read("boq-with-wbs-codes", a);
  assert.equal(
    boq.rows
      .filter((r) => r.wbs?.startsWith("LVR-A.06.003."))
      .reduce((sum, row) => sum + row.amountPaise, 0),
    580800000,
  );
  assert.equal(
    boq.rows.find((r) => r.wbs === "LVR-A.03.004").amountPaise,
    12398507840,
  );
  assert.equal(
    (await read("abstract-by-wbs-section", a)).totals.amountPaise,
    boq.totals.amountPaise,
  );
  const pack = await read("commercial-baseline-summary", a);
  assert.equal(
    (await get("proj/baseline-packs/" + pack.single.docId + "/print")).digest,
    pack.digest,
  );
  for (const path of ["", "/history", "/print"])
    assert.ok(await get("proj/projects/" + a + path));
  await deny("proj/reports", "GET", undefined, 403);
  await site(
    "proj/reports/advances-and-recovery?projectId=" + a,
    "GET",
    undefined,
    403,
  );
  await site("proj/reports/key-dates?projectId=" + b, "GET", undefined, 403);
  assert.ok(
    !(await site("proj/reports")).reports.some(
      (r) => r.key === "advances-and-recovery",
    ),
  );
  for (const d of [
    pack,
    docs["contract-summary"],
    boq,
    docs["payment-milestones"],
  ]) {
    const body = {
      reportKey: d.key,
      projectId: d.projectId,
      period: "2026-12",
      filters: { digest: d.digest },
      fileName: d.key + "-2026-12-" + d.projectId + ".pdf",
      rowCount: d.rows.length,
      ...d.single,
    };
    const sign = await get("core/report-signoffs", "POST", body);
    assert.equal(sign.signOff.length, 3);
    if (d.single) assert.ok(sign.signOff[0].name);
    else assert.ok(sign.signOff.every((r) => !r.name));
    await get("core/report-signoffs", "POST", { ...body, rowCount: 500 }, 409);
    assert.equal(
      db
        .prepare("SELECT module FROM ui_dashboard_downloads WHERE id=?")
        .get(sign.id).module,
      "proj",
    );
  }
  const ms = (await get("proj/projects/NH44-B/milestones")).rows.find(
    (r) => r.code === "M-13",
  );
  await get("proj/milestones/" + ms.id, "PATCH", {
    projectId: b,
    version: ms.version,
    paysPct: 12.5,
  });
  const pay = await read("payment-milestones", b);
  const planning = await get("plan/milestones?projectId=" + b);
  assert.equal(
    planning.rows.find((r) => r.code === "M-13").payment,
    10750000000,
  );
  assert.equal(
    db
      .prepare(
        "SELECT amount_paise FROM ctr_milestones WHERE project_id=? AND code=?",
      )
      .get(b, "M-13").amount_paise,
    1075000000,
  );
  assert.equal(pay.rows.find((r) => r.code === "M-13").paysPaise, 10750000000);
  assert.equal(
    pay.totals.paysPaise,
    pay.rows.reduce((n, r) => n + r.paysPaise, 0),
  );
});
