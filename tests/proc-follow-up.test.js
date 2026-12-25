import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import { asideReceipts } from "./helpers/asideReceipts.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { withMdm } from "../src/server/modules/mdm/service.js";
import { emit } from "../src/server/platform/events/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import {
  deliveryState,
  listFollowUps,
  logFollowUp,
  receivable,
  threeWay,
} from "../src/server/modules/proc/followUps.js";
import {
  purchaseRates,
  rateSuggestions,
  sendSuggestion,
} from "../src/server/modules/proc/rates.js";
import { procHome, procNeeds } from "../src/server/modules/proc/home.js";
import { oneComparison } from "../src/server/modules/proc/comparisons.js";
import { entries } from "../src/server/modules/bud/ledger.js";
import { store } from "../src/server/modules/updates/store.js";
const at = (day) =>
  withMdm(
    withProc(
      withBudget({
        db,
        clock: () => Date.parse(day + "T06:00Z"),
        config: { mode: "test", demo: true },
      }),
    ),
  );
const deps = at("2026-12-18"),
  lake = "LVR-A",
  bridge = "NH44-B";
let n = 0;
const key = () => "follow-" + n++;
const refuses = (run, status, message) =>
  assert.throws(run, (e) => {
    assert.equal(e.status, status, e.message);
    assert.match(e.message, message);
    return true;
  });
const inside = (run) => {
  db.exec("SAVEPOINT trial");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO trial;RELEASE trial");
  }
};
const list = (q = {}, on = deps) => listFollowUps(on, actor("rajesh.b"), q),
  rowsOf = (reference, on = deps) =>
    list({}, on).rows.filter((r) => r.reference === reference),
  words = (rows) => rows.map((r) => [r.dueOn, r.label, r.lateDays]);
const lineOf = (reference) =>
  db
    .prepare(
      "SELECT l.* FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.reference=? AND l.deleted_at IS NULL",
    )
    .get(reference);
const receipt = (reference, quantityMilli, more = {}, name) => {
  const l = lineOf(reference);
  return emit(deps, actor("sunil.t"), name ?? "inv.grn.posted", {
    eventId: key(),
    projectId: lake,
    docNo: "GRN-TEST",
    orderLineId: l.id,
    consumes: l.event_id,
    wbsCode: l.wbs_code,
    costCode: l.cost_code,
    item: entries({
      s: store(deps, actor("mahesh.r")),
      projectId: lake,
    }).find((e) => e.event_id === l.event_id)?.item,
    quantityMilli,
    amountPaise: Math.round((quantityMilli * l.rate_paise) / 1000),
    ...more,
  });
};
asideReceipts(db);
test("the word of a delivery follows its date and what came", () => {
  const row = (due_on, vendor_milli = 0, received_milli = 0) =>
    deliveryState(
      { due_on, quantity_milli: 1000, vendor_milli, received_milli },
      "2026-12-18",
    );
  assert.deepEqual(row("2026-12-10"), { state: "LATE", lateDays: 8 });
  assert.deepEqual(row("2026-12-18"), { state: "TODAY" });
  assert.deepEqual(row("2026-12-19"), { state: "DUE" });
  assert.deepEqual(row("2026-12-10", 999), { state: "LATE", lateDays: 8 });
  assert.deepEqual(row("2026-12-10", 1000), { state: "VENDOR" });
  assert.deepEqual(row("2026-12-10", 1000, 1000), { state: "RECEIVED" });
});
test("the list is the demo of 18 December", () => {
  assert.deepEqual(words(rowsOf("OPN-0002")), [["2026-12-10", "Late", 8]]);
  const [late] = rowsOf("OPN-0002");
  assert.equal(late.vendor, "Rayalaseema Steel Stockists");
  assert.equal(late.quantityMilli, 12000);
  assert.equal(late.receivedMilli, null);
  assert.deepEqual(
    [late.last.by, late.last.on, late.last.note, late.last.promisedOn],
    ["Anand K", "2026-12-16", "Truck loaded, promised 19 Dec", "2026-12-19"],
  );
  assert.deepEqual(words(rowsOf("PO-0398")), [
    ["2026-12-05", "Delivered by vendor", 0],
    ["2026-12-12", "Delivered by vendor", 0],
    ["2026-12-19", "Due", 0],
    ["2026-12-26", "Due", 0],
  ]);
  assert.equal(rowsOf("PO-0412").length, 4);
  // A bag holds 50 kg: 3,200 bags are 160 tonnes.
  assert.ok(rowsOf("PO-0412").every((r) => r.quantityMilli === 3200000));
  const all = list();
  assert.equal(all.receivedNote, "Comes with Stores (Step 16)");
  assert.deepEqual(all.counts, { LATE: 1, WEEK: 1, VENDOR: 2, RECEIVED: 1 });
  assert.deepEqual(words(rowsOf("PO-0398", at("2026-12-19"))).at(2), [
    "2026-12-19",
    "Due today",
    0,
  ]);
  assert.deepEqual(
    list({ from: "2026-12-10", to: "2026-12-12" }).rows.map((r) => r.reference),
    ["OPN-0002", "PO-0398"],
  );
  refuses(() => list({ from: "2026-12-12", to: "2026-12-01" }), 422, /dates/);
});
test("a delivery that the vendor brought is not late on the home page", () => {
  const home = procHome(deps, actor("rajesh.b"), lake);
  assert.equal(home.tiles.find((t) => t.key === "late").value, 0);
});
test("two days without a call make a late delivery the buyer's work", () => {
  const needs = (on) =>
    procNeeds(at(on), actor("anand.k"), bridge).filter((x) =>
      x.title.startsWith("OPN-0002"),
    );
  assert.equal(needs("2026-12-17").length, 0);
  const [item] = needs("2026-12-18");
  assert.equal(item.link, "/proc/follow-up?project=NH44-B");
  assert.equal(procNeeds(deps, actor("sunil.t"), bridge).length, 0);
  inside(() => {
    logFollowUp(deps, actor("anand.k"), "OPN-0002", {
      note: "On the road",
      promisedDate: "2026-12-19",
    });
    assert.equal(needs("2026-12-19").length, 0);
    assert.equal(needs("2026-12-20").length, 1);
  });
});
test("a call is logged by the buyer of the project only", () =>
  inside(() => {
    const [row] = rowsOf("PO-0412"),
      log = (who, b, id = "PO-0412") =>
        logFollowUp(deps, actor(who), id, { scheduleId: row.id, ...b });
    refuses(() => log("ramesh.p", { note: "x" }), 403, /denied/);
    refuses(() => log("anand.k", { note: "x" }), 403, /denied/);
    refuses(() => log("sunil.t", { note: " " }), 422, /note/);
    refuses(
      () => log("sunil.t", { note: "x", promisedDate: "2026-12-17" }),
      422,
      /over already/,
    );
    refuses(
      () => log("sunil.t", { note: "x", vendorDeliveredQty: "3265" }),
      422,
      /tolerance/,
    );
    refuses(
      () => log("sunil.t", { note: "x", vendorDeliveredQty: -1 }),
      422,
      /quantity/,
    );
    refuses(
      () => log("sunil.t", { note: "x", vendorDeliveredQty: 5 }, "PO-0398"),
      422,
      /delivery of this order/,
    );
    refuses(
      () => logFollowUp(deps, actor("sunil.t"), "PO-0415", { note: "x" }),
      409,
      /not open/,
    );
    log("sunil.t", { note: "First load", vendorDeliveredQty: "3200" });
    const [now] = rowsOf("PO-0412");
    assert.equal(now.label, "Delivered by vendor");
    assert.equal(now.last.note, "First load");
  }));
test("a receipt may take the open quantity and the tolerance", () =>
  inside(() => {
    const read = () => receivable(deps, actor("sunil.t"), "PO-0412");
    const first = read();
    assert.equal(first.tolerancePercent, 2);
    assert.equal(first.note, "Filled by Stores (Step 16)");
    assert.deepEqual(
      first.lines.map((l) => [l.openMilli, l.mostMilli, l.receivedMilli]),
      Array(4).fill([3200000, 3264000, null]),
    );
    store(deps, actor("sridhar.v")).save("core_parameters", {
      project_id: lake,
      code: "proc.receipt_tolerance_pct",
      setting_value: "0.5",
      state: "Live",
    });
    assert.equal(read().lines[0].mostMilli, 3216000);
    assert.equal(
      receivable(deps, actor("sunil.t"), "PO-0415").lines[0].openMilli,
      0,
    );
  }));
test("the receipts of Stores fill the order line and its deliveries once", () =>
  inside(() => {
    const [first, second] = rowsOf("PO-0412"),
      eventId = "grn-one";
    receipt("PO-0412", 1000000, { eventId, scheduleId: second.id });
    receipt("PO-0412", 1000000, { eventId, scheduleId: second.id });
    refuses(
      () => receipt("PO-0412", 900000, { eventId, scheduleId: second.id }),
      409,
      /Event changed/,
    );
    assert.equal(lineOf("PO-0412").received_milli, 1000000);
    // Without a delivery the oldest open one is filled first.
    receipt("PO-0412", 3300000);
    const rows = db
      .prepare(
        "SELECT received_milli,state FROM proc_order_schedules WHERE order_line_id=? ORDER BY due_on",
      )
      .all(lineOf("PO-0412").id)
      .map((r) => [r.received_milli, r.state]);
    assert.deepEqual(rows, [
      [3200000, "RECEIVED"],
      [1100000, "PART"],
      [0, "OPEN"],
      [0, "OPEN"],
    ]);
    const got = receivable(deps, actor("sunil.t"), "PO-0412");
    assert.equal(got.note, null);
    assert.equal(got.lines[1].openMilli, 2100000);
    assert.equal(got.lines[2].receivedMilli, 0);
    assert.equal(
      rowsOf("PO-0412").find((r) => r.id === first.id).label,
      "Received",
    );
    // A link counts once, and material without an order is left alone.
    const link = { linkId: "link-1", scheduleId: second.id };
    receipt("PO-0412", 500000, link, "inv.grn.order_linked");
    receipt("PO-0412", 500000, link, "inv.grn.order_linked");
    assert.equal(lineOf("PO-0412").received_milli, 4800000);
    emit(deps, actor("sunil.t"), "inv.grn.order_linked", {
      projectId: lake,
      linkId: "link-2",
      docNo: "GRN-TEST",
    });
    assert.equal(lineOf("PO-0412").received_milli, 4800000);
  }));
test("a vendor bill adds the billed quantity and its rate", () =>
  inside(() => {
    const read = () => threeWay(deps, actor("lakshmi.v"), "PO-0398");
    assert.deepEqual(read().note, [
      "Filled by Stores (Step 16)",
      "Filled by vendor bills (Step 22)",
    ]);
    assert.equal(read().lines[0].billedMilli, null);
    const l = lineOf("PO-0398");
    receipt("PO-0398", 280000);
    emit(deps, actor("lakshmi.v"), "bill.vendor.posted", {
      eventId: "bill-1",
      projectId: lake,
      docNo: "BILL-TEST",
      orderLineId: l.id,
      wbsCode: l.wbs_code,
      costCode: l.cost_code,
      item: "20 mm aggregate",
      quantityMilli: 200000,
      amountPaise: 29200000,
    });
    assert.deepEqual(read().note, []);
    assert.deepEqual(
      (({ orderedMilli, ratePaise, ...x }) => [
        orderedMilli,
        ratePaise,
        x.receivedMilli,
        x.billedMilli,
        x.billedRatePaise,
      ])(read().lines[0]),
      [1120000, 145000, 280000, 200000, 146000],
    );
  }));
const ratesOf = (name) => {
  const { items } = purchaseRates(deps, actor("rajesh.b"));
  return purchaseRates(deps, actor("rajesh.b"), {
    itemId: items.find((i) => i.name === name).id,
  }).rows;
};
test("last rates come from approved orders of the item in every project", () => {
  const steel = ratesOf("TMT Fe550D · Reinforcement");
  assert.deepEqual(
    steel.map((r) => [r.project, r.ratePaise, r.reference]),
    [
      [bridge, 6180000, "OPN-0002"],
      [lake, 6695000, "OPN-0001"],
    ],
  );
  assert.ok(steel.every((r) => r.budgetRatePaise > 0));
  const [stone] = ratesOf("20 mm aggregate");
  assert.deepEqual(
    [stone.ratePaise, stone.on, stone.reference, stone.vendor],
    [145000, "2026-12-02", "PO-0398", "Sai Krishna Aggregates"],
  );
  // ₹309.00 for a bag is ₹6,180.00 for a tonne.
  const [cement] = ratesOf("Cement OPC 53 grade");
  assert.deepEqual(
    [cement.ratePaise, cement.on, cement.libraryRatePaise],
    [30900, "2026-12-17", 42000],
  );
  inside(() => {
    db.exec(
      "UPDATE proc_orders SET state='CANCELLED' WHERE reference='PO-0412'",
    );
    const { items } = purchaseRates(deps, actor("rajesh.b"));
    assert.ok(!items.some((i) => i.name === "Cement OPC 53 grade"));
  });
});
test("the statement shows the last rate of its item", () => {
  const id = db
    .prepare("SELECT id FROM proc_comparisons WHERE reference='CS-0018'")
    .get().id;
  assert.equal(
    oneComparison(deps, actor("sunil.t"), id).lines[0].lastRatePaise,
    30900,
  );
});
test("a suggestion needs more than 3 % and changes nothing by itself", () =>
  inside(() => {
    const read = (who = "rajesh.b") =>
      rateSuggestions(deps, actor(who)).rows.filter(
        (r) => r.itemCode === "CEM-00019",
      );
    const [row] = read();
    assert.deepEqual(
      [row.libraryRatePaise, row.orderRatePaise, row.differencePercent],
      [42000, 30900, -26.43],
    );
    const library = () =>
      db
        .prepare(
          "SELECT rate_paise r FROM mdm_catalog WHERE page='rates' AND code='CEM-00019' AND state='APPROVED' ORDER BY effective_on DESC LIMIT 1",
        )
        .get().r;
    inside(() => {
      const set = (paise) =>
        db
          .prepare(
            "UPDATE mdm_catalog SET rate_paise=? WHERE page='rates' AND code='CEM-00019'",
          )
          .run(paise);
      set(30000);
      assert.equal(read().length, 0);
      set(29999);
      assert.equal(read().length, 1);
    });
    const send = () => sendSuggestion(deps, actor("sunil.t"), row.id, key()),
      { id } = send(),
      flow = workflow(deps),
      act = (who, action) =>
        flow.transition(
          actor(who),
          flow.protocol(actor(who), { docType: "MDM_CHANGE", docId: id })
            .taskId,
          "act",
          { action, comment: "Checked the rate" },
          key(),
        );
    assert.equal(library(), 42000);
    assert.equal(read()[0].state, "SUBMITTED");
    refuses(send, 409, /waiting already/);
    act("lakshmi.v", "return");
    assert.equal(read("sunil.t")[0].canSend, true);
    assert.equal(read()[0].canSend, false);
    assert.equal(send().id, id);
    act("lakshmi.v", "approve");
    assert.equal(library(), 42000);
    act("suresh.b", "approve");
    assert.equal(library(), 30900);
    assert.equal(read().length, 0);
  }));
test("the routes answer their right only", async () => {
  const buyer = await login("sunil.t"),
    engineer = await login("kiran.j"),
    manager = await login("ramesh.p");
  const { rows } = await buyer("proc/follow-up?projectId=LVR-A");
  assert.ok(rows.length);
  assert.equal(typeof rows[0].phone, "string");
  assert.equal(
    (await manager("proc/follow-up?projectId=LVR-A")).rows[0].phone,
    null,
  );
  const order = rows.find((r) => r.reference === "PO-0412"),
    path = "proc/orders/" + order.orderId,
    call = { scheduleId: order.id, note: "Vendor confirmed the date" };
  await manager(path + "/follow-ups", "POST", call, 403);
  assert.ok((await buyer(path + "/follow-ups", "POST", call, 201)).id);
  assert.equal((await manager(path + "/receivable")).lines.length, 4);
  assert.equal((await manager(path + "/match")).lines.length, 1);
  assert.ok((await manager("proc/last-rates")).items.length);
  const { rows: ideas } = await buyer("proc/rate-suggestions");
  assert.ok(ideas.length);
  for (const url of [
    "proc/follow-up",
    path + "/receivable",
    path + "/match",
    "proc/last-rates",
    "proc/rate-suggestions",
  ])
    await engineer(url, "GET", undefined, 403);
  await engineer(
    "proc/rate-suggestions/" + ideas[0].id + "/send",
    "POST",
    {},
    403,
  );
  await buyer(
    "proc/rate-suggestions/" + ideas[0].id + "/send",
    "POST",
    {},
    202,
  );
});
