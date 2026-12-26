import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { db, deps, actor, login as signIn } from "./helpers/catchup.js";
import { withOps } from "../src/server/modules/ops/index.js";
import {
  runBackup,
  scheduledBackups,
  setLocation,
  list,
} from "../src/server/modules/ops/backups.js";
import {
  collect,
  ensureSchedules,
  historyOf,
  idle,
  overview,
  projectWarnings,
  scheduledProjects,
} from "../src/server/modules/ops/projectBackups.js";
import { locations, unpack } from "../src/server/modules/ops/archive.js";
import {
  buildDatabase,
  inspectDatabase,
  tablesOf,
  unmapped,
} from "../src/server/modules/ops/projectPack.js";
import { registers, lastFour } from "../src/server/modules/ops/projectCopy.js";
import {
  readable,
  scope,
  scopeOf,
} from "../src/server/modules/ops/projectScope.js";

const root = fs.mkdtempSync(join(tmpdir(), "cls-packs-")),
  remote = fs.mkdtempSync("/dev/shm/cls-packs-");
after(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(remote, { recursive: true, force: true });
});
let clock = Date.parse("2026-12-24T10:00:00+05:30");
const config = {
  ...deps.config,
  backupKeyFile: join(root, "key"),
  fileRoot: join(root, "files"),
  backupRoot: join(root, "backup"),
  backupTargets: { second: remote },
};
fs.writeFileSync(config.backupKeyFile, randomBytes(32), { mode: 0o600 });
fs.mkdirSync(config.fileRoot);
// The server of the helper and the service share these settings.
Object.assign(deps.config, config);
const d = withOps({ ...deps, clock: () => clock }),
  it = () => actor("it.admin"),
  scheduler = { companyId: "CLS", userId: "scheduler" };
setLocation(d, it(), { target: "second" });
for (const { id } of db.prepare("SELECT id FROM core_files").all())
  fs.writeFileSync(join(config.fileRoot, id + ".original"), "file " + id);
const row = (id) =>
  db.prepare("SELECT * FROM ops_project_backups WHERE id=?").get(id);
const packs = (code) =>
  db
    .prepare(
      "SELECT * FROM ops_project_backups WHERE project_id=? ORDER BY created_at,rowid",
    )
    .all(code);
// Service calls over HTTP need the settings of the running server.
const { server, messages } = await import("./helpers/auth.js");
const { createApp } = await import("../src/server/app.js");
// Building the masked registers blocks this fixture beyond the default idle
// interval. Keep its local connections live through the next approval request.
server.keepAliveTimeout = 60000;
server.removeAllListeners("request");
server.on(
  "request",
  createApp({
    db,
    config: { ...config, origin: "https://cls.example", key: undefined },
    clock: () => clock,
    deliver: (m) => messages.push(m),
  }),
);
// One sign-in per person until the test clock moves.
const sessions = new Map();
async function login(user) {
  const key = user + clock;
  if (!sessions.has(key)) sessions.set(key, await signIn(user));
  return sessions.get(key);
}

test("every table is mapped and a new table is noticed", () => {
  const tables = tablesOf(db);
  assert.deepEqual(unmapped(tables), []);
  assert.deepEqual(
    Object.keys(scope).filter((t) => !tables[t]),
    [],
  );
  for (const [t, rule] of Object.entries(scope))
    if (rule.kind === "child") {
      assert.ok(tables[rule.parent], t);
      assert.ok(tables[t].includes(rule.on), t);
    }
  assert.equal(scopeOf("new_table", ["id", "name"]), null);
  assert.equal(scopeOf("new_table", ["id", "project_id"]).kind, "project");
});

test("Lakeview pack holds its rows and files, no other project and nothing secret", async () => {
  const send = await login("it.admin");
  const answer = await send("ops/project-backups/LVR-A/run", "POST", {});
  assert.equal(answer.state, "Running");
  await idle();
  const pack = row(answer.packs[0].id);
  assert.equal(pack.state, "Verified", pack.failure);
  assert.ok(!packs("NH44-B").length);
  const summary = JSON.parse(pack.summary);
  assert.equal(
    summary.migration,
    db.prepare("SELECT max(id) id FROM core_migrations").get().id,
  );
  const paths = locations(d, pack.target, pack.id, "LVR-A");
  assert.ok(
    paths.every((p) => p.includes("/projects/LVR-A/") && fs.existsSync(p)),
  );
  unpack(d, pack, paths[1], (folder, m) => {
    assert.equal(m.project, "LVR-A");
    assert.deepEqual(m.incomplete, []);
    const ids = db
      .prepare("SELECT id FROM core_files WHERE project_id='LVR-A'")
      .all()
      .map((r) => "files/" + r.id + ".original");
    assert.ok(ids.length);
    assert.deepEqual(
      m.parts
        .slice(1)
        .map((p) => p.name)
        .sort(),
      ids.sort(),
    );
    const copy = new DatabaseSync(join(folder, "database.sqlite"), {
      readOnly: true,
    });
    try {
      const count = (where) => [
        copy.prepare("SELECT count(*) n FROM " + where).get().n,
        db
          .prepare(
            "SELECT count(*) n FROM " +
              where +
              (where.includes("WHERE") ? " AND" : " WHERE") +
              " project_id='LVR-A'",
          )
          .get().n,
      ];
      for (const t of [
        "proj_wbs",
        "bud_lines",
        "hr_people",
        "est_items",
        "plan_activities",
      ]) {
        const [a, b] = count(t);
        assert.ok(a);
        assert.equal(a, b, t);
      }
      for (const [t, columns] of Object.entries(tablesOf(copy))) {
        const rule = scopeOf(t, columns),
          n = (w) =>
            copy.prepare('SELECT count(*) n FROM "' + t + '" WHERE ' + w).get()
              .n;
        if (rule.kind === "secret") assert.equal(n("1"), 0, t);
        if (columns.includes("project_id") && rule.kind !== "shared")
          assert.equal(n("project_id='NH44-B'"), 0, t);
      }
      const user = copy
        .prepare("SELECT * FROM iam_users WHERE name<>'' LIMIT 1")
        .get();
      assert.equal(user.password_hash, "");
      assert.equal(user.mobile, null);
      assert.equal(user.email, null);
    } finally {
      copy.close();
    }
    const bytes = fs.readFileSync(join(folder, "database.sqlite"));
    for (const { password_hash } of db
      .prepare("SELECT password_hash FROM iam_users")
      .all())
      assert.ok(!bytes.includes(password_hash));
  });
  // A row of the other project is caught by the check itself.
  const snapshot = join(root, "probe.sqlite"),
    probe = join(root, "probe-lvr.sqlite");
  db.prepare("VACUUM INTO ?").run(snapshot);
  buildDatabase(snapshot, probe, "LVR-A");
  inspectDatabase(probe, "LVR-A");
  const wrong = new DatabaseSync(probe);
  wrong.exec(
    "PRAGMA foreign_keys=OFF; UPDATE proj_wbs SET project_id='NH44-B' WHERE id=(SELECT id FROM proj_wbs LIMIT 1)",
  );
  wrong.close();
  assert.throws(() => inspectDatabase(probe, "LVR-A"), /another project/);
});

test("an unmapped table or a missing file marks the pack Incomplete and tells the IT admin", async () => {
  const send = await login("it.admin");
  const id = db
      .prepare("SELECT id FROM core_files WHERE project_id='LVR-A' LIMIT 1")
      .get().id,
    path = join(config.fileRoot, id + ".original");
  fs.renameSync(path, path + ".away");
  db.exec("CREATE TABLE zz_unmapped(id TEXT PRIMARY KEY)");
  try {
    const {
      packs: [p],
    } = await send("ops/project-backups/LVR-A/run", "POST", {});
    await idle();
    const r = row(p.id);
    assert.equal(r.state, "Incomplete");
    assert.match(r.failure, /zz_unmapped/);
    assert.match(r.failure, /File missing/);
  } finally {
    db.exec("DROP TABLE zz_unmapped");
    fs.renameSync(path + ".away", path);
  }
  const alerts = () =>
    db
      .prepare(
        "SELECT user_id FROM ui_work_items WHERE id LIKE 'ops-pack:LVR-A:%' AND completed_at IS NULL",
      )
      .all()
      .map((r) => r.user_id);
  assert.deepEqual(alerts(), ["CLS:it.admin"]);
  await send("ops/project-backups/LVR-A/run", "POST", {});
  await idle();
  assert.deepEqual(alerts(), []);
});

test("a changed pack file is caught, and a pack left Running after a restart is Failed", async () => {
  const send = await login("ravi.s");
  const pack = packs("LVR-A").findLast((r) => r.state === "Verified");
  const [, second] = locations(d, pack.target, pack.id, "LVR-A"),
    good = fs.readFileSync(second);
  fs.appendFileSync(second, "tamper");
  await send("ops/project-backups/packs/" + pack.id + "/verify", "POST", {});
  await idle();
  assert.equal(row(pack.id).state, "Failed");
  fs.writeFileSync(second, good);
  await send("ops/project-backups/packs/" + pack.id + "/verify", "POST", {});
  await idle();
  assert.equal(row(pack.id).state, "Verified");
  db.prepare(
    "UPDATE ops_project_backups SET state='Running',bytes=NULL WHERE id=?",
  ).run(pack.id);
  scheduledProjects(d, scheduler, () => {});
  assert.equal(row(pack.id).state, "Failed");
  assert.match(row(pack.id).failure, /restarted/);
  await idle();
});

test("scheduled packs share the company snapshot, retention keeps the counts and Keep for ever", async () => {
  ensureSchedules(d, scheduler);
  const rows = db
    .prepare("SELECT * FROM ops_project_backup_schedules ORDER BY project_id")
    .all();
  assert.deepEqual(
    rows.map((r) => [
      r.project_id,
      r.monthly,
      r.monthly_day,
      r.weekly,
      r.weekly_day,
    ]),
    [
      ["LVR-A", 1, 1, 1, 0],
      ["NH44-B", 1, 1, 1, 0],
    ],
  );
  db.exec("UPDATE ops_project_backup_schedules SET weekly_keep=2");
  const tick = async () => {
    scheduledProjects(d, scheduler, (keep) =>
      scheduledBackups(d, scheduler, keep || undefined),
    );
    await idle();
  };
  const weekly = () =>
    packs("NH44-B").filter(
      (r) => r.cadence === "weekly" && r.state === "Verified",
    );
  await tick();
  const n = weekly().length;
  assert.ok(n >= 1);
  assert.equal(
    new Set(
      packs("NH44-B")
        .filter((r) => r.cadence !== "manual")
        .map((r) => r.run_id),
    ).size,
    1,
  );
  await tick();
  assert.equal(weekly().length, n);
  const kept = weekly()[0];
  const send = await login("it.admin");
  await send("ops/project-backups/packs/" + kept.id + "/keep", "POST", {});
  for (let i = 0; i < 3; i++) {
    clock += 7 * 86400000;
    await tick();
  }
  assert.equal(weekly().length, n + 3);
  const left = weekly().filter((r) => !r.purged_at);
  assert.equal(left.length, 3);
  assert.equal(left[0].id, kept.id);
  const gone = weekly().find((r) => r.purged_at);
  assert.ok(
    locations(d, gone.target, gone.id, "NH44-B").every(
      (p) => !fs.existsSync(p),
    ),
  );
  assert.ok(
    locations(d, kept.target, kept.id, "NH44-B").every((p) => fs.existsSync(p)),
  );
  // Nothing unlocked is left behind.
  assert.deepEqual(fs.readdirSync(join(config.backupRoot, "work")), []);
  assert.equal(list(d, it()).warning, null);
});

test("a missed monthly pack alerts the IT admin, Super Admin and Director next morning", async () => {
  const old = config.backupKeyFile;
  d.config.backupKeyFile = join(root, "missing");
  clock = Date.parse("2027-02-01T03:00:00+05:30");
  const users = () =>
    db
      .prepare(
        "SELECT user_id FROM ui_work_items WHERE id LIKE 'ops-pack-month:LVR-A:%' AND completed_at IS NULL ORDER BY user_id",
      )
      .all()
      .map((r) => r.user_id);
  scheduledProjects(d, scheduler, () => {});
  await idle();
  assert.equal(packs("LVR-A").at(-1).state, "Failed");
  assert.deepEqual(users(), []);
  assert.deepEqual(projectWarnings(d, it()), []);
  clock = Date.parse("2027-02-02T09:00:00+05:30");
  scheduledProjects(d, scheduler, () => {});
  assert.deepEqual(users(), ["CLS:it.admin", "CLS:ravi.s", "CLS:super.admin"]);
  assert.equal(projectWarnings(d, it()).length, 2);
  d.config.backupKeyFile = old;
  const send = await login("it.admin");
  await send("ops/project-backups/run-all", "POST", {});
  await idle();
  assert.equal(packs("LVR-A").at(-1).cadence, "monthly");
  assert.deepEqual(projectWarnings(d, it()), []);
  scheduledProjects(d, scheduler, () => {});
  assert.deepEqual(users(), []);
});

const act = async (user, taskId, status = 200) =>
  (await login(user))(
    "workflow/tasks/" + taskId + "/act",
    "POST",
    { action: "approve" },
    status,
  );
function unzip(b) {
  const out = {};
  let at = b.readUInt32LE(b.length - 6);
  for (let n = b.readUInt16LE(b.length - 12); n--;) {
    const method = b.readUInt16LE(at + 10),
      packed = b.readUInt32LE(at + 20),
      len = b.readUInt16LE(at + 28),
      local = b.readUInt32LE(at + 42),
      name = b.toString("utf8", at + 46, at + 46 + len),
      start =
        local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28),
      body = b.subarray(start, start + packed);
    out[name] = method ? inflateRawSync(body) : body;
    at += 46 + len + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return out;
}
test("the readable copy needs both approvals, is masked and can be taken once in 24 hours", async () => {
  const send = await login("it.admin"),
    pack = packs("LVR-A").findLast((r) => r.state === "Verified"),
    path = "ops/project-backups/packs/" + pack.id;
  await send(path + "/download-request", "POST", { copy: "readable" }, 422);
  await send(
    path + "/download-request",
    "POST",
    { copy: "all", reason: "x" },
    422,
  );
  const ask = async (copy = "readable") =>
    (await login("it.admin"))(path + "/download-request", "POST", {
      copy,
      reason: "Client handover",
    });
  const req = await ask(),
    take = (r = req, user = it()) => collect(d, user, pack.id, r.id);
  await assert.rejects(take(), /approval/);
  await act("it.admin", req.taskId, 403);
  const next = await act("super.admin", req.taskId);
  await assert.rejects(take(), /approval/);
  await act("ravi.s", next.taskId);
  await assert.rejects(take(req, actor("ravi.s")), /approval/);
  const late = await ask();
  await act("ravi.s", (await act("super.admin", late.taskId)).taskId);
  const copy = await take(),
    files = unzip(fs.readFileSync(copy.file));
  copy.done();
  assert.ok(!fs.existsSync(copy.file));
  await assert.rejects(take(), /approval/);
  const page = files["index.html"].toString();
  assert.match(page, /This copy is not locked/);
  for (const [, href] of page.matchAll(/href="([^"]+)"/g))
    assert.ok(files[decodeURIComponent(href)], href);
  assert.ok(files["excel/Budget.xlsx"]);
  assert.ok(Object.keys(files).some((n) => n.startsWith("files/")));
  const { password_hash } = db
    .prepare("SELECT password_hash FROM iam_users LIMIT 1")
    .get();
  assert.ok(!Buffer.concat(Object.values(files)).includes(password_hash));
  // Every director is told, and the record says who, what, size and time.
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM ui_work_items WHERE id LIKE 'ops-pack-download:%' AND user_id='CLS:ravi.s'",
      )
      .get().n,
    1,
  );
  const log = JSON.parse(
    db
      .prepare(
        "SELECT result FROM ops_backup_checks WHERE operation='download' AND backup_id=?",
      )
      .get(pack.id).result,
  );
  assert.deepEqual(
    [log.copy, log.project, log.by],
    ["readable", "LVR-A", "IT Admin"],
  );
  assert.ok(log.size > 0 && log.at);
  clock += 25 * 3600000;
  await assert.rejects(take(late), /approval/);
  // Director: the Super Admin alone approves.
  const own = await (
    await login("ravi.s")
  )(path + "/download-request", "POST", { copy: "readable", reason: "Review" });
  await act("super.admin", own.taskId);
  assert.equal(
    db.prepare("SELECT state FROM ops_restore_requests WHERE id=?").get(own.id)
      .state,
    "APPROVED",
  );
  // Sealed file: the Super Admin alone, for the IT admin too.
  const sealed = await ask("sealed");
  await act("super.admin", sealed.taskId);
  const file = await take(sealed);
  assert.equal(fs.statSync(file.file).size, pack.bytes);
  file.done();
});

test("registers leave out and mask what the list says", () => {
  const snapshot = join(root, "readable.sqlite"),
    path = join(root, "readable-lvr.sqlite");
  db.prepare("VACUUM INTO ?").run(snapshot);
  buildDatabase(snapshot, path, "LVR-A");
  const copy = new DatabaseSync(path);
  copy.exec("UPDATE plant_profiles SET licence='AP0312345678901'");
  copy.exec(
    `UPDATE mdm_catalog SET details='{"pan":"ABCDE1234F","bankAccountNo":"99887766554433","city":"Kurnool"}' WHERE id=(SELECT id FROM mdm_catalog WHERE deleted_at IS NULL LIMIT 1)`,
  );
  const { workbooks } = registers(copy),
    text = JSON.stringify([...workbooks.values()]);
  copy.close();
  assert.equal(lastFour("ABCDE1234F"), "••••234F");
  assert.equal(lastFour("4003"), "••••");
  for (const hidden of ["AP0312345678901", "ABCDE1234F", "99887766554433"])
    assert.ok(!text.includes(hidden), hidden);
  for (const shown of ["••••8901", "••••234F", "••••4433", "Kurnool"])
    assert.ok(text.includes(shown), shown);
  assert.ok(!/creation_input|request_key|password/i.test(text));
  const sheets = [...workbooks].flatMap(([book, { sheets }]) =>
    sheets.map((s) => book + "/" + s.name),
  );
  assert.ok(sheets.includes("Pay totals/Pay totals"));
  assert.deepEqual(
    sheets.filter((s) => /^Pay totals\/(Lines|Documents|Statement)/.test(s)),
    [],
  );
  assert.deepEqual(
    sheets.filter((s) =>
      /\/(Cases|Offers|Requests|Staff documents|Wages)$/.test(s),
    ),
    [],
  );
  assert.ok(readable.tablesOut.includes("pay_lines"));
  const budget = workbooks.get("Budget").sheets.find((s) => s.name === "Lines"),
    amount = budget.columns.findIndex((c) => c.label === "Amount (₹)"),
    total = budget.rows.reduce((n, r) => n + r[amount] * 100, 0);
  assert.equal(
    Math.round(total),
    db
      .prepare(
        "SELECT sum(amount_paise) n FROM bud_lines WHERE project_id='LVR-A' AND deleted_at IS NULL",
      )
      .get().n,
  );
});

test("schedule changes: IT admin by the Director, Director by the Super Admin", async () => {
  const send = await login("it.admin"),
    plan = {
      monthly: true,
      monthly_day: 5,
      weekly: false,
      weekly_day: 0,
      weekly_keep: 8,
      monthly_keep: 12,
      manual_keep: 12,
    },
    path = "ops/project-backups/NH44-B/schedule",
    saved = () => historyOf(d, it(), "NH44-B").schedule;
  await send(path, "POST", { ...plan, monthly_day: 29 }, 422);
  const change = await send(path, "POST", plan);
  await send(path, "POST", plan, 409);
  assert.equal(saved().monthly_day, 1);
  await act("super.admin", change.taskId, 403);
  await act("ravi.s", change.taskId);
  assert.equal(saved().monthly_day, 5);
  assert.equal(saved().weekly, 0);
  const own = await (
    await login("ravi.s")
  )(path, "POST", { ...plan, weekly: true });
  await act("ravi.s", own.taskId, 403);
  await act("super.admin", own.taskId);
  assert.equal(saved().weekly, 1);
});

test("a Project Director sees only the state and dates of their own project", async () => {
  const pd = {
    ...actor("swathi.g"),
    roles: [{ code: "PD", projectId: "NH44-B" }],
  };
  const page = overview(d, pd);
  assert.deepEqual(
    page.projects.map((p) => p.code),
    ["NH44-B"],
  );
  assert.deepEqual(Object.keys(page.projects[0]).sort(), [
    "code",
    "monthly",
    "name",
    "next",
    "weekly",
  ]);
  assert.equal(page.space, null);
  assert.deepEqual(page.can, { run: false, download: false });
  assert.deepEqual(Object.keys(historyOf(d, pd, "NH44-B").history[0]).sort(), [
    "at",
    "kind",
    "state",
  ]);
  assert.throws(() => historyOf(d, pd, "LVR-A"), { status: 403 });
  const engineer = await login("swathi.g");
  await engineer("ops/project-backups", "GET", undefined, 403);
  await engineer("ops/project-backups/NH44-B/run", "POST", {}, 403);
  const superAdmin = await login("super.admin");
  assert.equal((await superAdmin("ops/project-backups")).projects.length, 2);
  await superAdmin("ops/project-backups/NH44-B/run", "POST", {}, 403);
  const director = await login("ravi.s");
  assert.equal((await director("ops/project-backups")).can.run, true);
});

test("the company backup is made and checked as before", () => {
  const r = runBackup(d, it(), "Separate from the project packs", randomUUID());
  assert.equal(r.state, "Verified", r.error);
});
