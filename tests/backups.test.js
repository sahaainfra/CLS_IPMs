import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import {
  mkdtempDisposableSync,
  writeFileSync,
  readFileSync,
  appendFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, deps, actor, login } from "./helpers/catchup.js";
import { withOps } from "../src/server/modules/ops/index.js";
import { verifyArchive } from "../src/server/modules/ops/archive.js";
import {
  list,
  scheduledBackups,
  runBackup,
  setLocation,
  verify,
} from "../src/server/modules/ops/backups.js";
const it = () => actor("it.admin");
test("monthly compulsory, immediate alert and escalation next morning, defaults and protected settings", async () => {
  let clock = "2026-12-01T03:00:00+05:30";
  const d = withOps({ ...deps, clock: () => Date.parse(clock) }),
    s = { companyId: "CLS", userId: "scheduler" };
  const alerts = () =>
    db
      .prepare(
        "SELECT user_id FROM ui_work_items WHERE id LIKE 'ops-month:%' AND completed_at IS NULL",
      )
      .all()
      .map((x) => x.user_id);
  scheduledBackups(d, s);
  assert.deepEqual(alerts(), ["CLS:it.admin"]);
  clock = "2026-12-02T09:00:00+05:30";
  scheduledBackups(d, s);
  scheduledBackups(d, s);
  assert.equal(alerts().length, 3);
  assert.equal(list(d, it()).schedule.daily, false);
  const send = await login("it.admin");
  await send(
    "ops/backups/schedule",
    "POST",
    { code: "ops.opt.monthly", value: false },
    422,
  );
  const r = await send("ops/backups/schedule", "POST", {
    code: "ops.backup.weekly_keep",
    value: 6,
  });
  assert.equal(list(d, it()).schedule.params.weekly_keep, 8);
  await (
    await login("ravi.s")
  )("workflow/tasks/" + r.taskId + "/act", "POST", { action: "approve" });
  assert.equal(list(d, it()).schedule.params.weekly_keep, 6);
});
test("database and file manifest, dual volume encryption, authorised restore and tamper detection", async () => {
  using root = mkdtempDisposableSync(join(tmpdir(), "cls-test-"));
  using remote = mkdtempDisposableSync("/dev/shm/cls-ops-");
  const d = withOps({
    ...deps,
    config: {
      ...deps.config,
      backupKeyFile: join(root.path, "key"),
      fileRoot: join(root.path, "files"),
      backupRoot: join(root.path, "backup"),
      backupTargets: { same: root.path, second: remote.path },
    },
  });
  writeFileSync(d.config.backupKeyFile, randomBytes(32), { mode: 0o600 });
  assert.throws(
    () => setLocation(d, it(), { target: "same" }),
    /separate volume/,
  );
  setLocation(d, it(), { target: "second" });
  writeFileSync(join(d.config.fileRoot, "doc.original"), "confidential sample");
  const key = randomUUID(),
    result = runBackup(
      d,
      it(),
      "Monthly recovery",
      key,
      "monthly",
      list(d, it()).warning.slice(0, 7),
    );
  assert.equal(result.state, "Verified", result.error);
  assert.equal(list(d, it()).warning, null);
  const r = db.prepare("SELECT * FROM ops_backups WHERE id=?").get(result.id);
  const manifest = verifyArchive(d, r);
  assert.equal(manifest.fileCount, 1);
  assert.ok(manifest.rows.iam_users >= 31);
  assert.equal(manifest.parts[1].sha256.length, 64);
  const file = join(remote.path, r.id + ".cls");
  assert.ok(!readFileSync(file).includes("confidential sample"));
  const { request, consume } =
    await import("../src/server/modules/ops/backups.js");
  const { workflow } =
    await import("../src/server/platform/workflow/service.js");
  const { atomic } = await import("../src/server/modules/updates/store.js");
  const submit = (op) =>
    atomic(db, () =>
      request(d, it(), r.id, { reason: "Quarterly drill" }, randomUUID(), op),
    );
  const approve = (user, p) =>
    workflow(d).transition(
      actor(user),
      p.taskId,
      "act",
      { action: "approve" },
      randomUUID(),
    );
  const req = submit("OPS_RESTORE"),
    restore = () => atomic(db, () => consume(d, it(), req.id));
  assert.throws(restore, /approval/);
  const next = approve("super.admin", req);
  assert.throws(restore, /approval/);
  approve("ravi.s", next);
  assert.equal(restore().state, "Verified");
  assert.equal(list(d, it()).tested, true);
  assert.throws(restore, /approval/);
  const download = submit("OPS_DOWNLOAD");
  approve("super.admin", download);
  const use = () => atomic(db, () => consume(d, it(), download.id, r.id));
  assert.ok(use().file.endsWith(".cls"));
  assert.throws(use, /approval/);
  appendFileSync(file, "tamper");
  assert.equal(verify(d, it(), r.id).state, "Failed");
  assert.ok(list(d, it()).warning);
});
