// ERP-014: the India date after midnight, and the daily check of the audit
// chain.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { todayIST } from "../src/shared/today.js";
import { sourceOf } from "../src/client/platform/rates/rateSources.js";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { seedDemo } from "../seeds/demo/index.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { withOps } from "../src/server/modules/ops/index.js";
import { home } from "../src/server/modules/ops/home.js";
import { scheduledAudit } from "../src/server/modules/ops/auditCheck.js";
import { idle } from "../src/server/modules/ops/queue.js";
import { store } from "../src/server/modules/updates/store.js";

// 00:30 on 31 January 2027 in India is still 30 January in UTC.
const lastDay = Date.parse("2027-01-31T00:30:00+05:30");
test("the India date at 00:30 on the last day of a month", (t) => {
  assert.equal(todayIST(lastDay), "2027-01-31");
  assert.equal(todayIST(new Date(lastDay).toISOString()), "2027-01-31");
  assert.equal(todayIST(lastDay + 86400000).slice(0, 7), "2027-02");
  assert.equal(todayIST("2027-01-31"), "2027-01-31");
  t.mock.timers.enable({ apis: ["Date"], now: lastDay });
  assert.equal(todayIST(), "2027-01-31");
  const rate = { sourceKind: "MARKET", validTo: "2027-01-30" };
  assert.deepEqual(sourceOf(rate), sourceOf(rate, "2027-01-31"));
});

test("the audit chain is checked once a day and a break is reported, not repaired", async () => {
  const root = fs.mkdtempSync(join(tmpdir(), "cls-audit-"));
  const db = openDatabase(join(root, "cls.sqlite"));
  try {
    migrateUp(db);
    const config = {
      mode: "test",
      demo: true,
      password: "a".repeat(24) + "A1",
      fileRoot: join(root, "files"),
    };
    seedDemo(db, config);
    let clock = lastDay;
    const deps = withOps({ db, config, clock: () => clock }),
      a = { companyId: "CLS", userId: "scheduler" };
    const run = async () => {
      scheduledAudit(deps, a);
      scheduledAudit(deps, a);
      await idle();
    };
    const checks = () =>
      db
        .prepare("SELECT checked_on,ok FROM core_audit_checks ORDER BY 1")
        .all()
        .map((r) => [r.checked_on, r.ok]);
    const alerts = () =>
      db
        .prepare(
          "SELECT DISTINCT r.role_code role FROM ui_work_items w JOIN iam_assignments r ON r.user_id=w.user_id WHERE w.id LIKE 'ops-audit:%' AND w.completed_at IS NULL AND r.role_code IN ('SUPERADMIN','DIR') ORDER BY 1",
        )
        .all()
        .map((r) => r.role);
    const admin = store(deps, a).person("CLS:super.admin");
    const security = () =>
      Object.fromEntries(
        home(deps, admin, {})
          .groups.find((g) => g.name === "Security")
          .items.map((i) => [i.key, i.lines]),
      );
    await run();
    await run();
    assert.deepEqual(checks(), [["2027-01-31", 1]]);
    assert.deepEqual(alerts(), []);
    assert.deepEqual(security()["Last audit check"], ["2027-01-31"]);
    assert.deepEqual(security()["Audit record check failed"], []);

    const link = () =>
      db.prepare("SELECT * FROM core_audit_chain ORDER BY rowid LIMIT 1").get();
    // The database refuses it since ERP-160: the lock is taken away first.
    db.exec("DROP TRIGGER core_audit_chain_no_update");
    db.prepare(
      "UPDATE core_audit_chain SET previous_hash='changed' WHERE id=?",
    ).run(link().id);
    const broken = link();
    clock += 86400000;
    await run();
    assert.deepEqual(checks(), [
      ["2027-01-31", 1],
      ["2027-02-01", 0],
    ]);
    assert.deepEqual(alerts(), ["DIR", "SUPERADMIN"]);
    assert.deepEqual(security()["Audit record check failed"], ["2027-02-01"]);
    // The broken entry stays as it was found.
    assert.equal(verifyAudit(db, "CLS"), false);
    assert.deepEqual(link(), broken);
  } finally {
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
