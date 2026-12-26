import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
const one = (sql, ...a) => db.prepare(sql).get(...a);
const sessions = new Map();
function as(name) {
  if (!sessions.has(name)) sessions.set(name, login(name));
  return sessions.get(name);
}
const order = (ref) =>
  one("SELECT * FROM ctr_work_orders WHERE reference=?", ref);
const root = (ref) => "ctr/work-orders/" + order(ref).id;
const total = () =>
  one(
    "SELECT sum(CASE WHEN kind='COMMITTED' THEN amount_paise ELSE -amount_paise END) n FROM bud_cost_entries WHERE doc_no='WOP-0002'",
  ).n;
const reason = "Work volume confirmed on site";
test("the baseline stays live while the rock change waits, with a gate on the difference", async () => {
  const api = await as("lakshmi.v"),
    url = root("WOP-0002");
  const list = await api(url + "/revisions");
  assert.equal(list.inForce, 0);
  const r = await api(url + "/revisions/1/compare");
  assert.equal(r.route, "CTR_WO");
  assert.equal(r.protocol.waitingWith.role, "ACCMGR");
  assert.equal(r.before.amountPaise, 1455400000);
  assert.equal(r.after.amountPaise, 1541800000);
  assert.equal(r.changePaise, 86400000);
  assert.equal(r.lines[1].changeMilli, 120000);
  assert.equal(r.lines[1].gate.amountPaise, 86400000);
  assert.equal(r.lines[1].gate.result, "Within budget");
  assert.equal((await api(url)).items[1].quantityMilli, 160000);
  await api(
    url + "/measurement-check",
    "POST",
    { itemId: r.lines[1].id, quantityMilli: 64001 },
    422,
  );
  await api(url + "/measurement-check", "POST", {
    itemId: r.lines[1].id,
    quantityMilli: 31000,
  });
  await (
    await as("gopal.k")
  )(url + "/revisions", "GET", undefined, 403);
  const before = total(),
    key = crypto.randomUUID();
  const act = () =>
    api(
      "workflow/tasks/" + r.protocol.taskId + "/act",
      "POST",
      { action: "approve", comment: "Confirmed the cost change" },
      200,
      key,
    );
  await act();
  await act();
  assert.equal(total() - before, 86400000);
  assert.equal(order("WOP-0002").revision, 1);
  assert.equal((await api(url)).items[1].quantityMilli, 280000);
  assert.equal(
    (await api(url + "/revisions/1/compare")).before.items[1].quantityMilli,
    160000,
  );
});
test("guards for short close, cancel and extra item basis", async () => {
  const qs = await as("mounika.s"),
    api = await as("anand.k"),
    url = root("WOP-0002");
  await qs(url + "/short-close", "POST", { reason }, 409);
  await qs(url + "/cancel", "POST", { reason }, 409);
  await api(url + "/short-close", "POST", { reason }, 403);
  await api(
    url + "/amend",
    "POST",
    { reason, extraItems: [{ description: "Temporary road" }] },
    422,
  );
  await api(
    url + "/amend",
    "POST",
    { reason, extraItems: [{ rateBasis: "MARKET", quoteIds: ["one"] }] },
    422,
  );
});
test("edit a draft and submit a reduction through the release chain", async () => {
  const api = await as("anand.k"),
    url = root("WOP-0002");
  const r = await api(url + "/amend", "POST", { reason }, 201);
  assert.equal(r.before.amountPaise, r.after.amountPaise);
  const id = r.lines[1].id;
  const patch = await api(url + "/revisions/" + r.revision, "PATCH", {
    version: r.version,
    reason,
    items: [{ id, quantityMilli: 260000 }],
  });
  assert.equal(patch.changePaise, -14400000);
  const sent = await api(url + "/submit", "POST", {});
  assert.equal(sent.route, "CTR_WO_RELEASE");
  assert.equal(sent.protocol.waitingWith.role, "PROCMGR");
  assert.equal((await api(url)).items[1].quantityMilli, 280000);
});
