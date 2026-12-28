import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { actor, db } from "./helpers/catchup.js";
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
  order,
  photo,
  postIt,
  receive,
  refuses,
  row,
  stock,
  storeId,
  submit,
  vendorId,
} from "./helpers/receipts.js";
import {
  changeGrn,
  expected,
  giveCode,
  oneGrn,
} from "../src/server/modules/inv/grns.js";
import { printGrn } from "../src/server/modules/inv/grnPrint.js";
import {
  candidates,
  linkOrder,
  reverseLink,
} from "../src/server/modules/inv/noPo.js";
import {
  suggestNightly,
  suggestReorder,
} from "../src/server/modules/inv/reorder.js";
import { coverOf } from "../src/server/modules/inv/cover.js";
import { oneOrder } from "../src/server/modules/proc/orders.js";
import { storesReportData } from "../src/server/modules/inv/reports.js";
import { oneIndent } from "../src/server/modules/proc/indents.js";
import { saveUnits } from "../src/server/modules/mdm/units.js";
import { store } from "../src/server/modules/updates/store.js";
const now = moment("2027-01-04T06:00Z"),
  cement = "Cement OPC 53 grade",
  main = "LVR-MS",
  item = () => itemRow(cement),
  load = () =>
    row(
      `SELECT x.*,l.order_id,l.received_milli AS line_received FROM proc_order_schedules x JOIN proc_order_lines l ON l.id=x.order_line_id
       JOIN proc_orders o ON o.id=l.order_id WHERE o.reference='PO-0412' AND x.due_on='2027-01-04' AND x.deleted_at IS NULL`,
    );
const bags = (deliveredMilli, more = {}, deps = now) => {
  const x = load(),
    { id } = receive(deps, "naresh.p", {
      storeId: storeId(main),
      orderId: x.order_id,
      lines: [
        {
          scheduleId: x.id,
          deliveredMilli,
          madeOn: "2026-12-20",
          ...more,
        },
      ],
    });
  photo(deps, "naresh.p", id);
  return id;
};
const facts = (id, who = "ramesh.p") => oneGrn(now, actor(who), id);
// Committed and actual once more, against a start.
const moved = ([c, a]) => {
  const [c2, a2] = cost();
  return [c2 - c, a2 - a];
};
test("what is expected says the bags and the unit of the store", () => {
  const r = expected(now, actor("naresh.p"), { projectId: lake }).rows.find(
    (x) => x.reference === "PO-0412",
  );
  assert.deepEqual(
    [r.unit, r.stockUnit, r.factorMicro, r.openMilli, r.mostMilli, r.problem],
    ["bag", "t", 50000, 3200000, 3264000, ""],
  );
});
test("bags against the order come into stock as tonnes, at the order's value", () =>
  inside(() => {
    const [milli, paise] = stock(main, cement),
      before = cost(),
      id = bags(1600000, {
        acceptedMilli: 1590000,
        rejectedMilli: 10000,
        rejectReason: "Wet or set cement",
      }),
      done = postIt(now, "naresh.p", id);
    assert.equal(done.state, "POSTED");
    const [line] = facts(id).lines;
    assert.deepEqual(
      [
        line.unit,
        line.deliveredMilli,
        line.acceptedMilli,
        line.rejectedMilli,
        line.shortMilli,
        line.valuePaise,
        line.ratePaise,
      ],
      ["t", 80000, 79500, 500, 0, 49131000, 618000],
    );
    assert.deepEqual(line.counted, {
      unit: "bag",
      factorMicro: 50000,
      deliveredMilli: 1600000,
      acceptedMilli: 1590000,
      rejectedMilli: 10000,
      shortMilli: 0,
      ratePaise: 30900,
    });
    assert.deepEqual(stock(main, cement), [milli + 79500, paise + 49131000]);
    // Committed becomes actual, once.
    assert.deepEqual(moved(before), [-49131000, 49131000]);
    const x = load();
    assert.deepEqual(
      [x.received_milli, x.state, x.line_received],
      [1590000, "PART", 1590000],
    );
    const sent = JSON.parse(
      row(
        "SELECT payload FROM wf_outbox WHERE event='inv.grn.posted' AND json_extract(payload,'$.docNo')=?",
        done.reference,
      ).payload,
    );
    assert.deepEqual(
      [sent.quantityMilli, sent.stockMilli, sent.stockUnit, sent.amountPaise],
      [1590000, 79500, "t", 49131000],
    );
    assert.equal(
      row("SELECT received_milli m FROM inv_lots WHERE source_id=?", line.id).m,
      79500,
    );
    // A second press posts nothing.
    postIt(now, "naresh.p", id);
    assert.deepEqual(stock(main, cement), [milli + 79500, paise + 49131000]);
    assert.deepEqual(moved(before), [-49131000, 49131000]);
  }));
test("the parts add up in both units, also when they are rounded", () =>
  inside(() => {
    // A factor that cannot be exact: 1 bag = 0.033333 t.
    saveUnits(now, store(now, actor("naresh.p")), item(), [
      { unit: "bag", factor: 33333 },
    ]);
    const [l] = facts(
      bags(1000001, {
        acceptedMilli: 700000,
        rejectedMilli: 200000,
        rejectReason: "Other",
      }),
    ).lines;
    assert.equal(
      l.acceptedMilli + l.rejectedMilli + l.shortMilli,
      l.deliveredMilli,
    );
    assert.equal(
      l.counted.acceptedMilli + l.counted.rejectedMilli + l.counted.shortMilli,
      l.counted.deliveredMilli,
    );
    assert.equal(l.valuePaise ?? 0, 0);
    refuses(() => bags(1), 422, /too small/);
  }));
test("a receipt keeps the factor it was written with", () =>
  inside(() => {
    const id = bags(1600000);
    saveUnits(now, store(now, actor("naresh.p")), item(), [
      { unit: "bag", factor: 40000 },
    ]);
    const { version, lines } = facts(id, "naresh.p");
    const [l] = changeGrn(now, actor("naresh.p"), id, {
      version,
      lines: [{ id: lines[0].id, deliveredMilli: 1000000 }],
    }).lines;
    assert.deepEqual(
      [l.deliveredMilli, l.counted.deliveredMilli, l.counted.factorMicro],
      [50000, 1000000, 50000],
    );
  }));
test("the weighbridge is compared in tonnes", () => {
  for (const [weighedMilli, label] of [
    [79500, "Waiting for the Site Engineer's check"],
    [79600, "Posted"],
  ])
    inside(() => {
      const id = bags(1600000, { weighedMilli });
      postIt(now, "naresh.p", id);
      assert.equal(
        label === "Posted" ? facts(id).state === "POSTED" : facts(id).label === label,
        true,
        facts(id).label,
      );
      if (label !== "Posted")
        assert.equal(check(now, "kiran.j", id).state, "POSTED");
    });
});
test("the tolerance and the exception stay in bags", () => {
  inside(() => {
    const id = bags(3264000);
    assert.equal(postIt(now, "naresh.p", id).state, "POSTED");
    assert.equal(load().state, "RECEIVED");
  });
  inside(() => {
    const id = bags(3300000),
      d = postIt(now, "naresh.p", id);
    assert.equal(d.state, "SUBMITTED");
    assert.match(d.exceptionReason, /3,300\.000 bag/);
    // The approvers decide on the order's value.
    assert.equal(
      row("SELECT amount FROM wf_instances WHERE doc_id=?", id).amount,
      101970000,
    );
  });
});
// Cement whose order is still to come, in the unit of the store.
const came = (deliveredMilli) => {
  const { id } = receive(now, "naresh.p", {
    storeId: storeId(main),
    withoutOrder: true,
    kind: "PO_TO_COME",
    vendorId: vendorId("GCA"),
    lines: [
      {
        itemCode: item().code,
        deliveredMilli,
        madeOn: "2026-12-20",
        wbsCode: "LVR-A.01",
      },
    ],
  });
  photo(now, "naresh.p", id);
  postIt(now, "naresh.p", id);
  return id;
};
test("cement that came before its order is linked in bags, and undone", () =>
  inside(() => {
    const start = stock(main, cement),
      id = came(10000),
      grn = () => facts(id, "rajesh.b"),
      [line] = facts(id).lines;
    // The rate of the last order for a bag, as the rate of a tonne.
    assert.deepEqual(
      [line.unit, line.rateSource, line.ratePaise, line.counted],
      ["t", "LAST_ORDER", 618000, null],
    );
    const before = [stock(main, cement), cost()],
      offer = candidates(now, actor("rajesh.b"), id).lines[0].orders.find(
        (o) => o.reference === "PO-0412",
      );
    assert.deepEqual(
      [offer.unit, offer.fitsMilli, offer.fitsOrderMilli, offer.differs],
      ["bag", 10000, 200000, ""],
    );
    assert.equal(offer.preview.toPaise, 6180000);
    linkOrder(now, actor("rajesh.b"), id, {
      lineId: line.id,
      orderLineId: offer.orderLineId,
    });
    const [link] = grn().links;
    assert.deepEqual(
      [link.state, link.quantityMilli, link.unit, link.counted],
      ["ACTIVE", 10000, "t", { unit: "bag", quantityMilli: 200000 }],
    );
    assert.equal(load().line_received, 200000);
    assert.deepEqual(stock(main, cement), [start[0] + 10000, start[1] + 6180000]);
    reverseLink(now, actor("rajesh.b"), link.id, {
      reason: "Linked to the wrong order",
    });
    assert.equal(load().line_received, 0);
    assert.deepEqual([stock(main, cement), cost()], before);
  }));
test("an order that is made for the receipt takes its bags on approval", () =>
  inside(() => {
    const id = came(10000),
      grn = facts(id),
      before = cost(),
      o = order(now, "sunil.t", {
        projectId: lake,
        vendorId: vendorId("GCA"),
        paymentTermId: row(
          "SELECT payment_term_id p FROM proc_orders WHERE reference='PO-0412'",
        ).p,
        reason: "Cement came on 4 January before the PO",
        forReceipts: grn.lines.map((l) => l.id),
        lines: [
          {
            wbsCode: "LVR-A.01",
            itemCode: item().code,
            quantityMilli: 200000,
            unit: "bag",
            ratePaise: 31000,
            schedule: [{ dueOn: "2027-01-06", quantityMilli: 200000 }],
          },
        ],
      });
    submit(now, "sunil.t", o.id);
    for (const who of ["rajesh.b", "ramesh.p", "lakshmi.v"])
      if (oneOrder(now, actor(who), o.id).state === "SUBMITTED")
        decide(now, who, o.route, o.id);
    const [link] = facts(id).links;
    assert.deepEqual(
      [link.state, link.quantityMilli, link.counted, link.differencePaise],
      ["ACTIVE", 10000, { unit: "bag", quantityMilli: 200000 }, 20000],
    );
    assert.deepEqual(moved(before), [0, 20000]);
    assert.equal(
      row("SELECT received_milli m FROM proc_order_lines WHERE order_id=?", o.id)
        .m,
      200000,
    );
  }));
test("a typed item in bags gets its code and becomes tonnes", () =>
  inside(() => {
    const { id } = receive(now, "naresh.p", {
        storeId: storeId(main),
        withoutOrder: true,
        kind: "PO_TO_COME",
        vendorId: vendorId("GCA"),
        lines: [
          {
            itemName: "OPC cement",
            unit: "bag",
            deliveredMilli: 200000,
            madeOn: "2026-12-20",
          },
        ],
      }),
      s = store(now, actor("rajesh.b")),
      grn = s.find("inv_grns", id),
      typed = facts(id).typed[0];
    giveCode(
      { deps: now, actor: actor("rajesh.b"), s, projectId: lake },
      grn,
      typed.id,
      item().code,
    );
    const [l] = facts(id).lines;
    assert.deepEqual([l.unit, l.deliveredMilli, l.counted], ["t", 10000, null]);
  }));
test("Procurement is asked in bags, never for less than the level", () =>
  inside(() => {
    const deps = moment("2026-12-18T06:00Z"),
      ask = () =>
        suggestReorder(
          deps,
          actor("naresh.p"),
          storeId(main),
          item().id,
          key(),
        ),
      first = ask();
    assert.equal(ask().indent.id, first.indent.id);
    const [line] = oneIndent(deps, actor("sunil.t"), first.indent.id).lines;
    assert.deepEqual(
      [line.quantityMilli, line.unit, line.inBudget],
      [3000000, "bag", true],
    );
    assert.equal(
      suggestNightly(deps, actor("mahesh.r")).filter((m) =>
        oneIndent(deps, actor("sunil.t"), m.id).lines.some(
          (l) => l.itemId === item().id,
        ),
      ).length,
      0,
    );
  }));
test("an order in bags covers what a requisition needs in tonnes", () => {
  const s = store(now, actor("naresh.p")),
    g = { deps: now, actor: actor("naresh.p"), s, projectId: lake },
    { cover, uncoveredMilli } = coverOf(g, {
      itemId: item().id,
      wbsCode: "LVR-A.01",
      restMilli: 700000,
    }),
    x = cover.find((c) => c.reference === "PO-0412");
  assert.equal(x.unit, "bag");
  assert.equal(x.coversMilli, 640000);
  assert.ok(uncoveredMilli < 700000);
});
test("an item without a factor is refused as before", () =>
  inside(() => {
    db.prepare("DELETE FROM mdm_item_units WHERE item_id=?").run(item().id);
    assert.match(
      expected(now, actor("naresh.p"), { projectId: lake }).rows.find(
        (x) => x.reference === "PO-0412",
      ).problem,
      /the order is in bag, Stores keeps it in t\. The item has no conversion/,
    );
    refuses(() => bags(1600000), 422, /The item has no conversion/);
  }));
test("the unit of an order never becomes the stock unit", () =>
  inside(() => {
    db.prepare("DELETE FROM mdm_item_units WHERE item_id=?").run(item().id);
    db.prepare(
      "UPDATE mdm_item_profiles SET stock_unit=NULL,unit='t' WHERE id=?",
    ).run(item().id);
    refuses(() => bags(1600000), 422, /The item has no conversion/);
    assert.deepEqual(
      all("SELECT stock_unit u FROM mdm_item_profiles WHERE id=?", item().id),
      [{ u: null }],
    );
  }));
test("the goods receipt note and the register show both quantities", async () => {
  const id = bags(1600000);
  postIt(now, "naresh.p", id);
  const paper = await printGrn(now, actor("ramesh.p"), id, {});
  assert.equal((await PDFDocument.load(paper.bytes)).getPageCount(), 1);
  const { rows } = storesReportData(now, actor("ramesh.p"), "grn-register", {
    projectId: lake,
    from: "2027-01-01",
    to: "2027-01-31",
  });
  assert.ok(
    rows.some((r) => r.accepted === "80.000 t (1,600.000 bag)"),
    JSON.stringify(rows),
  );
});
