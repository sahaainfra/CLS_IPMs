import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, server } from "./helpers/auth.js";
import { shares } from "../src/server/modules/pay/costs.js";
import { service } from "../src/server/modules/pay/service.js";
import { paySignOff } from "../src/client/modules/pay/reports/paySignOff.js";
import { payReport } from "../src/client/modules/pay/reports/payReport.js";
import { identity } from "../src/server/platform/authz/index.js";
import { recordDesignation } from "../src/server/modules/hr/designationHistory.js";
import { withPay } from "../src/server/modules/pay/provision.js";
import { workflow } from "../src/server/platform/workflow/service.js";
async function login(user) {
  const jar = new Map();
  await client(jar)("login", { user, password });
  return async (
    path,
    method = "GET",
    body,
    status = 200,
    key = crypto.randomUUID(),
  ) => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/" + path,
      {
        method,
        headers: {
          cookie: [...jar.values()].join("; "),
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(body),
      },
    );
    const json = await res.json();
    assert.equal(
      res.status,
      status,
      method + " " + path + " " + JSON.stringify(json.error),
    );
    return json.data;
  };
}
test("split each component without losing paise", () => {
  const parts = shares({
    gross: 101,
    employerPf: 11,
    employerEsi: 13,
    employerOther: 1,
    allocation: [{ shareMilli: 600 }, { shareMilli: 400 }],
  });
  assert.deepEqual(
    parts.map((p) => p.gross),
    [61, 40],
  );
  assert.equal(parts[0].cost + parts[1].cost, 126);
});
test("payroll routes reconcile approved runs, enforce scope and record downloads", async () => {
  const get = await login("swathi.g"),
    denied = await login("kiran.j");
  const base = "pay/reports",
    period = "?from=2026-04&to=2026-12";
  const list = await get(base);
  assert.equal(list.reports.length, 21);
  const data = {};
  for (const { key } of list.reports) {
    const path =
      base + "/" + key + (key === "yearly-cost" ? "?fy=2026-27" : period);
    await denied(path, "GET", undefined, 403);
    data[key] = await get(path);
    assert.ok(data[key].columns.length && data[key].totals);
  }
  for (const path of [base, "pay/runs", "pay/home", "pay/wage-register"])
    await denied(path, "GET", undefined, 403);
  await get(base + "/trend?from=2026-13", "GET", undefined, 422);
  await get(base + "/trend?projectId=OTHER", "GET", undefined, 403);
  const total = db
    .prepare(
      "SELECT sum(gross+employer_pf+employer_esi+employer_other) AS n FROM pay_lines l JOIN pay_runs r ON r.id=l.run_id JOIN wf_instances w ON w.doc_id=r.id WHERE w.status='APPROVED' AND r.kind='PAY_RUN'",
    )
    .get().n;
  for (const key of [
    "cost-by-month",
    "yearly-cost",
    "cost-by-designation",
    "cost-by-department",
  ])
    assert.equal(data[key].totals.total, total);
  assert.equal(total, 402300000);
  assert.equal(data["salary-register"].totals.gross, 387450000);
  assert.equal(data["wage-register"].totals.gross, 171450000);
  assert.equal(data.pf.totals.pf, 90 * 120000);
  assert.equal(data.esi.totals.employerEsi, 72 * 30000);
  assert.equal(data.tds.totals.tds, 90 * 50000);
  assert.equal(data["bonus-gratuity"].totals.bonus, 10 * 75000);
  assert.equal(data["cash-pay"].rows.length, 18);
  assert.equal(data["cash-pay"].totals.net, 18 * 4005000);
  assert.ok(data["bank-transfer"].rows.length > 0);
  assert.equal(data.lop.totals.lop, 180);
  assert.equal(data["attendance-vs-pay"].totals.days, 2160);
  assert.equal(data.settlement.totals.settlement, 0);
  assert.equal(data.trend.totals.staff, total);
  assert.equal(data.trend.totals.total, data["cost-by-project"].totals.total);
  assert.equal(data["yearly-cost"].rows[0].months, 9);
  assert.ok(
    data["cost-by-designation"].rows.some(
      (r) => r.name === "Without designation",
    ),
  );
  const runs = await get("pay/runs");
  const run = runs.find((r) => r.status === "APPROVED" && r.kind === "PAY_RUN");
  const detail = await get("pay/runs/" + run.id);
  assert.equal(detail.lines.length, 5);
  const wage = await get("pay/wage-register" + period);
  assert.equal(wage.totals.gross, data.trend.totals.wages);
  const home = await get("pay/home" + period);
  assert.equal(home.summary.year, total);
  const history = await get(
    "workflow/protocol/signoff?docType=PAY_RUN&docId=" + run.id,
  );
  assert.equal(history.generatedBy.name, "Swathi G");
  assert.equal(history.approvedBy[0].by, "Suresh K");
  assert.equal(history.authorisedBy.by, "Ravi S");
  const report = await get(
    base +
      "/salary-register?projectId=" +
      run.projectId +
      "&from=" +
      run.period,
  );
  for (const r of [report, data.trend]) {
    const body = {
      reportKey: "pay-" + r.key,
      period: r.from + " – " + r.to,
      filters: { from: r.from, to: r.to },
      projectId: r.project,
      docType: r.docType,
      docId: r.docId,
      fileName: "pay-" + r.key + "-2026-12-20-" + r.project + ".pdf",
      rowCount: r.rows.length,
    };
    await denied("core/report-signoffs", "POST", body, 403);
    const idempotency = crypto.randomUUID();
    const signed = await get(
      "core/report-signoffs",
      "POST",
      body,
      200,
      idempotency,
    );
    const replay = await get(
      "core/report-signoffs",
      "POST",
      body,
      200,
      idempotency,
    );
    assert.equal(signed.id, replay.id);
    await get(
      "core/report-signoffs",
      "POST",
      { ...body, rowCount: body.rowCount + 1 },
      422,
    );
    assert.equal(
      db
        .prepare(
          "SELECT count(*) n FROM core_report_signoffs WHERE request_key=?",
        )
        .get(idempotency).n,
      1,
    );
    assert.deepEqual(
      signed.signOff.map((s) => s.name),
      r === report ? ["Swathi G", "Suresh K", "Ravi S"] : ["", "", ""],
    );
    assert.ok(signed.signOff.every((s) => s.designation));
  }
  assert.equal(
    (await get(base)).reports.find((r) => r.key === "trend").last.name,
    "Swathi G",
  );
});

test("project-only readers see allocated cost, historic designations and no outside registers", async () => {
  const config = { mode: "test" };
  const deps = { config, db, clock: () => Date.parse("2026-08-12") };
  const user = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='swathi.g'").get(),
  );
  const scoped = { ...user, roles: [{ code: "PAY", projectId: "NH44-B" }] };
  const api = service(deps, scoped, { from: "2026-04", to: "2026-04" });
  assert.ok(api.runs().every((r) => r.projectId === "NH44-B"));
  assert.throws(() => service(deps, scoped, { projectId: "LVR-A" }), {
    status: 403,
  });
  const split = api
    .report("cost-by-month")
    .rows.find((r) => r.name.endsWith("E1001"));
  assert.equal(split.total, 1682000);
  const staff = db.prepare("SELECT * FROM hr_people WHERE code='E1001'").get();
  db.exec("BEGIN");
  try {
    recordDesignation(deps, user, staff.id, staff, "PM");
    const designations = (month) =>
      service(deps, scoped, { from: month }).report("cost-by-designation").rows;
    const previous = designations("2026-07").find(
      (r) => r.name === "Site engineer",
    );
    const current = designations("2026-08").find(
      (r) => r.name === "Site engineer",
    );
    assert.equal(previous.heads, (current?.heads ?? 0) + 1);
  } finally {
    db.exec("ROLLBACK");
  }
});
test("payment release must be independently approved and drafts have no reviewer", async () => {
  const get = await login("swathi.g");
  const request = async (key, month) => {
    const filters = { projectId: "LVR-A", from: month, to: month };
    if (month === "2027-01") filters.runId = "CLS:PAY_RUN:LVR-A:2027-01";
    const r = await get(
      "pay/reports/" + key + "?" + new URLSearchParams(filters),
    );
    const body = {
      reportKey: "pay-" + r.key,
      period: r.from + " – " + r.to,
      filters,
      projectId: r.project,
      docType: r.docType,
      docId: r.docId,
      fileName: "pay-" + r.key + "-2026-12-20-LVR-A.xlsx",
      rowCount: r.rows.length,
    };
    return get("core/report-signoffs", "POST", body);
  };
  const draft = await request("salary-register", "2027-01");
  assert.equal(draft.approved, false);
  assert.equal(draft.signOff[1].name, "");
  const bank = await request("bank-transfer", "2026-12");
  assert.equal(bank.signOff[2].name, "");
  const actor = (login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    );
  const approvals = workflow(withPay({ db, config: { mode: "test" } }));
  let step = approvals.submit(
    actor("swathi.g"),
    {
      docType: "PAY_BANK_RELEASE",
      docId: bank.docId,
      docNo: "RELEASE-1",
      amount: 100,
      projectId: "LVR-A",
    },
    "release",
  );
  for (const login of ["suresh.k", "ravi.s"])
    step = approvals.transition(
      actor(login),
      step.taskId,
      "act",
      { action: "approve" },
      "release-" + login,
    );
  assert.equal(
    (await request("bank-transfer", "2026-12")).signOff[2].name,
    "Ravi S",
  );
});
test("the print adapter converts paise once and retains only applicable signatures", async () => {
  const report = await payReport(
    {
      from: "2026-04",
      to: "2026-12",
      key: "trend",
      columns: [{ key: "value", type: "money" }],
      rows: [{ value: 12345 }],
      totals: { value: 12345 },
    },
    { name: "Swathi G" },
    {},
  );
  assert.equal(report.rows[0].value, 123.45);
  assert.deepEqual(
    report.signOff.map((s) => s.name),
    ["", "", ""],
  );
  assert.deepEqual(
    report.signOff.map((s) => s.designation),
    ["Payroll Officer", "HR Manager", "Director"],
  );
  const history = {
    status: "APPROVED",
    approvedBy: [{ by: "Suresh K", at: new Date() }],
  };
  assert.equal(
    paySignOff({ ...report, runId: "1" }, history)[1].name,
    "Suresh K",
  );
});
test("statements reconcile to approved lines, filter banks and states, and isolate self service", async () => {
  const get = await login("swathi.g"),
    deny = await login("kiran.j");
  const statement = (k) => get("pay/reports/" + k + "?month=2026-12");
  const pf = await statement("pf");
  assert.equal(
    pf.totals.pf,
    db
      .prepare(
        "SELECT sum(json_extract(l.components,'$.pf')) n FROM pay_lines l JOIN pay_runs r ON r.id=l.run_id JOIN wf_instances w ON w.doc_id=r.id AND w.doc_type=r.kind WHERE r.kind='PAY_RUN' AND r.period='2026-12' AND w.status='APPROVED'",
      )
      .get().n,
  );
  assert.ok(
    pf.rows.every(
      (r) => r.due === "2027-01-15" && r.epf + r.eps === r.employerPf,
    ),
  );
  assert.equal(
    (await statement("esi")).rows.filter((r) => r.coverage === "Not covered")
      .length,
    2,
  );
  assert.equal((await statement("tds")).totals.ytd, 4500000);
  assert.equal(
    (await get("pay/reports/pt?month=2026-12&state=TS")).rows.length,
    5,
  );
  const bank = await statement("bank-transfer");
  assert.ok(
    bank.rows.length &&
      bank.rows.every(
        (r) => /^•••• \d{4}$/.test(r.account) && r.ifsc && r.batch,
      ),
  );
  assert.equal(
    bank.subtotals.reduce((n, r) => n + r.net, 0),
    bank.totals.net,
  );
  assert.equal(
    (
      await get(
        "pay/reports/bank-transfer?month=2026-12&bank=" +
          encodeURIComponent(bank.subtotals[0].name),
      )
    ).totals.net,
    bank.subtotals[0].net,
  );
  assert.equal((await statement("cash-pay")).rows.length, 2);
  assert.equal((await statement("lop")).totals.lop, 20);
  assert.equal((await statement("overtime")).totals.hours, 20);
  assert.equal((await get("pay/warnings?month=2026-12"))[1].rows.length, 10);
  const own = await get("pay/my-payslips?month=2026-12&personId=E1001");
  assert.deepEqual(
    own.map((r) => r.code),
    ["E1002"],
  );
  assert.deepEqual(await get("pay/my-payslips?month=2027-01"), []);
  for (const route of ["pay/components", "pay/warnings", "mdm/register"])
    await deny(route, "GET", undefined, 403);
});

test("component writes need a live project, a valid amount and an independent revision", async () => {
  const get = await login("swathi.g"),
    denied = await login("kiran.j");
  for (const path of ["pay/components", "pay/my-payslips", "pay/warnings"]) {
    await get(path + "?projectId=OTHER", "GET", undefined, 403);
    await get(path + "?projectId=bad%20value", "GET", undefined, 422);
  }
  await get("pay/my-payslips?month=2026-13", "GET", undefined, 422);
  const path = "pay/components",
    input = {
      projectId: "LVR-A",
      amount: 10000,
      name: "Travel allowance",
      effectiveOn: "2027-01-01",
    };
  await denied(path, "POST", input, 403);
  await get(path, "POST", { ...input, amount: 0.5 }, 422);
  await get(path, "POST", { ...input, projectId: "OTHER" }, 403);
  const key = crypto.randomUUID();
  const saved = await get(path, "POST", input, 200, key);
  assert.equal(saved.status, "SUBMITTED");
  assert.deepEqual(await get(path, "POST", input, 200, key), saved);
  await get(path, "POST", { ...input, amount: 11000 }, 409, key);
  await get(
    path,
    "POST",
    { ...input, code: saved.code, reason: "Travel revision" },
    409,
  );
  assert.equal(
    (await get(path + "?projectId=LVR-A")).filter((r) => r.code === saved.code)
      .length,
    1,
  );
});
