import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { db, deps, login, actor } from "./helpers/catchup.js";
import { advance, clock, messages } from "./helpers/auth.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { files } from "../src/server/modules/core/files/service.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { scheduledDebitNotes } from "../src/server/modules/ctr/debitNotes.js";
import {
  penaltyTable,
  workOut,
} from "../src/server/modules/ctr/debitWorking.js";
import { ctrRoutes } from "../src/server/modules/ctr/routes.js";
const root = "ctr/debit-notes",
  d = { ...deps, clock },
  one = (sql, ...args) => db.prepare(sql).get(...args),
  noteRow = (ref) =>
    one("SELECT * FROM ctr_debit_notes WHERE reference=?", ref),
  now = (at) => advance(Date.parse(at) - clock());
const photo = (login, project = "LVR-A") =>
  files(d).generatedSitePhoto(
    actor(login),
    {
      projectId: project,
      name: "photo.png",
      takenAt: "2026-12-18T05:00:00Z",
      lat: 17448000,
      lng: 78380000,
    },
    readFileSync(new URL("../seeds/demo/challan.png", import.meta.url)),
    crypto.randomUUID(),
  ).id;
const protocol = (id) => "workflow/protocol?docType=CTR_DEBIT_NOTE&docId=" + id;
async function decide(user, id, body, status = 200, key = undefined) {
  const p = await user(protocol(id));
  return user(
    "workflow/tasks/" + p.taskId + "/act",
    "POST",
    { action: "approve", comment: "", ...body },
    status,
    key,
  );
}
const copy = (table, row) =>
  db
    .prepare(
      `INSERT INTO ${table}(${Object.keys(row)}) VALUES(${Object.keys(row).map(() => "?")})`,
    )
    .run(...Object.values(row));
const other = (amountPaise, more = {}) => ({
  workOrderId: "WOP-0001",
  kind: "OTHER",
  day: "2026-12-18",
  words: "Water tanker for curing",
  costCode: "SOH-UTIL",
  working: { reason: "Two water tankers", amountPaise },
  ...more,
});
// Made, sent, and acknowledged with the code of the SMS.
async function acknowledged(user, body) {
  const made = await user(root, "POST", body, 201);
  await user(root + "/" + made.id + "/send", "POST", {});
  return user(root + "/" + made.id + "/acknowledge", "POST", {
    code: messages.at(-1).code,
  });
}
test("Debit notes of the demo, and the amount of each kind", async () => {
  now("2026-12-18T06:30:00Z");
  seedMaterial(d);
  assert.equal(seedMaterial(d), 0);
  const pm = await login("ramesh.p"),
    se = await login("kiran.j"),
    nh = await login("gopal.k"),
    sup = await login("srinu.m");
  const list = await pm(root + "?projectId=LVR-A");
  assert.deepEqual(
    list.rows.map((n) => [n.reference, n.status, n.amount, n.bill]),
    [
      // ERP-122: the safety penalty of OBS-0451.
      ["SDN-0004", "Draft", 1000000, null],
      ["SDN-0003", "Disputed", 1860000, null],
      ["SDN-0002", "On bill", 450000, "SRA-0001"],
    ],
  );
  assert.deepEqual(list.counts, { Draft: 1, Disputed: 1, "On bill": 1, WAITING: 1 });
  for (const [status, refs] of [
    ["Disputed", ["SDN-0003"]],
    ["WAITING", ["SDN-0003"]],
    ["On bill", ["SDN-0002"]],
    ["Not acknowledged", []],
  ])
    assert.deepEqual(
      (
        await pm(
          root + "?projectId=LVR-A&status=" + encodeURIComponent(status),
        )
      ).rows.map((n) => n.reference),
      refs,
    );
  await pm(root + "?projectId=LVR-A&status=Lost", "GET", undefined, 422);
  const crane = await nh(root + "/SDN-0001");
  assert.deepEqual(
    [crane.status, crane.working, crane.costCode.code, crane.bill.reference],
    ["On bill", "2 day × ₹18,000.00", "PLT-OWN", "SRA-0002"],
  );
  assert.deepEqual(
    crane.log.map((l) => [l.day, l.hoursMilli]),
    [
      ["2026-12-09", 6000],
      ["2026-12-10", 6000],
    ],
  );
  assert.deepEqual(
    [crane.answer.by, crane.decision.word, crane.decision.by],
    ["Ramakrishna P", "Approved", "Venkat S"],
  );
  assert.equal(
    (await se(root + "/SDN-0002")).working,
    "6 × 1 day × ₹750.00",
  );
  // The machine's days come from its log, and never twice.
  const machine = {
    workOrderId: "WOP-0002",
    kind: "OUR_MACHINE",
    day: "2026-12-16",
    words: "Piling rig lent",
    costCode: "PLT-HIRE",
    working: {
      machineId: "CLS:NH44-B:machine:PR-2",
      from: "2026-12-16",
      to: "2026-12-17",
      unit: "day",
      ratePaise: 980000,
      rateReference: "Paper order KP/12",
    },
  };
  const log = await sup(
    root +
      "/machine-log?projectId=NH44-B&machineId=CLS:NH44-B:machine:PR-2&from=2026-12-16&to=2026-12-17",
  );
  assert.deepEqual([log.days, log.hoursMilli], [2, 12000]);
  await sup(
    root,
    "POST",
    { ...machine, working: { ...machine.working, quantityMilli: 3000 } },
    422,
  );
  await sup(
    root,
    "POST",
    { ...machine, working: { ...machine.working, rateReference: "" } },
    422,
  );
  const rig = await sup(root, "POST", machine, 201);
  assert.equal(rig.amount, 1960000);
  assert.equal(rig.status, "Draft");
  await sup(root, "POST", machine, 409);
  await sup(
    root,
    "POST",
    {
      ...machine,
      working: { ...machine.working, from: "2026-12-11", to: "2026-12-12" },
    },
    422,
  );
  const hours = await sup(root + "/" + rig.id, "PATCH", {
    version: rig.version,
    working: { ...machine.working, unit: "hour", ratePaise: 150000 },
  });
  assert.equal(hours.amount, 1800000);
  // A rate of the work order is taken from it, whatever is sent.
  const g = {
    s: {
      find: () => ({ id: "m", project_id: "LVR-A", name: "Crane", site_tag: "C" }),
      all: (sql) =>
        sql.includes("plant_entries")
          ? [{ day: "2026-12-01", number: "LOG-1", working_milli: 5000 }]
          : [],
    },
    deps: d,
    projectId: "LVR-A",
    o: {
      order_detail: JSON.stringify({
        machines: [{ name: "50 t crane", unit: "day", ratePaise: 1800000 }],
      }),
    },
  };
  const hired = { machineId: "m", from: "2026-12-01", to: "2026-12-01" };
  assert.equal(
    workOut(g, "OUR_MACHINE", { ...hired, hire: 0, ratePaise: 5 }).amount,
    1800000,
  );
  assert.throws(() => workOut(g, "OUR_MACHINE", hired), /hire rate/);
  const amounts = [
    [
      "OUR_LABOUR",
      { gang: "Helpers", people: 6, daysMilli: 1500, ratePaise: 75000 },
      675000,
    ],
    [
      "MATERIAL_DAMAGE",
      { item: "Formwork sheet", unit: "no.", quantityMilli: 4000, ratePaise: 145050 },
      580200,
    ],
    [
      "CAMP_UTILITIES",
      { service: "POWER", unit: "unit", quantityMilli: 320500, ratePaise: 950 },
      304475,
    ],
    ["OTHER", { reason: "Lost keys", amountPaise: 50000 }, 50000],
  ];
  for (const [kind, working, amount] of amounts) {
    const n = await se(
      root,
      "POST",
      { ...other(1), kind, working, costCode: "MAT-OTH" },
      201,
    );
    assert.equal(n.amount, amount, kind);
    // Kept drafts would stand in the way of the later checks.
    const gone = await se(root + "/" + n.id, "PATCH", { cancel: "Not needed" });
    assert.equal(gone.status, "Cancelled");
  }
  for (const [kind, working] of [
    ["OUR_LABOUR", { gang: "Helpers", people: 0, daysMilli: 1000, ratePaise: 5 }],
    ["CAMP_UTILITIES", { service: "GAS", unit: "u", quantityMilli: 1, ratePaise: 1 }],
    ["OTHER", { reason: "", amountPaise: 50000 }],
    ["NCR_REWORK", { ncrId: "none" }],
    ["SAFETY_PENALTY", { observationId: "none" }],
  ])
    await se(root, "POST", { ...other(1), kind, working }, 422);
  await se(root, "POST", other(1, { costCode: "ZZZ" }), 422);
  await se(root, "POST", other(1, { day: "2026-12-19" }), 422);
  assert.deepEqual(
    penaltyTable({
      order_detail: JSON.stringify({
        terms: { penalties: "No helmet = 500\nNo harness: ₹1,250.50\nBe safe" },
      }),
    }),
    [
      { name: "No helmet", amountPaise: 50000 },
      { name: "No harness", amountPaise: 125050 },
    ],
  );
});
test("Delay is claimed by the managers from the terms of the work order", async () => {
  const pm = await login("ramesh.p"),
    pd = await login("mahesh.r"),
    se = await login("kiran.j"),
    body = other(1, {
      kind: "DELAY",
      costCode: null,
      words: "Slab 13 late",
      working: { daysLate: 7 },
    });
  await se(root, "POST", body, 403);
  // The Project Manager decides the other notes, so makes none of them.
  await pm(root, "POST", other(50000), 403);
  await pm(root, "POST", body, 422);
  const order = one("SELECT * FROM ctr_work_orders WHERE reference='WOP-0001'");
  db.prepare(
    "UPDATE ctr_work_orders SET ld_terms='[50,1000]',ends_on='2026-12-04' WHERE id=?",
  ).run(order.id);
  await pm(
    root,
    "POST",
    { ...body, working: { daysLate: 15 } },
    422,
  );
  const made = await pm(root, "POST", body, 201);
  assert.equal(made.amount, Math.round((order.amount_paise * 50) / 10000));
  // A note without the cost code it gives back to is not sent.
  assert.equal(made.canSend, false);
  await pm(root + "/" + made.id + "/send", "POST", {}, 422);
  await pm(root + "/" + made.id, "PATCH", { costCode: "SOH-EST" });
  await pm(root + "/" + made.id + "/send", "POST", {});
  const with_ = await pm(root + "/" + made.id + "/acknowledge", "POST", {
    code: messages.at(-1).code,
  });
  // The maker cannot approve: the Project Director does.
  assert.deepEqual(with_.protocol.waitingWith.names, ["Mahesh R"]);
  assert.equal(with_.protocol.steps[0].state, "SKIPPED");
  await decide(pm, made.id, {}, 403);
  await decide(pd, made.id, { action: "reject", comment: "Rain days" });
  assert.equal((await pd(root + "/" + made.id)).status, "Cancelled");
  db.prepare(
    "UPDATE ctr_work_orders SET ld_terms=?,ends_on=? WHERE id=?",
  ).run(order.ld_terms, order.ends_on, order.id);
});
test("Sending, the code, the dispute and the days to answer", async () => {
  const se = await login("kiran.j"),
    pm = await login("ramesh.p");
  const file = photo("kiran.j"),
    made = await se(root, "POST", other(250000, { fileIds: [file] }), 201),
    path = root + "/" + made.id;
  assert.equal(made.photos.length, 1);
  assert.equal(made.photos[0].lat, 17.448);
  await se(path + "/acknowledge", "POST", { code: "123456" }, 409);
  await se(path + "/submit", "POST", {}, 409);
  const key = crypto.randomUUID(),
    sent = await se(path + "/send", "POST", {}, 200, key),
    count = messages.length;
  assert.deepEqual(
    [messages.at(-1).kind, messages.at(-1).reference, sent.sent.to],
    ["debit-note-code", made.reference, "Srinivas B"],
  );
  assert.match(sent.sent.mobile, /^\*{6}\d{4}$/);
  assert.ok(!JSON.stringify(sent).includes(messages.at(-1).code));
  // The same request again sends nothing.
  await se(path + "/send", "POST", {}, 200, key);
  assert.equal(messages.length, count);
  await se(path + "/send", "POST", {}, 429);
  await se(path, "PATCH", { words: "Changed" }, 409);
  const code = messages.at(-1).code;
  await se(
    path + "/acknowledge",
    "POST",
    { code: code === "999999" ? "999998" : "999999" },
    422,
  );
  await se(path + "/submit", "POST", {}, 409);
  const yes = await se(path + "/acknowledge", "POST", { code, remark: "Agreed" });
  assert.deepEqual(
    [yes.status, yes.answer.word, yes.answer.words, yes.answer.by],
    ["Acknowledged", "Acknowledged", "Agreed", "Srinivas B"],
  );
  assert.deepEqual(yes.protocol.waitingWith.names, ["Ramesh P"]);
  await se(path + "/dispute", "POST", { remark: "Late" }, 409);
  // Sent back: the answer stays in the history and the note is sent again.
  await decide(pm, made.id, { action: "return", comment: "Attach the bill" });
  let back = await se(path);
  assert.equal(back.status, "Draft");
  assert.equal(back.answer, null);
  assert.ok(back.history.some((h) => h.words === "Agreed"));
  back = await se(path, "PATCH", {
    working: { reason: "One water tanker", amountPaise: 125000 },
  });
  assert.equal(back.asked, 125000);
  advance(61000);
  await se(path + "/send", "POST", {});
  await se(path + "/dispute", "POST", {}, 422);
  const no = await se(path + "/dispute", "POST", { remark: "Our own tanker" });
  assert.equal(no.status, "Disputed");
  assert.equal(no.protocol.cycle, 2);
  // Not answered for three days: the Project Manager gets it.
  const quiet = await se(root, "POST", other(75000), 201);
  await se(root + "/" + quiet.id + "/send", "POST", {});
  scheduledDebitNotes(withCtr(d));
  assert.equal(noteRow(quiet.reference).state, "SENT");
  advance(3 * 86400000);
  const later = await login("kiran.j");
  let late = await later(root + "/" + quiet.id);
  assert.deepEqual(
    [late.status, late.state, late.canSubmit],
    ["Not acknowledged", "SENT", true],
  );
  assert.ok(
    (
      await later(root + "?projectId=LVR-A&status=Not%20acknowledged")
    ).rows.some((n) => n.id === quiet.id),
  );
  scheduledDebitNotes(withCtr(d));
  scheduledDebitNotes(withCtr(d));
  late = await later(root + "/" + quiet.id);
  assert.deepEqual([late.status, late.state], ["Not acknowledged", "SUBMITTED"]);
  assert.equal(late.protocol.generatedBy.name, "Kiran J");
  assert.equal(
    late.history.filter((h) => h.what === "Not acknowledged").length,
    1,
  );
  const second = await later(root, "POST", other(76000), 201);
  await later(root + "/" + second.id + "/send", "POST", {});
  advance(3 * 86400000 + 1000);
  const again = await login("kiran.j"),
    passed = await again(root + "/" + second.id + "/submit", "POST", {});
  assert.equal(passed.state, "SUBMITTED");
});
test("The Project Manager reduces the disputed note once, for one bill", async () => {
  const pm = await login("ramesh.p"),
    qs = await login("pavan.r"),
    path = root + "/SDN-0003",
    before = await pm(path),
    unrelated = one(
      "SELECT bill_json,net_paise,version FROM ctr_bills WHERE reference='SRA-0002'",
    ),
    key = crypto.randomUUID(),
    reason = "Shared fault: slump 60 mm on the ticket";
  assert.equal(before.amount, 1860000);
  assert.equal(before.source.reference, "NCR-0019");
  assert.equal(before.pour.slump, 60);
  // A dispute alone takes nothing from a bill.
  const entry = () => one("SELECT count(*) n FROM ctr_bill_adjustments WHERE source_id=?", before.id).n;
  assert.equal(entry(), 0);
  await decide(qs, before.id, { amountPaise: 930000, comment: reason }, 403);
  await decide(pm, before.id, { amountPaise: 930000 }, 422);
  await decide(pm, before.id, { amountPaise: 1860001, comment: reason }, 422);
  await decide(pm, before.id, { amountPaise: 0, comment: reason }, 422);
  await decide(pm, before.id, { action: "reject" }, 422);
  const task = (await pm(protocol(before.id))).taskId,
    body = { action: "approve", amountPaise: 930000, comment: reason },
    act = "workflow/tasks/" + task + "/act";
  await pm(act, "POST", body, 200, key);
  // The same request again, and a second one, change nothing.
  await pm(act, "POST", body, 200, key);
  await pm(act, "POST", { ...body, amountPaise: 100 }, 409);
  const after = await pm(path);
  assert.deepEqual(
    [after.status, after.amount, after.asked, after.decision.word],
    ["Approved", 930000, 1860000, "Reduced"],
  );
  assert.equal(after.decision.words, reason);
  assert.equal(after.answer.words, "Concrete came stiff from your plant");
  assert.equal(after.history.filter((h) => h.what === "Reduced").length, 1);
  assert.equal(
    one(
      "SELECT count(*) n FROM wf_outbox WHERE event='ctr.debitnote.approved' AND payload LIKE '%SDN-0003%'",
    ).n,
    1,
  );
  assert.equal(
    (await pm(path + "/print?view=pages")).faults,
    0,
  );
  assert.equal(
    (await pm(path + "/print")).subarray(0, 4).toString(),
    "%PDF",
  );
  // Offered to the next bill of the order, and to one bill only.
  const fin = await login("lakshmi.v"),
    first = await qs("ctr/sub-bills/SRA-0001");
  const flow = "workflow/protocol?docType=CTR_SUB_BILL&docId=" + first.id;
  await fin(
    "workflow/tasks/" + (await fin(flow)).taskId + "/act",
    "POST",
    { action: "approve", comment: "Checked" },
  );
  const credits = (ref) =>
    db
      .prepare(
        "SELECT cost_code,amount_paise FROM bud_cost_entries WHERE doc_no=? AND amount_paise<0 AND cost_code='LAB-SKL' ORDER BY amount_paise",
      )
      .all(ref)
      .map((r) => ({ ...r }));
  assert.deepEqual(credits("SRA-0001"), [
    { cost_code: "LAB-SKL", amount_paise: -450000 },
  ]);
  // More measured work for the next bill.
  const m = one("SELECT * FROM ctr_measurements WHERE reference='JMS-0001'"),
    l = one(
      "SELECT * FROM ctr_measurement_lines WHERE measurement_id=? ORDER BY position LIMIT 1",
      m.id,
    );
  copy("ctr_measurements", { ...m, id: "next", reference: "JMS-0099" });
  copy("ctr_measurement_lines", { ...l, id: "next-1", measurement_id: "next" });
  const preview = await qs("ctr/sub-bills/preview", "POST", {
    workOrderId: "WOP-0001",
    kind: "RA",
    lineIds: ["next-1"],
  });
  const taken = preview.rows.filter((x) => x.code === "DEBIT");
  assert.ok(taken.some((x) => x.source === "SDN-0003" && x.amount === 930000));
  assert.ok(!taken.some((x) => x.source === "SDN-0002"));
  const bill = await qs(
    "ctr/sub-bills",
    "POST",
    {
      workOrderId: "WOP-0001",
      kind: "RA",
      lineIds: ["next-1"],
      invoice: { number: "BC/RA-19", date: "2026-12-18" },
    },
    201,
  );
  assert.equal((await pm(path)).status, "On bill");
  assert.equal((await pm(path)).bill.reference, bill.reference);
  assert.equal(entry(), 1);
  assert.equal(
    one("SELECT backcharge_status FROM qa_ncrs WHERE reference='NCR-0019'")
      .backcharge_status,
    "PENDING",
  );
  await qs("ctr/sub-bills/" + bill.id + "/submit", "POST", {
    version: bill.version,
  });
  advance(61000);
  for (const user of [await login("kiran.j"), pm, fin]) {
    const url = "workflow/protocol?docType=CTR_SUB_BILL&docId=" + bill.id;
    await user(
      "workflow/tasks/" + (await user(url)).taskId + "/act",
      "POST",
      { action: "approve", comment: "Checked", acceptDifference: true },
      200,
    );
  }
  assert.equal(noteRow("SDN-0003").bill_id, bill.id);
  assert.ok(
    credits(bill.reference).some((c) => c.amount_paise === -930000),
  );
  assert.equal(
    one(
      "SELECT count(*) n FROM core_posting_queue WHERE event_name='ctr.post.debit_note' AND doc_no=? AND amount_paise=930000",
      bill.reference,
    ).n,
    1,
  );
  assert.equal(
    one("SELECT backcharge_status FROM qa_ncrs WHERE reference='NCR-0019'")
      .backcharge_status,
    "POSTED",
  );
  assert.deepEqual(
    {
      ...one(
        "SELECT bill_json,net_paise,version FROM ctr_bills WHERE reference='SRA-0002'",
      ),
    },
    { ...unrelated },
  );
});
test("The Project Director joins from one lakh, and tax follows its setting", async () => {
  const se = await login("kiran.j"),
    pm = await login("ramesh.p"),
    pd = await login("mahesh.r"),
    small = await acknowledged(se, other(9999999));
  await decide(pm, small.id, {});
  assert.equal((await pm(root + "/" + small.id)).status, "Approved");
  advance(61000);
  db.prepare(
    `INSERT INTO ctr_options(id,company_id,project_id,created_at,created_by,updated_at,updated_by,key,value,reason)
     VALUES('recovery-tax','CLS','LVR-A','2026-12-18','CLS:lakshmi.v','2026-12-18','CLS:lakshmi.v','ctr.tax.gst_on_recoveries','1','Adviser')`,
  ).run();
  const big = await acknowledged(se, other(10000000));
  assert.equal(big.tax, 1800000);
  const step = await decide(pm, big.id, {});
  assert.equal(step.status, "SUBMITTED");
  assert.equal(noteRow(big.reference).state, "SUBMITTED");
  await decide(pm, big.id, {}, 403);
  await decide(pd, big.id, {});
  const done = await pd(root + "/" + big.id);
  assert.deepEqual([done.status, done.tax], ["Approved", 1800000]);
  assert.equal(
    (await pd(root + "/" + big.id + "/print?view=pages")).faults,
    0,
  );
  db.prepare("DELETE FROM ctr_options WHERE id='recovery-tax'").run();
  // On a bill the tax is taken with the note. The cost code gets the amount.
  copy("ctr_measurements", {
    ...one("SELECT * FROM ctr_measurements WHERE id='next'"),
    id: "tax",
    reference: "JMS-0098",
  });
  copy("ctr_measurement_lines", {
    ...one("SELECT * FROM ctr_measurement_lines WHERE id='next-1'"),
    id: "tax-1",
    measurement_id: "tax",
  });
  const { rows } = await (
    await login("pavan.r")
  )("ctr/sub-bills/preview", "POST", {
    workOrderId: "WOP-0001",
    kind: "RA",
    lineIds: ["tax-1"],
  });
  const row = rows.find((x) => x.source === big.reference);
  assert.deepEqual([row.amount, row.cost], [11800000, 10000000]);
});
test("An NCR and a safety record bring their cost back by themselves", async () => {
  const qce = await login("deepa.s"),
    se = await login("kiran.j"),
    qs = await login("pavan.r"),
    pm = await login("ramesh.p"),
    order = one("SELECT * FROM ctr_work_orders WHERE reference='WOP-0001'"),
    partner = one(
      "SELECT partner_id FROM ctr_subcontractors WHERE id=?",
      order.subcontractor_id,
    ).partner_id,
    item = one(
      "SELECT id FROM ctr_work_order_items WHERE work_order_id=? ORDER BY position LIMIT 1",
      order.id,
    ).id;
  const ncr = await qce(
    "qa/ncrs",
    "POST",
    {
      projectId: "LVR-A",
      originKind: "OTHER",
      kind: "WORKMANSHIP",
      location: "Slab 13",
      defect: "Cold joint",
      severity: "MAJOR",
      workOrderItemId: item,
      photoIds: [photo("deepa.s")],
    },
    201,
  );
  // The cost comes from the lines of the repair, at the approved rates.
  const mason = one("SELECT daily_paise d FROM hr_wages WHERE project_id='LVR-A' AND trade='Mason'").d,
    cost = (days, status) =>
      qce(
        "qa/ncrs/" + ncr.id + "/cost",
        "PUT",
        {
          version: one("SELECT version v FROM qa_ncrs WHERE id=?", ncr.id).v,
          labour: [{ trade: "Mason", daysMilli: days * 1000 }],
        },
        status,
      );
  await cost(4);
  assert.equal(one("SELECT backcharge_status b FROM qa_ncrs WHERE id=?", ncr.id).b, "PENDING");
  const open = () =>
      qce("qa/ncrs/backcharges?projectId=LVR-A&status=PENDING"),
    reference = (await open()).rows.find((n) => n.id === ncr.id).debitNote;
  let note = await qs(root + "/" + reference);
  assert.deepEqual(
    [note.status, note.kind, note.amount, note.maker, note.photos.length],
    ["Draft", "NCR_REWORK", 4 * mason, "Pavan R", 1],
  );
  // The cost of the NCR is the cost of the draft.
  await cost(3);
  note = await qs(root + "/" + reference);
  assert.equal(note.amount, 3 * mason);
  await se(
    root,
    "POST",
    {
      ...other(1),
      kind: "NCR_REWORK",
      working: { ncrId: ncr.id },
    },
    409,
  );
  advance(61000);
  await qs(root + "/" + note.id + "/send", "POST", {});
  await cost(1, 409);
  await qs(root + "/" + note.id + "/dispute", "POST", { remark: "Not ours" });
  await decide(pm, note.id, { action: "reject", comment: "Pump broke down" });
  const back = one("SELECT * FROM qa_ncrs WHERE id=?", ncr.id);
  assert.deepEqual(
    [back.backcharge_status, back.backcharge_reason],
    ["PENDING", "Pump broke down"],
  );
  // Given back: it can be claimed again.
  await se(
    root,
    "POST",
    { ...other(1), kind: "NCR_REWORK", working: { ncrId: ncr.id } },
    201,
  );
  const record = {
    projectId: "LVR-A",
    day: "2026-12-18",
    location: "Tower B",
    finding: "Work at height without a harness",
    severity: "HIGH",
    partnerId: partner,
    penaltyPaise: 50000,
    penaltyReason: "No harness",
  };
  const seen = await se(
    "hse/observations",
    "POST",
    { ...record, reference: "HSO-1" },
    201,
  );
  const penalty = await qs(root + "/" + seen.debitNote);
  assert.deepEqual(
    [penalty.kind, penalty.amount, penalty.status, penalty.costCode],
    ["SAFETY_PENALTY", 50000, "Draft", null],
  );
  await se("hse/observations", "POST", { ...record, reference: "HSO-1" }, 409);
  // The table of the work order wins over the amount of the record.
  db.prepare("UPDATE ctr_work_orders SET order_detail=? WHERE id=?").run(
    JSON.stringify({ terms: { penalties: "No harness = 1000" } }),
    order.id,
  );
  const table = await se(
    "hse/observations",
    "POST",
    { ...record, reference: "HSO-2" },
    201,
  );
  assert.equal((await qs(root + "/" + table.debitNote)).amount, 100000);
  db.prepare("UPDATE ctr_work_orders SET order_detail=? WHERE id=?").run(
    order.order_detail,
    order.id,
  );
  const none = await se(
    "hse/observations",
    "POST",
    { ...record, reference: "HSO-3", penaltyPaise: 0 },
    201,
  );
  assert.equal(none.debitNote, null);
  db.prepare(
    `INSERT INTO ctr_options(id,company_id,project_id,created_at,created_by,updated_at,updated_by,key,value,reason)
     VALUES('no-penalty','CLS','LVR-A','2026-12-18','CLS:anil.m','2026-12-18','CLS:anil.m','ctr.opt.safety_penalty','false','Off')`,
  ).run();
  const off = await se(
    "hse/observations",
    "POST",
    { ...record, reference: "HSO-4" },
    201,
  );
  assert.equal(off.debitNote, null);
  assert.equal(
    // The observations of Safety itself stand in the same list (ERP-115).
    (await se("hse/observations?projectId=LVR-A")).rows.filter((r) => r.older).length,
    4,
  );
});
test("Rights are checked by the server on every call", async () => {
  const store = await login("suresh.k"),
    nh = await login("gopal.k"),
    qs = await login("pavan.r"),
    commercial = await login("anil.m");
  for (const [method, path, right, , status] of ctrRoutes.filter(([, path]) =>
    path.startsWith("/ctr/debit-notes"),
  )) {
    assert.match(right, /^ctr\.debitnote\.(view|create)$/);
    assert.ok(!status || status === 201);
    const url = path.slice(1).replace(":id", "SDN-0002");
    await store(
      url + (method === "get" ? "?projectId=LVR-A" : ""),
      method.toUpperCase(),
      method === "get" ? undefined : other(1),
      403,
    );
  }
  await nh(root + "/SDN-0002", "GET", undefined, 403);
  await nh(root + "?projectId=LVR-A", "GET", undefined, 403);
  await commercial(root, "POST", other(1), 403);
  await qs(root + "/SDN-9999", "GET", undefined, 404);
  await qs("hse/observations?projectId=LVR-A", "GET", undefined, 403);
  const choices = await qs(
    root + "/choices?projectId=LVR-A&workOrderId=WOP-0001",
  );
  assert.ok(choices.machines.length > 5 && choices.costCodes.length > 5);
  assert.ok(!choices.kinds.some((k) => k.code === "DELAY"));
  const pm = await login("ramesh.p");
  assert.deepEqual(
    (await pm(root + "/choices?projectId=LVR-A")).kinds.map((k) => k.code),
    ["DELAY", "WAGES_ON_BEHALF"],
  );
  const pd = await login("mahesh.r");
  assert.deepEqual(
    (await pd(root + "/choices?projectId=LVR-A")).kinds.map((k) => k.code),
    ["DELAY"],
  );
});
