import test from "node:test";
import assert from "node:assert/strict";
import { db, actor } from "./helpers/catchup.js";
import {
  all,
  awaited,
  check,
  cost,
  decide,
  inside,
  itemRow,
  key,
  lake,
  moment,
  order,
  photo,
  postIt,
  receive,
  refuses,
  row,
  stock,
  storeId,
  submit,
  use,
  vendorId,
} from "./helpers/receipts.js";
import {
  askForOrder,
  noOrderStart,
  oneGrn,
} from "../src/server/modules/inv/grns.js";
import {
  billState,
  candidates,
  closeGrn,
  giveFacts,
  linkOrder,
  listNoPo,
  returnGrn,
  reverseLink,
  stopUse,
  useAgain,
} from "../src/server/modules/inv/noPo.js";
import { remindNoPo } from "../src/server/modules/inv/reminders.js";
import { invNeeds } from "../src/server/modules/inv/home.js";
import { oneOrder } from "../src/server/modules/proc/orders.js";
const evening = moment("2026-12-18T10:50:00Z"),
  next = moment("2026-12-19T05:00:00Z"),
  approval = moment("2026-12-21T05:00:00Z"),
  later = moment("2026-12-22T05:00:00Z"),
  sand = "M-sand",
  yard = "LVR-YD",
  // 45000: the first aid of a closed incident of the demo (ERP-123).
  start = [15332301000, 80649000 + 45000];
const see = (id, who = "ramesh.p", deps = approval) =>
  oneGrn(deps, actor(who), id);
const reminders = (id, day) =>
  all(
    "SELECT u.login FROM inv_no_po_reminders r JOIN iam_users u ON u.id=r.user_id WHERE r.grn_id=? AND r.day=? ORDER BY u.login",
    id,
    day,
  ).map((r) => r.login);
const needs = (deps, who) =>
  invNeeds(deps, actor(who), lake).filter((n) => n.id.startsWith("inv-no-po"));
const remind = (deps) =>
  remindNoPo(deps, { companyId: "CLS", userId: "scheduler" });
const paymentTermId = row(
  "SELECT payment_term_id t FROM proc_orders WHERE reference='PO-0398'",
).t;
const makeOrder = (deps, grn, line = {}, more = {}) =>
  order(deps, "sunil.t", {
    projectId: lake,
    vendorId: vendorId("SKA"),
    paymentTermId,
    reason: "Material came on " + grn.receivedOn + " before the PO",
    forReceipts: grn.lines.map((l) => l.id),
    lines: [
      {
        wbsCode: "LVR-A.01",
        itemCode: itemRow(sand).code,
        quantityMilli: 100000,
        ratePaise: 115000,
        schedule: [
          {
            dueOn: "2026-12-31",
            quantityMilli: line.quantityMilli ?? 100000,
          },
        ],
        ...line,
      },
    ],
    ...more,
  });
function approve(deps, o) {
  for (const who of ["rajesh.b", "ramesh.p", "lakshmi.v"]) {
    if (oneOrder(deps, actor(who), o.id).state !== "SUBMITTED") return;
    decide(deps, who, o.route, o.id);
  }
}
const entriesOf = (docNo) =>
  all(
    "SELECT kind,amount_paise,quantity_milli FROM bud_cost_entries WHERE doc_no=? ORDER BY rowid",
    docNo,
  );
test("the walk, figure by figure", () => {
  inside(() => {
    assert.deepEqual(stock(yard, sand)[0], 34000);
    const { id } = receive(evening, "naresh.p", {
      storeId: storeId(yard),
      withoutOrder: true,
      kind: "PO_TO_COME",
      vendorId: vendorId("SKA"),
      orderedBy: actor("sunil.t").userId,
      lines: [
        {
          itemCode: itemRow(sand).code,
          deliveredMilli: 100000,
          wbsCode: "LVR-A.01",
        },
      ],
    });
    refuses(
      () => postIt(evening, "naresh.p", id),
      422,
      /Add the challan photo/,
    );
    photo(evening, "naresh.p", id);
    postIt(evening, "naresh.p", id);
    const got = check(evening, "kiran.j", id);
    assert.deepEqual(
      [got.state, got.label, see(id).amountPaise],
      ["POSTED", "PO awaited", 11200000],
    );
    assert.deepEqual(
      [see(id).lines[0].ratePaise, see(id).lines[0].rateWord],
      [112000, "Budget rate"],
    );
    assert.deepEqual(stock(yard, sand), [134000, 15008000]);
    assert.deepEqual(cost(), [start[0], start[1] + 11200000]);
    // Nobody but the Site Engineer was asked.
    assert.equal(
      row(
        "SELECT count(*) n FROM wf_instances WHERE doc_id=? AND doc_type='INV_GRN_EXCEPTION'",
        id,
      ).n,
      0,
    );
    // Told at once: the buyer, who also ordered it, and the Project Manager.
    assert.deepEqual(reminders(id, "2026-12-18"), ["ramesh.p", "sunil.t"]);
    const [told] = needs(evening, "sunil.t");
    assert.equal(
      told.title,
      "Material came without a PO. Get the PO ready and link it here.",
    );
    assert.match(told.detail, /100\.000 m³ M-sand.*day 0.*bill waits/);
    // The next day: used, billed, reminded.
    use(next, yard, sand, 60000, "LVR-A.01", "ISS-WALK");
    assert.deepEqual(stock(yard, sand), [74000, 8288000]);
    assert.equal(see(id).lines[0].usedMilli, 60000);
    remind(moment("2026-12-19T03:59:00Z"));
    assert.deepEqual(reminders(id, "2026-12-19"), []);
    remind(moment("2026-12-19T04:00:00Z"));
    remind(next);
    assert.deepEqual(reminders(id, "2026-12-19"), ["sunil.t"]);
    assert.match(
      needs(next, "sunil.t")[0].detail,
      /day 1 · 60\.000 m³ used · No PO yet/,
    );
    assert.equal(needs(next, "ramesh.p").length, 0);
    assert.deepEqual(
      billState(next, actor("lakshmi.v"), id).lines.map((l) => [
        l.word,
        l.quantityMilli,
      ]),
      [["PO awaited", 100000]],
    );
    // The order of the receipt. The gate sees the material once.
    const o = makeOrder(next, see(id));
    assert.deepEqual(
      o.receipts.map((r) => [r.quantityMilli, r.linked]),
      [[100000, false]],
    );
    submit(next, "sunil.t", o.id);
    assert.equal(see(id).noPo.where, o.reference + " · Waiting for approval");
    decide(approval, "rajesh.b", o.route, o.id);
    decide(approval, "ramesh.p", o.route, o.id);
    assert.deepEqual(cost(), [start[0], start[1] + 11200000]);
    decide(approval, "lakshmi.v", o.route, o.id);
    const linked = see(id);
    assert.deepEqual(cost(), [start[0], start[1] + 11500000]);
    assert.deepEqual(stock(yard, sand), [74000, 8453672]);
    assert.deepEqual(
      linked.links.map((l) => [
        l.state,
        l.differencePaise,
        l.stockPaise,
        l.usedPaise,
      ]),
      [["ACTIVE", 300000, 165672, 134328]],
    );
    assert.deepEqual(
      all(
        "SELECT doc_no,wbs_code,value_paise FROM inv_rate_effects ORDER BY rowid",
      ),
      [{ doc_no: "ISS-WALK", wbs_code: "LVR-A.01", value_paise: 134328 }],
    );
    assert.deepEqual(entriesOf(linked.reference), [
      { kind: "ACTUAL", amount_paise: 11200000, quantity_milli: 100000 },
      { kind: "REPLACED", amount_paise: 11200000, quantity_milli: 100000 },
      { kind: "ACTUAL", amount_paise: 11500000, quantity_milli: 100000 },
    ]);
    const line = row("SELECT * FROM proc_order_lines WHERE order_id=?", o.id);
    assert.equal(line.received_milli, 100000);
    assert.equal(
      row(
        "SELECT state FROM proc_order_schedules WHERE order_line_id=?",
        line.id,
      ).state,
      "RECEIVED",
    );
    assert.deepEqual(
      all(
        "SELECT event_name,amount_paise FROM core_posting_queue WHERE doc_no=? ORDER BY rowid",
        linked.reference,
      ),
      [
        { event_name: "inv.grn.posted", amount_paise: 11200000 },
        { event_name: "inv.grn.order_linked", amount_paise: 300000 },
      ],
    );
    assert.equal(
      billState(approval, actor("lakshmi.v"), id).lines[0].word,
      "Linked",
    );
    assert.equal(linked.noPo.settled, true);
    remind(later);
    assert.deepEqual(reminders(id, "2026-12-22"), []);
    assert.equal(needs(later, "sunil.t").length, 0);
    // A second press changes nothing.
    linkOrder(approval, actor("sunil.t"), id, {
      lineId: linked.lines[0].id,
      orderLineId: line.id,
    });
    assert.deepEqual(stock(yard, sand), [74000, 8453672]);
    assert.equal(entriesOf(linked.reference).length, 3);
    assert.equal(
      row(
        "SELECT count(*) n FROM wf_outbox WHERE event='inv.grn.posted' AND json_extract(payload,'$.docNo')=?",
        linked.reference,
      ).n,
      1,
    );
  });
});
const room = (paise, milli = 100000) =>
  db
    .prepare(
      "UPDATE bud_lines SET amount_paise=?,quantity_milli=? WHERE project_id='LVR-A' AND resource='M-sand'",
    )
    .run(paise, milli);
test("the budget needs room for the material once, not twice", () => {
  inside(() => {
    const { id } = awaited(evening);
    room(11500000);
    const o = makeOrder(next, see(id));
    submit(next, "sunil.t", o.id);
    approve(approval, o);
    assert.equal(see(id).links[0].state, "ACTIVE");
    assert.deepEqual(cost(), [start[0], start[1] + 11500000]);
  });
  inside(() => {
    const { id } = awaited(evening);
    room(11499900);
    const o = makeOrder(next, see(id));
    refuses(() => submit(next, "sunil.t", o.id), 409, /./);
    assert.match(
      see(id, "ramesh.p", next).noPo.where,
      /PO waits for a budget revision/,
    );
    assert.deepEqual(see(id, "ramesh.p", next).noPo.whose, [
      "Sunil T",
      "Sravani T",
    ]);
  });
  // The room went away between the two approvals: nothing is kept.
  inside(() => {
    const { id } = awaited(evening),
      o = makeOrder(next, see(id));
    submit(next, "sunil.t", o.id);
    decide(approval, "rajesh.b", o.route, o.id);
    decide(approval, "ramesh.p", o.route, o.id);
    room(11499900);
    refuses(() => decide(approval, "lakshmi.v", o.route, o.id), 409, /./);
    assert.deepEqual(cost(), [start[0], start[1] + 11200000]);
    assert.equal(see(id).links[0].state, "PLANNED");
    assert.equal(entriesOf(see(id).reference).length, 1);
  });
});
test("an open order is offered first, and an expected order links by itself", () => {
  inside(() => {
    const stone = itemRow("20 mm aggregate"),
      offered = noOrderStart(evening, actor("naresh.p"), {
        projectId: lake,
        item: stone.code,
        vendorId: vendorId("SKA"),
      }).orders;
    assert.deepEqual(
      [offered[0].reference, offered[0].approved, !!offered[0].scheduleId],
      ["PO-0398", true, true],
    );
    const o = order(evening, "sunil.t", {
      projectId: lake,
      vendorId: vendorId("SKA"),
      paymentTermId,
      reason: "Sand for the slab of Tower B",
      lines: [
        {
          wbsCode: "LVR-A.01",
          itemCode: itemRow(sand).code,
          quantityMilli: 100000,
          ratePaise: 115000,
          schedule: [{ dueOn: "2026-12-31", quantityMilli: 100000 }],
        },
      ],
    });
    const { orders } = noOrderStart(evening, actor("naresh.p"), {
      projectId: lake,
      item: itemRow(sand).code,
    });
    const wait = orders.find((x) => x.orderId === o.id);
    assert.equal(wait.approved, false);
    const { id } = awaited(evening, {}, { orderLineId: o.lines[0].id });
    assert.deepEqual(
      [see(id).lines[0].ratePaise, see(id).lines[0].rateSource],
      [115000, "EXPECTED_ORDER"],
    );
    submit(next, "sunil.t", o.id);
    approve(approval, o);
    assert.deepEqual(
      see(id).links.map((l) => [l.state, l.differencePaise]),
      [["ACTIVE", 0]],
    );
    assert.deepEqual(cost(), [start[0], start[1] + 11500000]);
  });
});
test("an order without the receipt asks whether it is for it", () => {
  inside(() => {
    const { id, reference } = awaited(evening),
      o = makeOrder(next, see(id), {}, { forReceipts: undefined });
    assert.deepEqual(
      o.maybeFor.map((r) => [r.reference, r.openMilli]),
      [[reference, 100000]],
    );
  });
});
test("a lower order links its quantity and tolerance, a higher one stays open", () => {
  inside(() => {
    const { id } = awaited(evening),
      o = makeOrder(next, see(id), { quantityMilli: 60000 });
    submit(next, "sunil.t", o.id);
    approve(approval, o);
    const now = see(id);
    assert.deepEqual(
      [now.links[0].quantityMilli, now.noPo.openMilli, now.noPo.settled],
      [61200, 38800, false],
    );
    // 61.200 at 1,150.00 and 38.800 at 1,120.00.
    assert.deepEqual(cost()[1] - start[1], 7038000 + 4345600);
    assert.equal(cost()[0], start[0]);
    remind(later);
    assert.ok(reminders(id, "2026-12-22").includes("sunil.t"));
    assert.deepEqual(
      billState(approval, actor("lakshmi.v"), id).lines.map((l) => [
        l.word,
        l.quantityMilli,
      ]),
      [
        ["PO awaited", 38800],
        ["Linked", 61200],
      ],
    );
  });
  inside(() => {
    const { id } = awaited(evening),
      o = makeOrder(next, see(id), { quantityMilli: 150000 });
    submit(next, "sunil.t", o.id);
    approve(approval, o);
    const l = row("SELECT * FROM proc_order_lines WHERE order_id=?", o.id);
    assert.deepEqual([l.quantity_milli, l.received_milli], [150000, 100000]);
    assert.equal(see(id).noPo.settled, true);
    // 50.000 m³ stay committed.
    assert.equal(cost()[0] - start[0], 5750000);
  });
});
test("another item, supplier or unit is not linked and says what differs", () => {
  inside(() => {
    const { id } = awaited(evening),
      grn = see(id),
      stone = row(
        "SELECT l.id FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.reference='PO-0398'",
      ).id,
      link = (orderLineId, who = "sunil.t") =>
        linkOrder(next, actor(who), id, {
          lineId: grn.lines[0].id,
          orderLineId,
        });
    refuses(() => link(stone), 422, /Another item: the order is for 20 mm/);
    const o = makeOrder(
      next,
      grn,
      {},
      { forReceipts: undefined, vendorId: vendorId("DTT") },
    );
    refuses(() => link(o.lines[0].id), 422, /Another supplier/);
    db.prepare("UPDATE proc_order_lines SET unit='MT' WHERE order_id=?").run(
      o.id,
    );
    db.prepare("UPDATE proc_orders SET vendor_id=? WHERE id=?").run(
      vendorId("SKA"),
      o.id,
    );
    refuses(() => link(o.lines[0].id), 422, /unit|conver/i);
    refuses(() => link(stone, "ramesh.p"), 403, /./);
  });
});
test("whoever received the material cannot make its order", () => {
  inside(() => {
    const { id } = awaited(evening);
    db.prepare("UPDATE inv_grns SET created_by=? WHERE id=?").run(
      actor("sunil.t").userId,
      id,
    );
    refuses(() => makeOrder(next, see(id)), 403, /cannot make its order/);
  });
});
test("the same challan of the same supplier comes once", () => {
  inside(() => {
    const { reference } = awaited(evening, { challanNo: "SAND/77" });
    refuses(
      () => awaited(evening, { challanNo: "sand/77" }),
      422,
      new RegExp("received already: " + reference),
    );
  });
});
test("work and rate may be missing, and are given later", () => {
  inside(() => {
    db.prepare(
      "UPDATE bud_lines SET rate_paise=0 WHERE project_id='LVR-A' AND resource='M-sand'",
    ).run();
    db.prepare("UPDATE inv_stock SET value_paise=0 WHERE item_id=?").run(
      itemRow(sand).id,
    );
    const { id } = awaited(evening, {}, { wbsCode: undefined }),
      grn = see(id),
      [line] = grn.lines;
    assert.deepEqual(
      [line.ratePaise, line.rateWord, line.wbsCode],
      [0, "Rate to be given", null],
    );
    assert.equal(
      row("SELECT wbs_code w FROM bud_cost_entries WHERE event_id=?", line.id)
        .w,
      "NOT-GIVEN",
    );
    assert.equal(grn.noPo.where, "Work to be given");
    assert.ok(
      listNoPo(evening, actor("sunil.t"), { projectId: lake }).rows[0]
        .rateToGive,
    );
    const give = (who, body) => giveFacts(next, actor(who), id, body);
    refuses(
      () => give("ramesh.p", { rates: [{ lineId: line.id, ratePaise: 1 }] }),
      403,
      /Procurement/,
    );
    give("sunil.t", { rates: [{ lineId: line.id, ratePaise: 110000 }] });
    assert.deepEqual(cost()[1] - start[1], 11000000);
    assert.deepEqual(stock(yard, sand), [134000, 11000000]);
    give("ramesh.p", { work: [{ lineId: line.id, wbsCode: "LVR-A.01" }] });
    assert.deepEqual(cost()[1] - start[1], 11000000);
    assert.equal(see(id).noPo.where, "No PO yet");
    // The order still finds the whole value once.
    const o = makeOrder(next, see(id));
    submit(next, "sunil.t", o.id);
    approve(approval, o);
    assert.deepEqual(cost(), [start[0], start[1] + 11500000]);
  });
});
test("a typed item and supplier wait for their codes", () => {
  inside(() => {
    const { id } = receive(evening, "naresh.p", {
      storeId: storeId(yard),
      withoutOrder: true,
      kind: "PO_TO_COME",
      supplierName: "Sample Sand Suppliers",
      supplierPhone: "9000000001",
      lines: [{ itemName: "Plaster sand", unit: "m³", deliveredMilli: 5000 }],
    });
    photo(evening, "naresh.p", id);
    refuses(() => postIt(evening, "naresh.p", id), 422, /Item code to come/);
    const { typed } = see(id);
    giveFacts(evening, actor("sunil.t"), id, {
      items: [{ id: typed[0].id, itemCode: itemRow(sand).code }],
    });
    postIt(evening, "naresh.p", id);
    check(evening, "kiran.j", id);
    assert.equal(see(id).noPo.where, "Supplier to add");
    giveFacts(evening, actor("sunil.t"), id, { vendorId: vendorId("SKA") });
    assert.equal(see(id).vendor, "Sai Krishna Aggregates");
  });
});
test("a refused order leaves the receipt waiting", () => {
  inside(() => {
    const { id } = awaited(evening),
      o = makeOrder(next, see(id));
    submit(next, "sunil.t", o.id);
    decide(approval, "rajesh.b", o.route, o.id, "reject");
    assert.deepEqual(see(id).links, []);
    assert.equal(see(id).noPo.where, "No PO yet");
    assert.deepEqual(cost(), [start[0], start[1] + 11200000]);
  });
});
test("what is left goes back at the value it came in with", () => {
  inside(() => {
    const { id } = awaited(evening),
      [line] = see(id).lines;
    use(next, yard, sand, 60000, "LVR-A.01");
    const back = (quantityMilli) =>
      returnGrn(
        next,
        actor("naresh.p"),
        id,
        {
          lineId: line.id,
          quantityMilli,
          reason: "The order was refused",
          vehicleNo: "TS 07 1",
        },
        key(),
      );
    refuses(() => back(40000), 422, /photo/);
    photo(next, "naresh.p", id, "GATE");
    refuses(() => back(40001), 422, /what is left/);
    const [q, v] = stock(yard, sand);
    back(40000);
    assert.deepEqual(stock(yard, sand), [q - 40000, v - 4480000]);
    assert.deepEqual(cost(), [start[0], start[1] + 6720000]);
    assert.equal(see(id).noPo.openMilli, 60000);
    assert.equal(
      row("SELECT count(*) n FROM inv_gate_passes WHERE reference LIKE 'GP-%' AND reference<>'GP-0001'")
        .n,
      1,
    );
    // The used part has no order: closed by four people, the PD the last.
    closeGrn(
      next,
      actor("sunil.t"),
      id,
      {
        lineId: line.id,
        quantityMilli: 60000,
        ratePaise: 100000,
        reason: "The supplier agreed to 1,000",
      },
      key(),
    );
    const c = row("SELECT * FROM inv_grn_closes WHERE grn_id=?", id);
    for (const who of ["ramesh.p", "rajesh.b", "lakshmi.v"]) {
      decide(approval, who, "INV_GRN_CLOSE", c.id);
      assert.equal(see(id).noPo.settled, false);
    }
    decide(approval, "mahesh.r", "INV_GRN_CLOSE", c.id);
    assert.equal(see(id).noPo.settled, true);
    assert.deepEqual(cost(), [start[0], start[1] + 6000000]);
    assert.deepEqual(
      billState(approval, actor("lakshmi.v"), id).lines.map((l) => [
        l.word,
        l.quantityMilli,
      ]),
      [["Closed without a PO", 60000]],
    );
    const s = row(
      "SELECT sum(value_paise) v FROM inv_rate_effects WHERE grn_line_id=?",
      line.id,
    ).v;
    const rate = row(
      "SELECT coalesce(sum(value_paise),0) v FROM inv_stock_moves WHERE doc_type='GRN_RATE'",
    ).v;
    assert.equal(s + rate, -720000);
  });
});
test("after the store is empty the whole correction belongs to the work", () => {
  inside(() => {
    const { id } = awaited(evening);
    use(next, yard, sand, stock(yard, sand)[0], "LVR-A.01");
    const o = makeOrder(next, see(id));
    submit(next, "sunil.t", o.id);
    approve(approval, o);
    const [l] = see(id).links;
    assert.deepEqual([l.stockPaise, l.usedPaise], [0, 300000]);
    assert.deepEqual(stock(yard, sand), [0, 0]);
  });
});
test("a wrong link comes back with opposite rows", () => {
  inside(() => {
    const { id } = awaited(evening),
      before = stock(yard, sand),
      o = makeOrder(next, see(id));
    submit(next, "sunil.t", o.id);
    approve(approval, o);
    const [link] = see(id).links;
    const undo = (who, reason) =>
      reverseLink(approval, actor(who), link.id, { reason });
    refuses(() => undo("sunil.t", "It was another truck"), 403, /Manager/);
    refuses(() => undo("rajesh.b", "wrong"), 422, /10 letters/);
    undo("rajesh.b", "It was another truck");
    assert.deepEqual(stock(yard, sand), before);
    assert.deepEqual(cost(), [start[0] + 11500000, start[1] + 11200000]);
    const l = row("SELECT * FROM proc_order_lines WHERE order_id=?", o.id);
    assert.equal(l.received_milli, 0);
    assert.equal(see(id).noPo.settled, false);
    // And may be linked again.
    linkOrder(approval, actor("sunil.t"), id, {
      lineId: see(id).lines[0].id,
      orderLineId: l.id,
    });
    assert.deepEqual(cost(), [start[0], start[1] + 11500000]);
  });
  inside(() => {
    const { id } = awaited(evening),
      o = makeOrder(next, see(id));
    submit(next, "sunil.t", o.id);
    approve(approval, o);
    db.prepare(
      "UPDATE proc_order_lines SET billed_milli=100000 WHERE order_id=?",
    ).run(o.id);
    refuses(
      () =>
        reverseLink(approval, actor("rajesh.b"), see(id).links[0].id, {
          reason: "It was another truck",
        }),
      409,
      /bill has passed/,
    );
  });
});
test("a cash purchase keeps its approval and is never reminded", () => {
  const cash = () => {
    const { id } = receive(evening, "naresh.p", {
      storeId: storeId(yard),
      withoutOrder: true,
      kind: "CASH",
      supplierName: "Sample Hardware",
      reason: "Small purchase at the shop",
      lines: [
        {
          itemCode: itemRow(sand).code,
          deliveredMilli: 1000,
          ratePaise: 120000,
          wbsCode: "LVR-A.01",
        },
      ],
    });
    photo(evening, "naresh.p", id, "CHALLAN");
    postIt(evening, "naresh.p", id);
    check(evening, "kiran.j", id);
    return id;
  };
  inside(() => {
    const id = cash();
    assert.equal(see(id).state, "SUBMITTED");
    decide(evening, "ramesh.p", "INV_GRN_EXCEPTION", id);
    decide(evening, "rajesh.b", "INV_GRN_EXCEPTION", id);
    assert.equal(see(id).state, "POSTED");
    assert.deepEqual(cost(), [start[0], start[1] + 120000]);
    remind(next);
    assert.deepEqual(reminders(id, "2026-12-18"), []);
    assert.deepEqual(reminders(id, "2026-12-19"), []);
  });
  inside(() => {
    const id = cash();
    askForOrder(
      evening,
      actor("ramesh.p"),
      id,
      { reason: "Needs a PO" },
      key(),
    );
    const grn = see(id);
    assert.deepEqual([grn.state, grn.label], ["POSTED", "PO awaited"]);
    assert.ok(reminders(id, "2026-12-18").includes("sunil.t"));
  });
});
test("the Project Manager stops the use, and allows it again", () => {
  inside(() => {
    const { id } = awaited(evening),
      most = stock(yard, sand)[0],
      issue = () => use(next, yard, sand, most, "LVR-A.01");
    refuses(
      () => stopUse(next, actor("sunil.t"), id, { reason: "Dust in the sand" }),
      403,
      /./,
    );
    stopUse(next, actor("ramesh.p"), id, { reason: "Dust in the sand" });
    refuses(issue, 422, /stopped by the Project Manager: Dust in the sand/);
    useAgain(next, actor("ramesh.p"), id);
    issue();
  });
});
test("with use before the PO Off the material waits for the PM", () => {
  inside(() => {
    db.prepare(
      "INSERT INTO ui_options(id,company_id,code,enabled,created_at,created_by,updated_at,updated_by) VALUES('off-1','CLS','inv.opt.use_before_po',0,'x','x','x','x')",
    ).run();
    const { id } = awaited(evening),
      issue = () => use(next, yard, sand, stock(yard, sand)[0], "LVR-A.01");
    refuses(issue, 422, /waits for the Project Manager's OK/);
    useAgain(next, actor("ramesh.p"), id);
    issue();
  });
});
test("with the option Off nothing posts before the exception", () => {
  inside(() => {
    db.prepare(
      "INSERT INTO ui_options(id,company_id,code,enabled,created_at,created_by,updated_at,updated_by) VALUES('off-2','CLS','inv.opt.no_po_receipt',0,'x','x','x','x')",
    ).run();
    const { id } = awaited(evening);
    assert.equal(see(id).state, "SUBMITTED");
    assert.deepEqual(cost(), start);
    for (const who of ["ramesh.p", "rajesh.b", "mahesh.r"]) {
      assert.equal(see(id).state, "SUBMITTED");
      decide(evening, who, "INV_GRN_EXCEPTION", id);
    }
    assert.equal(see(id).label, "PO awaited");
    assert.deepEqual(cost(), [start[0], start[1] + 11200000]);
  });
});
test("one reminder per person and day; after 48 hours the next person too", (t) => {
  inside(() => {
    const first = awaited(evening),
      second = awaited(evening);
    const sunday = moment("2026-12-20T05:00:00Z"),
      monday = moment("2026-12-21T05:00:00Z");
    remind(next);
    remind(next);
    assert.deepEqual(reminders(first.id, "2026-12-19"), ["sunil.t"]);
    const reads = t.mock.method(db, "prepare");
    const [one, ...more] = needs(next, "sunil.t");
    const remindersRead = reads.mock.calls.filter(({ arguments: [sql] }) =>
      /FROM inv_no_po_reminders/i.test(sql),
    );
    assert.equal(remindersRead.length, 1);
    reads.mock.restore();
    assert.ok(one.detail.includes(first.reference));
    assert.ok(one.detail.includes(second.reference));
    assert.equal(one.title, "2 materials came without a PO");
    assert.equal(more.length, 0);
    remind(sunday);
    remind(monday);
    assert.deepEqual(reminders(second.id, "2026-12-21"), [
      "rajesh.b",
      "sunil.t",
    ]);
  });
});
test("the link sheet shows the difference before anything is written", () => {
  inside(() => {
    const { id } = awaited(evening);
    use(next, yard, sand, 60000, "LVR-A.01");
    const o = makeOrder(next, see(id), {}, { forReceipts: undefined }),
      moves = row("SELECT count(*) n FROM inv_stock_moves").n,
      [line] = candidates(next, actor("sunil.t"), id).lines,
      first = line.orders[0];
    assert.deepEqual(
      [first.reference, first.differs, first.fitsMilli],
      [o.reference, "", 100000],
    );
    const { fromPaise, toPaise, stockPaise, usedPaise } = first.preview;
    assert.deepEqual([fromPaise, toPaise], [11200000, 11500000]);
    assert.equal(stockPaise + usedPaise, 300000);
    assert.equal(row("SELECT count(*) n FROM inv_stock_moves").n, moves);
  });
});
