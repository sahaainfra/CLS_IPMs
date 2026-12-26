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
  assert.equal((await api(root + "/WO-0005")).id, o.id);
  await (
    await user("anand.k")
  )(root + "/WO-0005/submit", "POST", {}, 404);
  assert.ok(Number.isInteger(o.items[0].activity.float));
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
  // Exercise the submitted-revision branch without approving a test budget.
  db.exec("SAVEPOINT waiting");
  try {
    db.prepare("UPDATE bud_documents SET state='SUBMITTED' WHERE id=?").run(
      r.id,
    );
    assert.equal(
      (await api(url + "/gate"))[0].result,
      "Waiting for a revision",
    );
    await api(url + "/submit", "POST", {}, 409);
  } finally {
    db.exec("ROLLBACK TO waiting; RELEASE waiting");
  }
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
  assert.equal(high.items[0].gate.reasonType, "QUANTITY_CHANGE");
  assert.equal(high.items[0].gate.usedQty, 144000);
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
test("returned release restarts as a full order when terms change", async () => {
  const api = await user("anand.k"),
    x = await api(from(), "POST", header, 201);
  const url = root + "/" + x.id,
    sent = await api(url + "/submit", "POST", {});
  const manager = await user("rajesh.b");
  await manager("workflow/tasks/" + sent.protocol.taskId + "/act", "POST", {
    action: "return",
    comment: "Please check the payment period",
  });
  const draft = await api(url);
  assert.equal(draft.state, "DRAFT");
  const updated = await api(url, "PATCH", {
    version: draft.version,
    terms: { paymentDays: 35 },
    termsReason: "New credit period",
  });
  assert.equal(updated.route, "CTR_WO");
  const again = await api(
    "workflow/instances/" + draft.protocol.instanceId + "/resubmit",
    "POST",
    {},
  );
  assert.equal(again.cycle, 2);
  assert.equal(again.waitingWith.role, "COMMGR");
  assert.ok(again.history.some((e) => e.action === "return"));
});
test("manual order requires a reason and BOQ or internal justification", async () => {
  const api = await user("anand.k");
  const { boq, firms } = await api(root + "/new?projectId=NH44-B");
  const l = boq.find((r) => r.wbsCode === "NH44-B.05.003");
  const item = {
    description: l.description,
    wbsCode: l.wbsCode,
    unit: l.unit,
    quantityMilli: 1000,
    ratePaise: 11000000,
  };
  const body = {
    ...header,
    subcontractorId: firms.find((f) => f.name === "Godavari Bridge Erectors")
      .id,
    items: [item],
    title: "Launching test",
    reason: "short",
  };
  await api(root, "POST", body, 422);
  const x = await api(
    root,
    "POST",
    { ...body, reason: "Rate negotiated on site" },
    201,
  );
  assert.equal(x.gateWord, "Within budget");
  await api(root + "/" + x.id + "/submit", "POST", {}, 422);
  const qs = await user("mounika.s");
  const answer = await qs("bud/check", "POST", {
    projectId,
    ...x.items[0].gate.query,
  });
  assert.equal(answer.result, "Within budget");
  const table = await qs(
    "ctr/budget-comparison?projectId=NH44-B&workOrderId=" + x.id,
  );
  assert.ok(table.rows.length);
});
test("a rejected order leaves no commitment and can be copied with its WBS drawing", async () => {
  const pd = await user("mahesh.r"),
    maker = await user("anand.k"),
    url = path("WO-0005");
  const order = await pd(url);
  db.exec("SAVEPOINT refused");
  try {
    await pd("workflow/tasks/" + order.protocol.taskId + "/act", "POST", {
      action: "reject",
      comment: "Revise the proposed launching sequence",
    });
    assert.equal((await maker(url)).state, "REJECTED");
    assert.equal(
      one("SELECT count(*) n FROM bud_cost_entries WHERE doc_no='WO-0005'").n,
      0,
    );
    db.prepare(
      "UPDATE proj_wbs_details SET drawing='DRAW-17' WHERE wbs_id=?",
    ).run(order.items[0].wbsId);
    const copy = await maker(url + "/copy", "POST", {}, 201);
    assert.notEqual(copy.id, order.id);
    assert.equal(copy.state, "DRAFT");
    assert.equal(copy.items[0].drawing, "DRAW-17");
    assert.equal(copy.amountPaise, order.amountPaise);
  } finally {
    db.exec("ROLLBACK TO refused; RELEASE refused");
  }
});
test("final sign-off commits once, opens measurement and keeps billing locked", async () => {
  const api = await user("mahesh.r"),
    url = path("WO-0005"),
    o = await api(url);
  assert.equal(o.canMeasure, false);
  const protocol = await api("workflow/protocol?docType=CTR_WO&docId=" + o.id);
  assert.equal(protocol.waitingWith.role, "PD");
  assert.throws(
    () =>
      db
        .prepare(
          "INSERT INTO ctr_measurements(company_id,project_id,work_order_id) VALUES ('CLS','NH44-B',?)",
        )
        .run(o.id),
    /Approve the work order/,
  );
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
  assert.throws(
    () =>
      db
        .prepare(
          "INSERT INTO ctr_bills(company_id,project_id,work_order_id) VALUES ('CLS','NH44-B',?)",
        )
        .run(o.id),
    /Accept the work order/,
  );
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
