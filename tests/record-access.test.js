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

import { readEvents } from "../src/server/platform/events/routes.js";
import { withPay } from "../src/server/modules/pay/index.js";
import { withHr } from "../src/server/modules/hr/index.js";
test("Events resolve individual records before paging, including payroll approvals", async () => {
  const name = "workflow.PAY_RUN.approve",
    path = "core/events?projectId=LVR-A&name=" + name;
  for (const user of ["suresh.k", "ravi.s"]) {
    const get = await login(user);
    const rows = await get(path);
    assert.ok(rows.length > 1, user);
    const a = await get(path + "&size=1"),
      b = await get(path + "&size=1&page=2");
    assert.deepEqual([a[0], b[0]], rows.slice(0, 2));
    await get(path + "&size=101", "GET", undefined, 422);
  }
  const sk = await login("raju.k");
  assert.deepEqual(await sk(path), []);
  const app = withPay(withHr(deps));
  const page = readEvents(app, actor("raju.k"), "/core/events", {
    projectId,
    size: "100",
  });
  assert.equal(page.page.size, 100);
  assert.ok(
    !page.data.some(
      ({ payload: p }) =>
        /^(HR_|PAY_)/.test(p.docType) || p.amountPaise !== undefined,
    ),
  );
  const outsider = as("DIR", other);
  assert.throws(
    () => readEvents(app, outsider, "/core/events", { projectId }),
    denied,
  );
  const all = readEvents(app, outsider, "/core/events", { name });
  assert.ok(
    all.data.every(
      (x) =>
        db
          .prepare("SELECT project_id FROM wf_instances WHERE id=?")
          .get(x.payload.instance_id).project_id === other,
    ),
  );
  const instance = db
    .prepare(
      "SELECT id FROM wf_instances WHERE doc_type='PAY_RUN' AND project_id=? LIMIT 1",
    )
    .get(projectId);
  const blocked = {
    ...app,
    workflowResolvers: {
      ...app.workflowResolvers,
      PAY_RUN: {
        canView: (_a, id) =>
          id !==
          db
            .prepare("SELECT doc_id FROM wf_instances WHERE id=?")
            .get(instance.id).doc_id,
      },
    },
  };
  const restricted = readEvents(blocked, actor("ravi.s"), "/core/events", {
    name,
    projectId,
  });
  assert.ok(
    restricted.data.length &&
      restricted.data.every((x) => x.payload.instance_id !== instance.id),
  );
});

import baseline from "../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
import { createApp } from "../src/server/app.js";

// Use the mounted API, after authentication, with one role at a time. Watch the
// real permission checks without changing their answers. Session-only handlers
// still require a cookie and validation may reject missing record IDs first.
test("Every registered GET checks a baseline grant before returning data", async (t) => {
  await import("../scripts/permission-audit.mjs");
  const app = createApp({
    ...deps,
    config: { ...deps.config, origin: "https://cls.example" },
  });
  const router = app.router.stack.find((x) => x.handle.stack)?.handle;
  const routes = router.stack.map((x) => x.route).filter((r) => r?.methods.get);
  assert.ok(routes.length > 300);
  const keys = new Set(),
    violations = new Set();
  for (const [key, roles] of Object.entries(baseline)) {
    t.after(() => {
      delete roles.includes;
    });
    Object.defineProperty(roles, "includes", {
      configurable: true,
      value: function (...args) {
        keys.add(key);
        return Array.prototype.includes.apply(this, args);
      },
    });
  }
  const roles = db
    .prepare("SELECT id FROM iam_roles")
    .all()
    .map((r) => r.id);
  const users = ["no-grants", ...roles].map((code) => {
    const a = as(code);
    a.permissions = Object.keys(baseline).filter((k) =>
      baseline[k].some((r) => r === code),
    );
    return a;
  });
  for (const route of routes) {
    const path = route.path;
    const params = Object.fromEntries(
      [...path.matchAll(/:(\w+)/g)].map(([, key]) => [key, "first"]),
    );
    for (const user of users) {
      keys.clear();
      const req = {
        actor: user,
        params,
        method: "GET",
        query: { projectId },
        headers: {},
        get: () => undefined,
        path,
        ip: "127.0.0.1",
      };
      let status = 200,
        answered = false;
      const res = {
        set() {
          return this;
        },
        status(n) {
          status = n;
          return this;
        },
        json() {
          answered = true;
        },
        send() {
          answered = true;
        },
        end() {
          answered = true;
        },
        type() {
          return this;
        },
        attachment() {
          return this;
        },
        setHeader() {},
      };
      try {
        await route.stack.at(-1).handle(req, res, (e) => {
          if (e) throw e;
        });
      } catch (e) {
        if ([400, 401, 403, 404, 409, 422, 423, 429].includes(e.status))
          continue;
        violations.add(path + " " + e.message.slice(0, 72));
        break;
      }
      if (status >= 400) continue;
      if (
        !answered ||
        (path !== "/health" &&
          ![...keys].some((k) => user.permissions.includes(k)))
      ) {
        violations.add(
          path + " " + user.roles[0].code + " " + [...keys].join(","),
        );
        break;
      }
    }
  }
  assert.deepEqual([...violations], []);
});

import { board } from "../src/server/modules/updates/close.js";
import { withUpdates } from "../src/server/modules/updates/index.js";
test("Close board retains payroll figures only for salary readers", () => {
  const d = withUpdates({
    ...deps,
    clock: () => Date.parse("2027-01-01T06:00:00Z"),
  });
  const read = (role) =>
    board(d, as(role), { period: "2026-12", projectId }).rows.find(
      (r) => r.module === "pay",
    ).checks;
  assert.ok(read("ACCMGR").payrollPaise > 0);
  const account = read("ACC");
  assert.ok(!("payrollPaise" in account) && !("statutoryPaise" in account));
  assert.ok(read("DIR").payrollPaise > 0);
});
