import { messages } from "./helpers/auth.js";
import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
const root = "ctr/work-orders",
  one = (sql, ...args) => db.prepare(sql).get(...args);
const sessions = new Map();
const user = (name) => {
  if (!sessions.has(name)) sessions.set(name, login(name));
  return sessions.get(name);
};
const path = (ref) =>
  root + "/" + one("SELECT id FROM ctr_work_orders WHERE reference=?", ref).id;
const from = () =>
  root +
  "/from-comparison/" +
  one("SELECT id FROM proc_comparisons WHERE reference='CS-0024'").id;
const projectId = "NH44-B",
  header = { projectId, startsOn: "2027-01-05", endsOn: "2027-09-30" };
test("project register, opening split, terms, protocol and financial boundaries", async () => {
  const api = await user("mahesh.r");
  const list = await api(root);
  assert.equal(
    list.rows.find((o) => o.reference === "WO-0005").waitingWith,
    "Mahesh R",
  );
  const o = await api(path("WO-0005"));
  assert.equal(o.route, "CTR_WO");
  assert.match(o.why, /10 %/);
  assert.equal(o.amountPaise, 828000000);
  assert.equal(o.gstSplit, "CGST and SGST");
  assert.equal(o.tdsBp, 200);
  assert.equal(o.items[0].marginPaise, 131999976);
  const [l] = await api(path("WOP-0001") + "/mapping");
  assert.equal(l.client.itemCode, "04.02");
  assert.equal(l.costCode, "LAB-CON");
  assert.equal(l.certifiedMilli, 1604500);
  const site = await user("gopal.k");
  assert.equal((await site(path("WO-0005"))).items[0].ratePaise, undefined);
  await site(path("WO-0005"), "PATCH", {}, 403);
  await (
    await user("raju.k")
  )(root, "GET", undefined, 403);
  await (
    await user("pavan.r")
  )(path("WO-0005"), "GET", undefined, 403);
});
test("a missing labour line blocks submit and starts a prefilled draft revision", async () => {
  const api = await user("pavan.r"),
    url = path("WO-0006"),
    o = await api(url);
  assert.equal(o.items[0].costCode, "LAB-CON");
  const [g] = await api(url + "/gate");
  assert.equal(g.result, "Not in the approved budget");
  await api(url + "/submit", "POST", {}, 409);
  await api(url + "/revision", "POST", { itemId: g.id }, 409);
  // Resolve the existing demo revision before opening another (isolated database only).
  const task = one(
    "SELECT t.id FROM wf_tasks t JOIN wf_instances w ON w.id=t.instance_id WHERE w.doc_no='BUD-0011' AND t.action IS NULL",
  );
  await (
    await user("mahesh.r")
  )("workflow/tasks/" + task.id + "/act", "POST", {
    action: "reject",
    comment: "Use a revised proposal",
  });
  const r = await api(url + "/revision", "POST", { itemId: g.id }, 201);
  assert.equal(r.state, "DRAFT");
  const line = one("SELECT * FROM bud_lines WHERE id=?", r.lineId);
  assert.equal(line.cost_code, "LAB-CON");
  assert.equal(line.quantity_milli, 1600000);
});
test("release uses procurement and finance, split overrun stops and negative margin reaches Director", async () => {
  const api = await user("anand.k");
  const order = await api(from(), "POST", header, 201);
  const url = root + "/" + order.id;
  assert.equal(order.route, "CTR_WO_RELEASE");
  assert.equal(order.items[0].costCode, "SUB-CIV");
  const sent = await api(url + "/submit", "POST", {});
  assert.equal(sent.protocol.waitingWith.role, "PROCMGR");
  await api(
    "workflow/instances/" + sent.protocol.instanceId + "/withdraw",
    "POST",
    { comment: "Withdraw before decision" },
  );
  const x = await api(from(), "POST", header, 201);
  const u = root + "/" + x.id;
  const high = await api(u, "PATCH", {
    version: x.version,
    items: [x.items[0], x.items[0]],
  });
  assert.equal(high.gateWord, "Over budget: blocked");
  await api(u + "/submit", "POST", {}, 409);
  const neg = await api(u, "PATCH", {
    version: high.version,
    items: [{ ...x.items[0], quantityMilli: 1000, ratePaise: 15000000 }],
  });
  assert.equal(neg.route, "CTR_WO");
  assert.equal(neg.items[0].negative, true);
  const protocol = (await api(u + "/submit", "POST", {})).protocol;
  assert.ok(protocol.steps.some((st) => st.role === "DIR"));
});
test("final sign-off commits once, opens measurement and keeps billing locked", async () => {
  const api = await user("mahesh.r"),
    url = path("WO-0005"),
    o = await api(url);
  assert.equal(o.canMeasure, false);
  const key = crypto.randomUUID(),
    act = "workflow/tasks/" + o.protocol.taskId + "/act",
    body = { action: "approve", comment: "Checked the margin" };
  await api(act, "POST", body, 200, key);
  await api(act, "POST", body, 200, key);
  const value = one(
    "SELECT sum(amount_paise) total FROM bud_cost_entries WHERE doc_no='WO-0005'",
  );
  assert.equal(value.total, 828000000);
  const after = await api(url);
  assert.equal(after.canMeasure, true);
  assert.equal(after.canBill, false);
  await (
    await user("anand.k")
  )(url, "PATCH", { version: after.version }, 409);
});

test("issue, print, request a change and accept with a single-use code", async () => {
  const api = await user("anand.k"),
    url = path("WO-0005");
  const print = await api(url + "/print?view=pages");
  assert.equal(print.faults, 0);
  const key = crypto.randomUUID();
  const issued = await api(url + "/issue", "POST", {}, 200, key);
  assert.equal(issued.state, "ISSUED");
  await api(url + "/issue", "POST", {}, 200, key);
  assert.equal(messages.filter((m) => m.kind === "work-order").length, 1);
  assert.ok(messages.at(-1).pdf.length > 100);
  await api(url + "/accept", "POST", {
    action: "change",
    remark: "Review mobilisation dates",
  });
  await api(url + "/code", "POST", {});
  const code = messages.at(-1).code;
  await api(url + "/accept", "POST", { code: "invalid" }, 422);
  const accepted = await api(url + "/accept", "POST", { code });
  assert.equal(accepted.state, "ACCEPTED");
  assert.equal(accepted.canBill, true);
  await api(url + "/accept", "POST", { code }, 409);
  assert.equal(
    one(
      "SELECT state FROM plan_constraints WHERE activity_id=? AND title='Subcontractor not mobilised'",
      accepted.items[0].activityId,
    ).state,
    "CLOSED",
  );
});
test("Stores sees the allowed materials, Procurement cannot create a work order", async () => {
  const api = await user("raju.k"),
    data = await api("inv/issues/start?projectId=LVR-A&kind=SUBCON");
  assert.ok(
    data.workOrders.find((o) => o.reference === "WOP-0001").freeIssue.length,
  );
  await (
    await user("anand.k")
  )("proc/orders", "POST", { projectId, type: "WORK" }, 422);
});
