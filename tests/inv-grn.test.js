import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import {
  all,
  check,
  cost,
  decide,
  inside,
  itemRow,
  key,
  lake,
  moment,
  photo,
  postIt,
  receive,
  refuses,
  row,
  stock,
  storeId,
  use,
  vendorId,
} from "./helpers/receipts.js";
import {
  changeGrn,
  expected,
  listGrns,
  oneGrn,
  postGrn,
} from "../src/server/modules/inv/grns.js";
import { releaseLine } from "../src/server/modules/inv/holds.js";
import { vendorRecord } from "../src/server/modules/inv/vendorRecord.js";
import { printGrn } from "../src/server/modules/inv/grnPrint.js";
import { listFollowUps } from "../src/server/modules/proc/followUps.js";
import { seedGrnRows } from "../seeds/demo/inv.js";
const now = moment("2026-12-18T06:00Z");
const load = (dueOn, reference = "PO-0398") =>
  row(
    "SELECT x.*,l.order_id FROM proc_order_schedules x JOIN proc_order_lines l ON l.id=x.order_line_id JOIN proc_orders o ON o.id=l.order_id WHERE o.reference=? AND x.due_on=? AND x.deleted_at IS NULL",
    reference,
    dueOn,
  );
const against = (dueOn, line, body = {}) => {
  const x = load(dueOn);
  return receive(now, "naresh.p", {
    storeId: storeId("LVR-YD"),
    orderId: x.order_id,
    lines: [{ scheduleId: x.id, ...line }],
    ...body,
  });
};
const words = () =>
  listFollowUps(now, actor("rajesh.b"), {})
    .rows.filter((r) => r.reference === "PO-0398")
    .map((r) => [r.dueOn, r.label]);
const facts = (id, who = "ramesh.p") => oneGrn(now, actor(who), id);
test("the demo receipts: value, order, ledger and one posting each", () => {
  const list = listGrns(now, actor("ramesh.p"), { projectId: lake }).rows;
  assert.deepEqual(
    list.map((r) => [
      r.reference,
      r.receivedOn,
      r.acceptedMilli,
      r.valuePaise,
      r.label,
    ]),
    [
      [
        "GRN-0003",
        "2026-12-18",
        140000,
        list[0].valuePaise,
        "Waiting for the challan photo",
      ],
      ["GRN-0002", "2026-12-12", 276200, 40049000, "Posted"],
      ["GRN-0001", "2026-12-05", 280000, 40600000, "Posted"],
    ],
  );
  const second = facts("GRN-0002");
  assert.deepEqual(
    [second.checkedBy, second.receivedBy, second.lines[0].shortMilli],
    ["Kiran J", "Naresh P", 3800],
  );
  assert.deepEqual(words().slice(0, 2), [
    ["2026-12-05", "Received"],
    ["2026-12-12", "Received short 3.800 m³"],
  ]);
  // 45000: the first aid of a closed incident of the demo (ERP-123).
  assert.deepEqual(cost(), [15332301000, 80649000 + 45000]);
  assert.deepEqual(stock("LVR-YD", "20 mm aggregate"), [168200, 24389000]);
  assert.deepEqual(
    all(
      "SELECT doc_no,amount_paise,state FROM core_posting_queue WHERE module='inv' AND doc_type='INV_GRN' ORDER BY doc_no",
    ),
    [
      { doc_no: "GRN-0001", amount_paise: 40600000, state: "WAITING" },
      { doc_no: "GRN-0002", amount_paise: 40049000, state: "WAITING" },
    ],
  );
});
test("the demo receipts are made once", () => {
  assert.equal(seedGrnRows(db, now.config), 0);
});
test("expected loads: due, late, what may be accepted and the approvers", () => {
  const x = expected(now, actor("naresh.p"), { projectId: lake }),
    next = x.rows.find((r) => r.dueOn === "2026-12-19");
  assert.deepEqual(
    [next.openMilli, next.mostMilli, x.tolerancePercent, x.approvers],
    [280000, 285600, 2, ["Ramesh P", "Rajesh B"]],
  );
  assert.deepEqual(
    x.short.map((r) => [r.dueOn, r.openMilli]),
    [["2026-12-12", 3800]],
  );
  // Bags of cement wait for the conversion of the item.
  assert.throws(
    () => expected(now, actor("naresh.p"), { projectId: "NH44-B" }),
    (e) => e.status === 403,
  );
});
test("no challan photo, no post; then one check, one stock, one event", () => {
  inside(() => {
    const id = facts("GRN-0003").id;
    refuses(() => postIt(now, "naresh.p", id), 422, /Add the challan photo/);
    photo(now, "naresh.p", id);
    const pressed = key();
    const asked = postGrn(now, actor("naresh.p"), id, pressed);
    assert.equal(asked.label, "Waiting for the Site Engineer's check");
    assert.deepEqual(stock("LVR-YD", "20 mm aggregate"), [168200, 24389000]);
    refuses(() => check(now, "naresh.p", id), 403, /own receipt/);
    refuses(() => check(now, "ramesh.p", id), 403, /Site Engineer/);
    const done = check(now, "kiran.j", id);
    assert.equal(done.state, "POSTED");
    assert.deepEqual(stock("LVR-YD", "20 mm aggregate"), [308200, 44689000]);
    assert.deepEqual(cost(), [15332301000 - 20300000, 80649000 + 45000 + 20300000]);
    assert.deepEqual(words()[2], ["2026-12-19", "Partly received"]);
    // The second press and a change after posting do nothing.
    postIt(now, "naresh.p", id);
    assert.deepEqual(stock("LVR-YD", "20 mm aggregate"), [308200, 44689000]);
    assert.equal(
      row(
        "SELECT count(*) n FROM wf_outbox WHERE event='inv.grn.posted' AND json_extract(payload,'$.docNo')='GRN-0003'",
      ).n,
      1,
    );
    refuses(
      () => changeGrn(now, actor("naresh.p"), id, { version: done.version }),
      409,
      /cannot be edited/,
    );
  });
});
test("exactly the tolerance posts; one thousandth more needs two approvals", () => {
  inside(() => {
    const { id } = against("2026-12-19", { deliveredMilli: 285600 });
    photo(now, "naresh.p", id);
    postIt(now, "naresh.p", id);
    assert.equal(check(now, "kiran.j", id).state, "POSTED");
  });
  inside(() => {
    const { id } = against("2026-12-19", { deliveredMilli: 285601 });
    photo(now, "naresh.p", id);
    postIt(now, "naresh.p", id);
    const waiting = check(now, "kiran.j", id);
    assert.equal(waiting.state, "SUBMITTED");
    assert.deepEqual(waiting.waitingWith.names, ["Ramesh P"]);
    decide(now, "ramesh.p", "INV_GRN_EXCEPTION", id);
    assert.equal(facts(id).state, "SUBMITTED");
    decide(now, "rajesh.b", "INV_GRN_EXCEPTION", id);
    assert.equal(facts(id).state, "POSTED");
    assert.deepEqual(stock("LVR-YD", "20 mm aggregate")[0], 168200 + 285601);
  });
  inside(() => {
    const { id } = against("2026-12-19", { deliveredMilli: 300000 });
    photo(now, "naresh.p", id);
    postIt(now, "naresh.p", id);
    check(now, "kiran.j", id);
    decide(now, "ramesh.p", "INV_GRN_EXCEPTION", id, "reject");
    assert.equal(facts(id).state, "REJECTED");
    assert.deepEqual(stock("LVR-YD", "20 mm aggregate")[0], 168200);
  });
});
test("short stays open on the order, rejected tells the bills", () => {
  inside(() => {
    refuses(
      () =>
        against("2026-12-19", {
          deliveredMilli: 100000,
          acceptedMilli: 90000,
          rejectedMilli: 6000,
        }),
      422,
      /reason of what was rejected/,
    );
    const { id } = against("2026-12-19", {
      deliveredMilli: 100000,
      acceptedMilli: 90000,
      rejectedMilli: 6000,
      rejectReason: "Wrong size or grade",
    });
    photo(now, "naresh.p", id);
    postIt(now, "naresh.p", id);
    const [line] = check(now, "kiran.j", id).lines;
    assert.deepEqual(
      [line.acceptedMilli, line.shortMilli, line.rejectedMilli],
      [90000, 4000, 6000],
    );
    const told = JSON.parse(
      row(
        "SELECT payload FROM wf_outbox WHERE event='inv.grn.rejected' ORDER BY rowid DESC LIMIT 1",
      ).payload,
    );
    assert.deepEqual(
      [told.quantityMilli, told.amountPaise, told.reason],
      [6000, 870000, "Wrong size or grade"],
    );
    assert.equal(load("2026-12-19").received_milli, 90000);
  });
});
test("a load without its order, a used challan and a vendor on hold are refused", () => {
  inside(() => {
    refuses(
      () =>
        against(
          "2026-12-19",
          { deliveredMilli: 1000 },
          { challanNo: "ska/1187" },
        ),
      422,
      /received already: GRN-0001/,
    );
    db.prepare(
      "UPDATE proc_orders SET state='SUBMITTED' WHERE reference='PO-0398'",
    ).run();
    refuses(
      () => against("2026-12-19", { deliveredMilli: 1000 }),
      422,
      /is not approved/,
    );
  });
  inside(() => {
    db.prepare("UPDATE mdm_items SET in_use=0 WHERE id=?").run(
      itemRow("20 mm aggregate").id,
    );
    refuses(
      () => against("2026-12-19", { deliveredMilli: 1000 }),
      422,
      /not Active/,
    );
  });
});
const cement = (madeOn, more = {}) =>
  receive(now, "naresh.p", {
    storeId: storeId("LVR-MS"),
    withoutOrder: true,
    kind: "PO_TO_COME",
    vendorId: vendorId("KCD"),
    lines: [
      {
        itemCode: itemRow("Cement OPC 53 grade").code,
        deliveredMilli: 20000,
        madeOn,
        ...more,
      },
    ],
  });
test("cement asks its date, makes a lot and an old lot tells the PM", () => {
  inside(() => {
    refuses(() => cement(undefined), 422, /manufacture date/);
    const { id } = cement("2026-10-27");
    photo(now, "naresh.p", id);
    const [line] = postIt(now, "naresh.p", id).lines;
    assert.equal(line.ageDays, 52);
    assert.equal(line.quality, "On quality hold");
    const lot = row("SELECT * FROM inv_lots WHERE source_id=?", line.id);
    assert.deepEqual(
      [lot.made_on, lot.quantity_milli, lot.quality_state],
      ["2026-10-27", 20000, "HOLD"],
    );
    assert.ok(
      row(
        "SELECT 1 FROM ui_work_items WHERE user_id=? AND title=?",
        actor("ramesh.p").userId,
        "Cement OPC 53 grade received 52 days after manufacture",
      ),
    );
  });
});
test("a weighbridge difference over half a percent waits for the check", () => {
  for (const [weighedMilli, state] of [
    [20100, "POSTED"],
    [20101, "SUBMITTED"],
  ])
    inside(() => {
      const { id } = cement("2026-12-10", { weighedMilli });
      photo(now, "naresh.p", id);
      assert.equal(postIt(now, "naresh.p", id).state, state);
    });
});
test("the quality hold blocks an issue until Quality passes the line", () => {
  inside(() => {
    const [before] = stock("LVR-MS", "Cement OPC 53 grade"),
      { id } = cement("2026-12-10");
    photo(now, "naresh.p", id);
    const [line] = postIt(now, "naresh.p", id).lines;
    const issue = () =>
      use(now, "LVR-MS", "Cement OPC 53 grade", before + 1000, "LVR-A.01");
    refuses(issue, 422, /On quality hold/);
    const release = (who, body) =>
      releaseLine(now, actor(who), id, line.id, body);
    refuses(() => release("sunil.t", {}), 403, /Quality Engineer/);
    refuses(
      () => release("ramesh.p", { result: "PASSED", testReport: "T-1" }),
      403,
      /Only Quality/,
    );
    const passed = release("deepa.s", {
      result: "PASSED",
      testReport: "CT-204",
    });
    assert.equal(passed.word, "Test passed");
    issue();
  });
});
test("the vendor record counts and names what is too little to judge", () => {
  const r = vendorRecord(now, actor("sunil.t"), { partnerId: vendorId("SKA") });
  assert.deepEqual(
    [r.receipts, r.onTime, r.late, r.shortPercent, r.rejectedPercent, r.word],
    [2, 2, 0, 0.68, 0, "Too few receipts"],
  );
  inside(() => {
    const { id } = facts("GRN-0003");
    photo(now, "naresh.p", id);
    postIt(now, "naresh.p", id);
    check(now, "kiran.j", id);
    const word = () =>
      vendorRecord(now, actor("sunil.t"), { partnerId: vendorId("SKA") }).word;
    assert.equal(word(), "Good");
    // One of three loads came after its date: 66.67 % on time.
    db.prepare(
      "UPDATE inv_grns SET received_on='2026-12-06' WHERE reference='GRN-0001'",
    ).run();
    assert.equal(word(), "Poor");
  });
});
test("the paper says what the receipt says", async () => {
  const paper = await printGrn(now, actor("naresh.p"), "GRN-0002", {});
  assert.equal(Buffer.from(paper.bytes).subarray(0, 5).toString(), "%PDF-");
  assert.deepEqual(paper.faults ?? [], []);
});
test("the routes answer with the right and refuse without it", async () => {
  const naresh = await login("naresh.p"),
    kavitha = await login("kavitha.n");
  for (const path of [
    "inv/grn/expected?projectId=LVR-A",
    "inv/grn/start?projectId=LVR-A&item=ITM-00123",
    "inv/grns?projectId=LVR-A",
    "inv/grns/GRN-0001",
    "inv/grns/GRN-0001/bill-state",
    "inv/grns/GRN-0001/order-candidates",
    "inv/no-po?projectId=LVR-A",
    "inv/quality-hold?projectId=LVR-A",
    "inv/vendor-record?months=6&partnerId=" + vendorId("SKA"),
  ]) {
    await naresh(path);
    await kavitha(path, "GET", undefined, 403);
  }
  const pdf = await naresh("inv/grns/GRN-0001/print");
  assert.ok(pdf.length > 1000);
  await naresh("inv/grns?projectId=NH44-B", "GET", undefined, 403);
  for (const [path, method = "POST"] of [
    ["inv/grns/GRN-0003", "PATCH"],
    ["inv/grns/GRN-0003/files"],
    ["inv/grns/GRN-0003/post"],
    ["inv/grns/GRN-0003/check"],
    ["inv/grns/GRN-0003/needs-po"],
    ["inv/grns/GRN-0003/vendor-ok"],
    ["inv/grns/GRN-0001/lines/" + facts("GRN-0001").lines[0].id + "/release"],
    ["inv/grns/GRN-0001/no-po", "PATCH"],
    ["inv/grns/GRN-0001/no-po/stop-use"],
    ["inv/grns/GRN-0001/no-po/use-again"],
    ["inv/grns/GRN-0001/no-po/close"],
    ["inv/grns/GRN-0001/return"],
    ["inv/grns/GRN-0001/link-order"],
    ["inv/quality-hold", "PUT"],
  ])
    await kavitha(path, method, {}, 403);
  // An engineer sees the receipt without its value.
  assert.equal(facts("GRN-0001", "kiran.j").amountPaise, null);
  const x = load("2026-12-26"),
    made = await naresh(
      "inv/grns",
      "POST",
      {
        storeId: storeId("LVR-YD"),
        orderId: x.order_id,
        challanNo: "SKA/ROUTE",
        lines: [{ scheduleId: x.id, deliveredMilli: 1000 }],
      },
      201,
    );
  assert.equal(made.reference, "GRN-0004");
});
