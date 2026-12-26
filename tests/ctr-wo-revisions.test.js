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
  assert.equal((await api(url + "/revisions/1/print?view=pages")).faults, 0);
  assert.equal((await api(url + "/print?view=pages")).faults, 0);
  assert.equal(r.route, "CTR_WO");
  assert.equal(r.protocol.waitingWith.role, "ACCMGR");
  assert.equal(r.before.amountPaise, 1455400000);
  assert.equal(r.after.amountPaise, 1541800000);
  assert.equal(r.changePaise, 86400000);
  assert.equal(r.lines[1].changeMilli, 120000);
  assert.equal(r.lines[1].gate.amountPaise, 86400000);
  assert.equal(r.lines[1].gate.result, "Within budget");
  assert.equal((await api(url)).items[1].quantityMilli, 160000);
  const qs = await as("mounika.s");
  assert.equal(
    (
      await qs("bud/check", "POST", {
        projectId: "NH44-B",
        ...r.lines[1].gate.query,
      })
    ).result,
    "Within budget",
  );
  db.exec("SAVEPOINT measured");
  try {
    db.prepare(
      "INSERT INTO ctr_measurements(id,company_id,project_id,reference,work_order_id,measured_from,created_at,updated_at,created_by,updated_by) VALUES ('earlier','CLS','NH44-B','TEST-JMS',?,'2026-11-10','2026-11-10','2026-11-10','qs','qs')",
    ).run(order("WOP-0002").id);
    db.prepare(
      "INSERT INTO ctr_measurement_lines(id,company_id,project_id,measurement_id,work_order_item_id,quantity_milli,created_at,updated_at,created_by,updated_by) VALUES ('rock','CLS','NH44-B','earlier',?,53000,'2026-11-10','2026-11-10','qs','qs')",
    ).run(r.lines[1].id);
    const body = { itemId: r.lines[1].id, quantityMilli: 31000 };
    assert.equal(
      (
        await api(url + "/measurement-check", "POST", {
          ...body,
          quantityMilli: 11000,
        })
      ).usedMilli,
      149000,
    );
    await api(url + "/measurement-check", "POST", body, 422);
    assert.throws(
      () =>
        db.exec(
          "UPDATE ctr_measurement_lines SET quantity_milli=84000 WHERE id='rock'",
        ),
      /Needs an amendment/,
    );
  } finally {
    db.exec("ROLLBACK TO measured; RELEASE measured");
  }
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
  for (const name of ["gopal.k", "pavan.r"]) {
    const denied = await as(name);
    for (const path of [
      "/revisions",
      "/revisions/1/compare",
      "/revisions/1/print?view=pages",
    ])
      await denied(url + path, "GET", undefined, 403);
  }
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
  assert.equal((await api(url + "/print?view=pages")).faults, 0);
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
test("QS indices need a Finance check. Threshold, free supply, cap and one bill line", async () => {
  const qs = await as("mounika.s"),
    fin = await as("lakshmi.v"),
    o = order("WOP-0002"),
    url = root(o.reference);
  const party = one(
    "SELECT * FROM ctr_work_order_items WHERE work_order_id=? AND unit='m³'",
    o.id,
  );
  const endpoint = "ctr/price-variation/back-to-back";
  const query = endpoint + "?workOrderId=" + o.id;
  await qs(endpoint, "GET", undefined, 422);
  await qs(query + "&billId=a&billId=b", "GET", undefined, 422);
  await qs(query, "GET", undefined, 404);
  db.exec("SAVEPOINT pv");
  try {
    const meta = JSON.parse(o.order_detail);
    db.prepare(
      "INSERT INTO ctr_options(id,company_id,project_id,key,value,reason,created_at,updated_at,created_by,updated_by) VALUES ('pv-test','CLS','NH44-B','ctr.opt.price_variation','true','Test variation','2026-01-01','2026-01-01','qs','qs')",
    ).run();
    const components = [
      { name: "Labour", index: "CPI", baseMonth: "2025-05", shareBp: 5000 },
      { name: "Steel", excluded: true, shareBp: 5000 },
    ];
    const pv = {
      baseDate: "2025-05-01",
      thresholdBp: 0,
      thresholdPaise: 100,
      components,
      client: {
        baseDate: "2025-05-01",
        thresholdPaise: 0,
        thresholdBp: 0,
        components: [{ ...components[0], shareBp: 100 }],
      },
    };
    const set = () =>
      db
        .prepare("UPDATE ctr_work_orders SET order_detail=? WHERE id=?")
        .run(JSON.stringify({ ...meta, pv }), o.id);
    set();
    db.prepare(
      "INSERT INTO ctr_bills(id,company_id,project_id,work_order_id,reference,running_no,period_to,gross_paise,net_paise,created_at,updated_at,created_by,updated_by) VALUES ('test-ra','CLS','NH44-B',?,'TEST-RA',12,'2026-11-30',650000,650000,'2026-12-01','2026-12-01','qs','qs')",
    ).run(o.id);
    db.prepare(
      "INSERT INTO ctr_bill_lines(id,company_id,project_id,bill_id,work_order_item_id,quantity_milli,amount_paise,created_at,updated_at,created_by,updated_by) VALUES ('ra-item','CLS','NH44-B','test-ra',?,10000,650000,'2026-12-01','2026-12-01','qs','qs')",
    ).run(party.id);
    const body = { billId: "test-ra", month: "2026-11" };
    for (const [month, valueMilli] of [
      ["2025-05", 100000],
      ["2026-11", 110000],
    ]) {
      const list = await qs(url + "/indices", "POST", {
        month,
        valueMilli,
        source: "CPI bulletin " + month,
        name: "CPI",
      });
      const check =
        url + "/indices/" + list.find((l) => l.month === month).id + "/check";
      await qs(check, "POST", {}, 403);
      await qs(url + "/price-variation", "POST", body, 409);
      await fin(check, "POST", {});
    }
    const view = query + "&billId=test-ra";
    for (const name of ["gopal.k", "pavan.r"])
      await (
        await as(name)
      )(view, "GET", undefined, 403);
    pv.thresholdPaise = 32500;
    set();
    assert.equal((await qs(view)).amountPaise, 0);
    pv.thresholdPaise = 100;
    set();
    const result = await qs(url + "/price-variation", "POST", body);
    assert.equal(result.rows[0].sub.total, 32500);
    assert.equal(result.rows[0].source, "Expected");
    assert.equal(result.rows[0].clientPaise, 8240);
    assert.equal(result.amountPaise, 8240);
    assert.equal(result.rows[0].heldPaise, 24260);
    await qs(url + "/price-variation", "POST", body);
    assert.equal(
      one("SELECT count(*) n FROM ctr_bill_adjustments WHERE bill_id='test-ra'")
        .n,
      1,
    );
  } finally {
    db.exec("ROLLBACK TO pv; RELEASE pv");
  }
});
async function sign(api, protocol) {
  return api("workflow/tasks/" + protocol.taskId + "/act", "POST", {
    action: "approve",
    comment: "Checked the work and figures",
  });
}
async function approveAll(protocol) {
  for (const who of [
    "anil.m",
    "rajesh.b",
    "venkat.s",
    "lakshmi.v",
    "mahesh.r",
  ]) {
    if (protocol.status === "APPROVED") break;
    protocol = await sign(await as(who), protocol);
  }
  assert.equal(protocol.status, "APPROVED");
}
test("cancellation releases unmeasured work only after approval", async () => {
  const qs = await as("mounika.s"),
    pd = await as("mahesh.r"),
    url = root("WO-0005");
  await sign(pd, (await pd(url)).protocol);
  const result = await qs(url + "/cancel", "POST", { reason }, 201);
  assert.equal(order("WO-0005").state, "APPROVED");
  await approveAll(result.protocol);
  assert.equal(order("WO-0005").state, "CANCELLED");
  assert.equal(
    one(
      "SELECT sum(CASE WHEN kind='COMMITTED' THEN amount_paise ELSE -amount_paise END) n FROM bud_cost_entries WHERE doc_no='WO-0005'",
    ).n,
    0,
  );
});
test("open bills prevent a short close and the cleared order releases its balance", async () => {
  const qs = await as("mounika.s"),
    url = root("WOP-0002"),
    o = order("WOP-0002");
  db.exec("SAVEPOINT ending");
  try {
    db.prepare(
      "UPDATE ctr_work_orders SET advance_recovered_paise=advance_paid_paise WHERE id=?",
    ).run(o.id);
    db.prepare(
      "INSERT INTO ctr_bills(id,company_id,project_id,work_order_id,reference,running_no,created_at,updated_at,created_by,updated_by) VALUES ('open-test','CLS','NH44-B',?,'OPEN-TEST',99,'2026-12-01','2026-12-01','qs','qs')",
    ).run(o.id);
    await qs(url + "/short-close", "POST", { reason }, 409);
    db.prepare(
      "UPDATE ctr_bills SET state='CANCELLED' WHERE id='open-test'",
    ).run();
    const r = await qs(url + "/short-close", "POST", { reason }, 201);
    await approveAll(r.protocol);
    assert.equal(order("WOP-0002").state, "CLOSED");
    assert.equal(total(), 0);
  } finally {
    db.exec("ROLLBACK TO ending; RELEASE ending");
  }
});

test("edit a draft and submit a reduction through the release chain", async () => {
  const api = await as("anand.k"),
    url = root("WOP-0002");
  const r = await api(url + "/amend", "POST", { reason }, 201);
  assert.equal(r.before.amountPaise, r.after.amountPaise);
  const id = r.lines[1].id;
  const over = await api(url + "/revisions/" + r.revision, "PATCH", {
    version: r.version,
    reason,
    items: [{ id, quantityMilli: 100000000 }],
  });
  assert.equal(over.lines[1].gate.blocked, true);
  await api(url + "/submit", "POST", {}, 409);
  const patch = await api(url + "/revisions/" + r.revision, "PATCH", {
    version: over.version,
    reason,
    items: [{ id, quantityMilli: 260000 }],
  });
  assert.equal(patch.changePaise, -14400000);
  const sent = await api(url + "/submit", "POST", {});
  assert.equal(sent.route, "CTR_WO_RELEASE");
  assert.equal(sent.protocol.waitingWith.role, "PROCMGR");
  assert.equal((await api(url)).items[1].quantityMilli, 280000);
});
