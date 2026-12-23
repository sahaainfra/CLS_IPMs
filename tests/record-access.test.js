import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login } from "./helpers/catchup.js";
import { can } from "../src/server/platform/authz/index.js";
import { service } from "../src/server/modules/pay/service.js";
import { readPayroll } from "../src/server/modules/pay/index.js";
import { chains } from "../src/server/platform/workflow/chains.js";

const projectId = "LVR-A",
  other = "NH44-B",
  denied = { status: 403 };
const salaryRoles = ["DIR", "PD", "CFO", "HRMGR", "PAY", "ACCMGR", "PM"];
const as = (code, p = projectId) => ({
  ...actor("swathi.g"),
  roles: [{ code, projectId: p }],
});
test("Every role gets only its authorised salary scope and payroll reviewers retain access", () => {
  for (const { id } of db.prepare("SELECT id FROM iam_roles").all()) {
    const user = as(id),
      granted = salaryRoles.includes(id);
    for (const key of ["pay.salary.view", "pay.run.view", "pay.payroll.view"])
      assert.equal(
        can(user, key, { projectId }),
        granted && !(key === "pay.payroll.view" && id === "ACCMGR"),
        id + key,
      );
    const open = () => service(deps, user, { month: "2026-12" });
    if (!granted) {
      assert.throws(open, denied);
      continue;
    }
    const api = open(),
      runs = api.runs();
    assert.ok(runs.length && runs.every((r) => r.projectId === projectId));
    const line = api.runs(runs[0].id).lines[0];
    assert.ok(Number.isInteger(line.gross));
    for (const key of ["bank", "bankName", "tail", "ifsc", "batch"])
      assert.ok(!(key in line));
    assert.ok(api.report("salary-register").rows.length);
    assert.throws(() => service(deps, user, { projectId: other }), denied);
  }
  for (const chain of ["HR_PAY", "PAY_REVIEW"])
    assert.deepEqual(
      chains[chain].map((s) => s.role),
      ["HRMGR", "DIR"],
    );
  for (const role of ["PM", "PD"])
    assert.throws(() => service(deps, as(role, null)), denied);
});
test("Project manager has a read-only salary register and cannot request another project or a bank file", async () => {
  const pm = await login("ramesh.p");
  const runs = await pm("pay/runs");
  assert.ok(runs.length && runs.every((r) => r.projectId === projectId));
  const list = await pm("pay/reports");
  assert.deepEqual(list.formats, []);
  assert.deepEqual(
    list.reports.map((r) => r.key),
    ["salary-register"],
  );
  assert.ok(
    (await pm("pay/reports/salary-register?month=2026-12")).rows.length,
  );
  for (const url of [
    "pay/runs?projectId=" + other,
    "pay/reports/bank-transfer",
    "pay/reports/tds",
    "pay/no-bank",
    "pay/pages/compliance",
  ])
    await pm(url, "GET", undefined, 403);
  assert.throws(() => readPayroll(deps, as("PM", null), {}), denied);
});
