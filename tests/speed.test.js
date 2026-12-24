// ERP-013: the lists stay fast on a large database, and other people are
// served while a backup or a phone photo is worked on. The target on a normal
// server is 500 ms for a list and 1 second for a request during a backup. The
// limits here are wider, so that a slow machine does not fail.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openDatabase,
  migrateUp,
  migrateDown,
} from "../src/server/platform/db/index.js";
import { createApp } from "../src/server/app.js";
import { seedDemo } from "../seeds/demo/index.js";
import { active, idle } from "../src/server/modules/ops/queue.js";
import { scheduledOps } from "../src/server/modules/ops/index.js";
import { beforeClose } from "../src/server/modules/ops/companyBackups.js";
import { fill, load } from "./helpers/large.js";
const listLimit = 1500,
  otherLimit = 2000;
const root = fs.mkdtempSync(join(tmpdir(), "cls-speed-")),
  second = fs.mkdtempSync("/dev/shm/cls-speed-"),
  password = randomBytes(24).toString("base64url") + "A1",
  messages = [];
const config = {
  mode: "test",
  demo: true,
  password,
  origin: "https://cls.example",
  fileRoot: join(root, "files"),
  backupKeyFile: join(root, "key"),
  backupRoot: join(root, "backup"),
  backupTargets: { second },
};
fs.writeFileSync(config.backupKeyFile, randomBytes(32), { mode: 0o600 });
const db = openDatabase(join(root, "cls.sqlite"));
migrateUp(db);
seedDemo(db, config);
fill(db, config.fileRoot, { fileBytes: 32 * 1024 });
const deps = { db, config, deliver: (m) => messages.push(m) };
const server = createApp({
  ...deps,
  fileResolvers: {
    TEST_RECEIPT: () => ({ projectId: "LVR-A", canView: true, name: "R-7" }),
  },
}).listen(0, "127.0.0.1");
await once(server, "listening");
after(async () => {
  await idle();
  server.close();
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(second, { recursive: true, force: true });
});
const url = "http://127.0.0.1:" + server.address().port + "/api/v1/";
const people = new Map();
async function person(user) {
  if (people.has(user)) return people.get(user);
  const jar = new Map();
  const headers = () => ({
    "Idempotency-Key": randomUUID(),
    cookie: [...jar.values()].join("; "),
  });
  async function auth(path, body) {
    const res = await fetch(url + "auth/" + path, {
      method: "POST",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    for (const cookie of res.headers.getSetCookie())
      jar.set(cookie.split("=")[0], cookie.split(";")[0]);
    return (await res.json()).data;
  }
  const grant = await auth("login", { user, password });
  if (grant.challenge)
    await auth("otp/verify", {
      challenge: grant.challenge,
      code: messages.at(-1).code,
    });
  const call = async (path, body) => {
    const form = body instanceof FormData,
      start = performance.now();
    const res = await fetch(url + path, {
      method: body ? "POST" : "GET",
      headers: {
        ...headers(),
        ...(body && !form ? { "Content-Type": "application/json" } : {}),
      },
      body: form ? body : body && JSON.stringify(body),
    });
    const json = await res.json();
    assert.equal(res.status, 200, path + " " + JSON.stringify(json.error));
    return { ...json, ms: performance.now() - start };
  };
  people.set(user, call);
  return call;
}
// Runs the job and asks for other pages until it ends.
async function meanwhile(job) {
  const other = await person("raju.k");
  let slowest = 0,
    done = false;
  const result = job().finally(() => (done = true));
  while (!done) {
    for (const path of [
      "msg/media?projectId=NH44-B",
      "ui/bell?projectId=LVR-A",
    ])
      slowest = Math.max(slowest, (await other(path)).ms);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await result;
  assert.ok(slowest < otherLimit, "Slowest request " + slowest);
  return result;
}

test("the database keeps a commit on the disk and lets readers work beside a writer", () => {
  assert.equal(db.prepare("PRAGMA journal_mode").get().journal_mode, "wal");
  assert.equal(db.prepare("PRAGMA synchronous").get().synchronous, 2);
  assert.equal(db.prepare("PRAGMA busy_timeout").get().timeout, 5000);
  const reader = openDatabase(join(root, "cls.sqlite"));
  db.exec("BEGIN IMMEDIATE");
  assert.ok(reader.prepare("SELECT count(*) n FROM iam_users").get().n);
  db.exec("ROLLBACK");
  reader.close();
  const other = openDatabase(join(root, "down.sqlite")),
    [last] = migrateUp(other).slice(-1);
  assert.deepEqual(migrateDown(other), [last]);
  assert.deepEqual(migrateUp(other), [last]);
  other.close();
});

test("each list answers in time with correct totals", async () => {
  const paths = [
    ["ramesh.p", "workflow/protocol/mine?status=waiting"],
    ["ramesh.p", "workflow/protocol/mine?status=done"],
    ["ramesh.p", "workflow/protocol/mine?status=done&page=300"],
    [
      "ramesh.p",
      "workflow/protocol/mine?status=done&search=load-0001&sort=asc",
    ],
    ["swathi.g", "workflow/protocol/mine?status=sent-back"],
    ["sridhar.v", "core/events"],
    ["sridhar.v", "core/events?page=40"],
    ["suresh.b", "core/posting-queue"],
    ["raju.k", "msg/media?projectId=LVR-A"],
    ["raju.k", "core/files?projectId=LVR-A"],
    ["ramesh.p", "ui/home"],
    ["ramesh.p", "ui/home/needs-you"],
    ["ravi.s", "core/audit/record?entityType=TEST_RECEIPT&entityId=7&page=20"],
  ];
  for (const [user, path] of paths) {
    const { ms } = await (await person(user))(path);
    assert.ok(ms < listLimit, path + " took " + ms);
  }
  const manager = await person("ramesh.p");
  const stored = db
    .prepare(
      "SELECT count(DISTINCT w.id) n FROM wf_instances w JOIN wf_history h ON h.instance_id=w.id WHERE h.created_by='CLS:ramesh.p' AND w.status='APPROVED' AND w.doc_no LIKE 'LOAD-%'",
    )
    .get().n;
  assert.equal(stored, load.approvals / 2);
  const done = await manager("workflow/protocol/mine?status=done&search=load-");
  assert.equal(done.page.total, stored);
  assert.equal(done.data.length, 25);
  const home = (await manager("ui/home")).data;
  assert.equal(
    home.work.filter((r) => r.done && r.kind === "approval").length,
    200,
  );
  assert.ok(home.chips.find((c) => c.key === "done").count >= stored);
});

test("record history and chat come in parts", async () => {
  const director = await person("ravi.s"),
    path = "core/audit/record?entityType=TEST_RECEIPT&entityId=7";
  const first = await director(path),
    last = await director(path + "&page=" + load.audits / 50);
  assert.equal(first.data.length, 50);
  assert.deepEqual(first.data[0].after, { row: load.audits });
  assert.equal(first.page.hasMore, true);
  assert.deepEqual(last.data.at(-1).after, { row: 1 });
  assert.equal(last.page.hasMore, false);
  const keeper = await person("raju.k"),
    chat = "msg/media?projectId=LVR-A";
  const all = (await keeper(chat)).data;
  assert.equal(all.messages.length, 100);
  assert.equal(all.newer, false);
  assert.ok(all.messages.some((m) => m.photo && m.linkedRecord));
  const after = "&after=" + all.messages.at(-1).id;
  assert.deepEqual((await keeper(chat + after)).data.messages, []);
  await keeper(chat, { code: "GRN-101" });
  const next = (await keeper(chat + after)).data;
  assert.equal(next.newer, true);
  assert.deepEqual(
    next.messages.map((m) => m.code),
    ["GRN-101"],
  );
  // An unknown message gives the whole page.
  assert.equal((await keeper(chat + "&after=x")).data.messages.length, 100);
});

test("backups run beside the users, one at a time", async () => {
  const it = await person("it.admin");
  await it("ops/backups/location", { target: "second" });
  const history = async () => (await it("ops/backups")).data.history;
  const { id } = await meanwhile(async () => {
    const { data } = await it("ops/backups/run", { reason: "Speed" });
    assert.equal(data.state, "Running");
    const row = (await history()).find((r) => r.id === data.id);
    assert.equal(row.state, "Running");
    // The packs wait for the company backup.
    await it("ops/project-backups/LVR-A/run", {});
    let seen = false;
    while (active.size) {
      const now = (await history()).find((r) => r.id === data.id).state,
        packs = fs.existsSync(join(config.backupRoot, "projects", "LVR-A"))
          ? fs.readdirSync(join(config.backupRoot, "projects", "LVR-A"))
          : [];
      if (now === "Running") assert.deepEqual(packs, []);
      else seen = true;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(seen);
    return data;
  });
  assert.equal((await history()).find((r) => r.id === id).state, "Verified");
  const pack = (await it("ops/project-backups")).data.projects[0].latest;
  assert.equal(pack.state, "Verified", pack.failure);
  await meanwhile(async () => {
    const { data } = await it("ops/backups/" + id + "/verify", {});
    assert.equal(data.state, "Running");
    await idle();
  });
  assert.equal((await history()).find((r) => r.id === id).state, "Verified");
});

test("the clock's run, a stopped run and the backup before a close", async () => {
  const states = () =>
    db
      .prepare("SELECT reason,state,failure FROM ops_backups ORDER BY rowid")
      .all();
  db.prepare("UPDATE ops_backups SET state='Running'").run();
  scheduledOps(deps);
  // A second minute does not start a second run.
  scheduledOps(deps);
  await idle();
  const rows = states();
  assert.deepEqual(
    rows.map((r) => [r.reason, r.state]),
    [
      ["Speed", "Failed"],
      ["Scheduled monthly", "Verified"],
      ["Scheduled weekly", "Verified"],
    ],
  );
  assert.match(rows[0].failure, /restarted/);
  const a = { companyId: "CLS", userId: "scheduler" };
  assert.equal(beforeClose(deps, a, "2026-10"), false);
  assert.equal(beforeClose(deps, a, "2026-10"), false);
  await idle();
  assert.equal(beforeClose(deps, a, "2026-10"), true);
  assert.deepEqual(states().at(-1).state, "Verified");
  assert.equal(states().length, 4);
});

test("a HEIC photo is converted beside the users", async () => {
  const keeper = await person("raju.k"),
    photo = new Blob(
      [fs.readFileSync(new URL("./fixtures/photo.heic", import.meta.url))],
      {
        type: "image/heic",
      },
    );
  const send = (blob) => {
    const form = new FormData();
    form.set("projectId", "LVR-A");
    form.set("purpose", "GRN");
    form.set("file", blob, "photo.heic");
    return keeper("core/files", form);
  };
  const { data } = await meanwhile(() => send(photo));
  assert.equal(data.mime, "image/heic");
  assert.ok(data.previewUrl);
  await assert.rejects(
    send(
      new Blob([(await photo.bytes()).slice(0, 4000)], { type: "image/heic" }),
    ),
    /Unreadable/,
  );
});
