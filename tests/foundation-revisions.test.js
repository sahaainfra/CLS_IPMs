import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/server/app.js";
import { identity } from "../src/server/platform/authz/index.js";
import {
  openDatabase,
  migrateUp,
  transaction,
} from "../src/server/platform/db/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { revisions } from "../src/server/platform/revisions/index.js";
import { seedDemo } from "../seeds/demo/index.js";
const db = openDatabase(":memory:"),
  config = { mode: "test", demo: true, password: randomUUID() };
const documents = new Map(),
  events = [];
const owner = {
  chain: "STANDARD_PROJECT",
  reasons: ["RATE_CHANGE", "SCOPE_CHANGE", "OTHER"],
  canViewType: () => true,
  canView: (a, id) => documents.has(id),
  canRevise: (a) => a.user === "kavitha.n",
  snapshot: (a, id) => documents.get(id),
  onApproved: (e) => events.push(e),
};
const deps = { db, config, revisionResolvers: { TEST_COST: owner } };
const service = revisions(deps),
  wf = workflow(deps);
let maker, pm, finance, pd, wrong, server;
const input = (key, id) => ({
  entityType: "TEST_COST",
  entityKey: key,
  recordId: id,
  projectId: "LVR-A",
  reasonType: "RATE_CHANGE",
  reason: "Review the revised market rate",
});
const row = (lineKey, amount) => ({ lineKey, amount });
function decide(actor, instance, action = "approve") {
  return wf.transition(
    actor,
    wf.describe(actor, instance).taskId,
    "act",
    { action, comment: "Review quantities" },
    randomUUID(),
  );
}
function approve(id) {
  for (const actor of [pm, finance, pd]) decide(actor, id);
}
function baseline(key) {
  const id = key + "0";
  documents.set(id, { amount: 1500, lines: [row("a", 1000), row("b", 500)] });
  const p = service.submitBaseline(maker, input(key, id), randomUUID());
  assert.equal(service.history(maker, input(key, id)).length, 0);
  approve(p.instanceId);
  return service.history(maker, input(key, id))[0];
}
function draft(key, n) {
  const id = key + n;
  documents.set(id, { amount: 2500, lines: [row("a", 2000), row("c", 500)] });
  return service.openRevision(maker, input(key, id), randomUUID());
}
before(async () => {
  migrateUp(db);
  seedDemo(db, config);
  [maker, pm, finance, pd, wrong] = [
    "kavitha.n",
    "ramesh.p",
    "lakshmi.v",
    "mahesh.r",
    "venkat.s",
  ].map((login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    ),
  );
  server = createApp(deps).listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(() => {
  server?.close();
  db.close();
});
test("Rev 0 on approval, one open, return, resubmit and atomic supersession", () => {
  const zero = baseline("family");
  assert.equal(zero.revNo, 0);
  assert.equal(zero.reason, "Baseline");
  assert.equal(zero.reasonType, "OTHER");
  const one = draft("family", 1);
  assert.equal(one.revNo, 1);
  assert.throws(() => draft("family", 2), {
    status: 409,
    message: "Rev 1 is already open",
  });
  let r = service.submit(maker, one.id, "submit-family");
  assert.equal(r.waitingWith.role, "PM");
  const id = r.workflowInstanceId;
  decide(pm, id);
  assert.equal(service.get(maker, zero.id).inForce, true);
  assert.equal(service.get(pm, r.id).waitingWith.step, "Finance");
  decide(finance, id, "return");
  assert.equal(service.get(maker, r.id).status, "RETURNED");
  assert.throws(
    () => service.edit(pm, r.id, input("family", "family1"), "no"),
    { status: 403 },
  );
  documents.set("family1", {
    amount: 2800,
    lines: [row("a", 2300), row("c", 500)],
  });
  service.edit(maker, r.id, input("family", "family1"), "edited");
  r = service.submit(maker, r.id, "retry");
  assert.equal(r.workflowInstanceId, id);
  assert.equal(wf.describe(pm, id).cycle, 2);
  assert.equal(
    db.prepare("SELECT amount FROM wf_instances WHERE id=?").get(id).amount,
    2800,
  );
  approve(id);
  assert.ok(db.prepare("SELECT 1 FROM wf_outbox WHERE event='core.revision.approved'").get());
  const [current, old] = service.history(maker, input("family", "family1"));
  assert.equal(current.inForce, true);
  assert.equal(current.approvers.length, 3);
  assert.equal(old.status, "SUPERSEDED");
  assert.equal(old.supersededBy, 1);
  assert.equal(old.supersededAt, current.approvedAt);
  assert.equal(events.at(-1).recordId, "family1");
  assert.throws(
    () => service.edit(maker, r.id, input("family", "family1"), "locked"),
    { status: 409 },
  );
  const result = service.compare(pm, { a: old.id, b: current.id });
  assert.deepEqual(
    result.lines.map((l) => [
      l.lineKey,
      l.changeKind,
      l.oldAmount,
      l.newAmount,
    ]),
    [
      ["a", "CHANGED", 1000, 2300],
      ["b", "REMOVED", 500, null],
      ["c", "ADDED", null, 500],
    ],
  );
  assert.deepEqual(result.totals, {
    oldAmount: 1500,
    newAmount: 2800,
    difference: 1300,
  });
  assert.equal(result.summary.find((s) => s.key === "amount").difference, 1300);
});
test("non-adjacent comparison follows parents and supports reverse direction", () => {
  const zero = baseline("compare");
  const first = draft("compare", 1);
  approve(service.submit(maker, first.id, "first").workflowInstanceId);
  documents.set("compare2", {
    amount: 3000,
    lines: [row("a", 1000), row("b", 2000)],
  });
  const next = service.openRevision(
    maker,
    input("compare", "compare2"),
    "next",
  );
  const diff = service.compare(pm, { a: next.id, b: zero.id });
  assert.equal(diff.lines.length, 1);
  assert.equal(diff.lines[0].lineKey, "b");
  assert.equal(diff.totals.difference, -1500);
  assert.throws(() => service.compare(pm, { a: zero.id, b: zero.id }), {
    status: 422,
  });
});
test("cancelled and rejected numbers stay in history and never replace the approved version", () => {
  const zero = baseline("cancel");
  const a = draft("cancel", 1);
  assert.equal(service.cancel(maker, a.id, "discard").status, "CANCELLED");
  const b = draft("cancel", 2);
  assert.equal(b.parentRevisionId, zero.id);
  decide(pm, service.submit(maker, b.id, "send").workflowInstanceId, "reject");
  assert.equal(service.get(pm, b.id).status, "REJECTED");
  const c = draft("cancel", 3);
  decide(pm, service.submit(maker, c.id, "send3").workflowInstanceId, "return");
  assert.equal(service.cancel(maker, c.id, "discard3").status, "CANCELLED");
  assert.equal(service.get(pm, zero.id).inForce, true);
});
test("owning transaction rollback, idempotency, validation, project and module access", () => {
  const zero = baseline("validation");
  const data = input("validation", "validation1");
  documents.set(data.recordId, { amount: 10 });
  for (const invalid of [{ reason: " 123456789 " }, { reasonType: "NEW_ITEM" }])
    assert.throws(
      () => service.openRevision(maker, { ...data, ...invalid }, randomUUID()),
      { status: 422 },
    );
  assert.throws(
    () =>
      transaction(db, () => {
        service.openRevision(maker, data, "open");
        throw Error("rollback");
      }),
    /rollback/,
  );
  const a = service.openRevision(maker, data, "open");
  assert.equal(service.openRevision(maker, data, "open").id, a.id);
  assert.throws(
    () =>
      service.openRevision(
        maker,
        { ...data, reason: "Another reason" },
        "open",
      ),
    { status: 409 },
  );
  assert.throws(() => service.get(wrong, zero.id), { status: 403 });
  assert.throws(() => service.history(wrong, data), { status: 403 });
  assert.throws(() => service.compare(wrong, { a: a.id, b: zero.id }), {
    status: 403,
  });
  assert.throws(() => service.reasons(maker, "UNKNOWN"), { status: 403 });
  const restricted = revisions({
    ...deps,
    revisionResolvers: { TEST_COST: { ...owner, canView: () => false } },
  });
  assert.throws(() => restricted.get(maker, zero.id), { status: 403 });
});
test("a failed owner switch rolls back the final workflow action and supersession", () => {
  const zero = baseline("atomic"),
    one = draft("atomic", 1);
  const id = service.submit(maker, one.id, "atomic").workflowInstanceId;
  decide(pm, id);
  decide(finance, id);
  const failing = workflow({
    ...deps,
    revisionResolvers: {
      TEST_COST: {
        ...owner,
        onApproved() {
          throw Error("owner failed");
        },
      },
    },
  });
  assert.throws(
    () =>
      failing.transition(
        pd,
        wf.describe(pd, id).taskId,
        "act",
        { action: "approve" },
        "failure",
      ),
    /owner failed/,
  );
  assert.equal(service.get(pm, zero.id).inForce, true);
  assert.equal(service.get(pm, one.id).waitingWith.role, "PD");
  decide(pd, id);
  assert.equal(service.get(pm, one.id).inForce, true);
});
test("read routes enforce login, validation, permission, project and compare scope", async () => {
  const base = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  async function session(user) {
    const login = await fetch(base + "iam/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({ user, password: config.password }),
    });
    return {
      cookie: login.headers
        .getSetCookie()
        .map((v) => v.split(";")[0])
        .join("; "),
    };
  }
  const headers = await session("ramesh.p"),
    other = await session("venkat.s");
  async function get(path, status = 200, h = headers) {
    const response = await fetch(base + "core/" + path, { headers: h });
    assert.equal(response.status, status, path);
    return (await response.json()).data;
  }
  const path = "revisions?entityType=TEST_REVISION&entityKey=LVR-A";
  await get(path, 401, {});
  const [one, zero] = await get(path);
  assert.equal((await get("revisions/" + one.id)).revNo, 1);
  assert.equal(
    (await get("revisions/compare?a=" + zero.id + "&b=" + one.id)).lines.length,
    3,
  );
  assert.equal((await get("revision-reasons?entityType=TEST_COST")).length, 3);
  for (const p of [
    path,
    "revisions/" + one.id,
    "revisions/compare?a=" + one.id + "&b=" + zero.id,
  ])
    await get(p, 403, other);
  for (const p of [
    "revisions",
    "revisions/compare",
    "revisions/bad",
    "revision-reasons",
  ])
    await get(p, 422);
  await get("revision-reasons?entityType=UNKNOWN", 403);
  await get("revisions/999999", 404);
});
test("demo owner creates one draft on retries and restricts submit and cancellation", async () => {
  const root = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  async function session(user) {
    const result = await fetch(root + "iam/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({ user, password: config.password }),
    });
    const cookie = result.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    return async (path, status, body = {}, key = randomUUID()) => {
      const r = await fetch(root + "core/demo-revisions/" + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
          cookie,
        },
        body: JSON.stringify(body),
      });
      assert.equal(r.status, status, path);
      return (await r.json()).data;
    };
  }
  const create = await session("kavitha.n"),
    manager = await session("ramesh.p");
  const body = {
    reasonType: "RATE_CHANGE",
    reason: "Adjust the rate for earthwork",
  };
  await create("LVR-A", 422, { ...body, reason: "short" });
  await manager("LVR-A", 403, body);
  const r = await create("LVR-A", 200, body, "request");
  assert.equal(r.revNo, 2);
  assert.equal((await create("LVR-A", 200, body, "request")).id, r.id);
  await create("LVR-A", 409, body);
  const path = "LVR-A/" + r.id + "/";
  await manager(path + "submit", 403);
  await create("NH44-B/" + r.id + "/submit", 403);
  assert.equal((await create(path + "submit", 200)).status, "SUBMITTED");
  assert.equal((await create(path + "cancel", 200)).status, "CANCELLED");
});
test("competing baselines and same-total changes cannot bypass approval", () => {
  const key = "integrity";
  documents.set("int-a", { amount: 100, lines: [row("first", 100)] });
  documents.set("int-b", { amount: 100 });
  const initial = service.submitBaseline(maker, input(key, "int-a"), "int-a");
  assert.throws(
    () => service.submitBaseline(maker, input(key, "int-b"), "int-b"),
    { status: 409 },
  );
  decide(pm, initial.instanceId);
  decide(finance, initial.instanceId);
  documents.set("int-a", { amount: 100, lines: [row("other", 100)] });
  assert.throws(() => decide(pd, initial.instanceId), { status: 409 });
  assert.deepEqual(service.history(pm, input(key, "int-a")), []);
  decide(pd, initial.instanceId, "return");
  wf.transition(maker, initial.instanceId, "resubmit", {}, "int-resubmit");
  approve(initial.instanceId);
  assert.equal(service.history(pm, input(key, "int-a"))[0].revNo, 0);
});
