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
test("QS indices need a Finance check. Threshold, free supply, cap and one bill line", async () => {
  const qs = await as("mounika.s"),
    fin = await as("lakshmi.v"),
    o = order("WOP-0002"),
    url = root(o.reference);
  const party = one(
    "SELECT * FROM ctr_work_order_items WHERE work_order_id=? AND unit='m³'",
    o.id,
  );
  const query = "ctr/price-variation/back-to-back?workOrderId=" + o.id;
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
