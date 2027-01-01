import { itemCard } from "../src/server/modules/inv/itemCard.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { login, db, actor, startAt } from "./helpers/catchup.js";
import {
  all,
  bridge,
  bring,
  cost,
  decide,
  inside,
  itemRow,
  key,
  lake,
  moment,
  refuses,
  row,
  stock,
  storeId,
} from "./helpers/receipts.js";
import {
  addTransferCosts,
  checkTransfer,
  createTransfer,
  dispatchTransfer,
  receiveTransfer,
} from "../src/server/modules/inv/transfers.js";
import { settleTransfer } from "../src/server/modules/inv/transferLoss.js";
import {
  listTransfers,
  oneTransfer,
} from "../src/server/modules/inv/transferRead.js";
import {
  findStock,
  stockBySite,
} from "../src/server/modules/inv/stockBySite.js";
import {
  createGatePass,
  listGatePasses,
  onePass,
  returnGatePass,
} from "../src/server/modules/inv/gatePasses.js";
import { createIssue } from "../src/server/modules/inv/issues.js";
import { invNeeds } from "../src/server/modules/inv/home.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { files } from "../src/server/modules/core/files/service.js";
import { seedTransferRows } from "../seeds/demo/inv-work.js";
startAt("2027-01-02T06:00:00Z");
const now = moment("2026-12-18T06:00Z"),
  cement = "Cement OPC 53 grade",
  bulk = "Bulk cement",
  picture = readFileSync(new URL("../seeds/demo/challan.png", import.meta.url));
const shot = (who, projectId, purpose, deps = now) => [
  {
    purpose,
    fileId: files(deps).generatedSitePhoto(
      actor(who),
      { projectId, name: "photo.png", purpose },
      picture,
      key(),
    ).id,
  },
];
const sto = (reference = "STO-0001", who = "ramesh.p", deps = now) =>
  oneTransfer(deps, actor(who), reference);
const voucher = (kind, amountPaise, sourceId = "SEV-01") => ({
    kind,
    amountPaise,
    sourceType: "VOUCHER",
    sourceId,
  }),
  threeCosts = [
    voucher("FREIGHT", 1600000),
    voucher("LOADING", 120000),
    voucher("UNLOADING", 120000),
  ];
const receive = (id, parts, costs, deps = now) => {
  const [line] = sto(id).lines,
    [goodMilli, damagedMilli = 0, shortMilli = 0] = parts;
  return receiveTransfer(
    deps,
    actor("naresh.p"),
    id,
    {
      lines: [
        {
          lineId: line.id,
          goodMilli,
          damagedMilli,
          shortMilli,
          note: "8 torn bags",
        },
      ],
      costs,
      photos: shot("naresh.p", lake, "ARRIVAL", deps),
    },
    key(),
  );
};
const ask = (who, quantityMilli, body = {}, line = {}, deps = now) =>
  createTransfer(
    deps,
    actor(who),
    {
      fromStoreId: storeId("NH44-MS"),
      toStoreId: storeId("LVR-MS"),
      reason: "Cement for the plant",
      needBy: "2026-12-22",
      lines: [
        {
          itemId: itemRow(bulk, bridge).id,
          toItemId: itemRow(cement).id,
          toWbsCode: "LVR-A.01",
          quantityMilli,
          ...line,
        },
      ],
      ...body,
    },
    key(),
  );
const agree = (id, ...people) => {
  for (const who of people) decide(now, who, "INV_TRANSFER", id);
};
const send = (id, body = {}, who = "yadagiri.m") =>
  dispatchTransfer(
    now,
    actor(who),
    id,
    {
      vehicleNo: "AP 21 TX 6620",
      driverName: "Demo Driver",
      ewayBillNo: "000000000002",
      photos: shot("yadagiri.m", bridge, "DISPATCH"),
      ...body,
    },
    key(),
  );
const entriesOf = (docNo) =>
  all(
    "SELECT project_id p,wbs_code w,amount_paise a,event_id e FROM bud_cost_entries WHERE doc_no=? AND kind='ACTUAL' AND deleted_at IS NULL ORDER BY rowid",
    docNo,
  );
const sumOf = (docNo, project) =>
  entriesOf(docNo)
    .filter((r) => r.p === project)
    .reduce((n, r) => n + r.a, 0);
const damaged = (code, name) =>
  row(
    "SELECT damaged_milli q,damaged_paise v FROM inv_stock WHERE store_id=? AND item_id=?",
    storeId(code),
    itemRow(name).id,
  );
test("the demo transfer is on the road at the average of its sender", () => {
  // The receiving Project Manager's approval asked the budget again.
  assert.equal(
    row(
      "SELECT count(*) n FROM core_audit a JOIN iam_users u ON u.id=a.created_by WHERE a.entity='inv_transfer_lines' AND u.login='ramesh.p' AND a.before_json LIKE '%\"gate_result\"%'",
    ).n,
    1,
  );
  const t = sto();
  assert.deepEqual(
    [t.label, t.amountPaise, t.truck.challanNo, t.truck.vehicleNo],
    ["In transit", 24200000, "NH44/STO/0001", "AP 21 TX 6620"],
  );
  assert.deepEqual(
    t.steps.map((x) => [x.label, x.by, x.at?.slice(0, 10)]),
    [
      ["Requested", actor("naresh.p").name, "2026-12-16"],
      ["Approved", actor("lakshmi.v").name, "2026-12-17"],
      ["Dispatched", actor("yadagiri.m").name, "2026-12-17"],
      ["Received", null, undefined],
    ],
  );
  assert.deepEqual(
    [t.gst.kind, t.gst.taxPaise, t.gst.percent, t.gst.eway, t.gst.drafted],
    ["IGST", 4356000, [18], true, true],
  );
  assert.match(t.lines[0].gateWords, /^Within budget/);
  assert.deepEqual(stock("NH44-MS", bulk, bridge), [132000, 79860000]);
  assert.deepEqual(stock("LVR-MS", cement), [94000, 58656000]);
  // Nothing moves on the ledger while the truck is on the road.
  assert.equal(entriesOf("STO-0001").length, 0);
  // Its order of approval: each Project Manager for the own project.
  const flow = all(
    "SELECT t.role,t.place p,u.login l FROM wf_tasks t JOIN wf_instances w ON w.id=t.instance_id JOIN wf_history h ON h.instance_id=w.id AND h.seq=t.seq AND h.action='approve' JOIN iam_users u ON u.id=h.created_by WHERE w.doc_no='STO-0001' ORDER BY t.seq",
  );
  assert.deepEqual(
    flow.map((r) => [r.role, r.p, r.l]),
    [
      ["PM", bridge, "venkat.s"],
      ["PM", lake, "ramesh.p"],
      ["ACCMGR", null, "lakshmi.v"],
    ],
  );
  assert.equal(seedTransferRows(db, now.config), 0);
});
test("the worked example, to the paisa", () =>
  inside(() => {
    const before = { [lake]: cost(lake)[1], [bridge]: cost(bridge)[1] },
      t = receive("STO-0001", [39600, 400], threeCosts),
      [line] = t.lines,
      c = line.costing;
    assert.equal(t.label, "Damaged or short to settle");
    assert.deepEqual(
      [c.valuePaise, c.costPaise, c.landedPaise, c.landedRatePaise],
      [24200000, 1840000, 26040000, 651000],
    );
    assert.deepEqual(
      [c.good.paise, c.damaged.paise, c.short.paise],
      [25779600, 260400, 0],
    );
    assert.deepEqual(stock("LVR-MS", cement), [133600, 84435600]);
    assert.deepEqual(c.after, {
      milli: 133600,
      paise: 84435600,
      ratePaise: 632003,
    });
    assert.deepEqual({ ...damaged("LVR-MS", cement) }, { q: 400, v: 260400 });
    const card = itemCard(now, actor("naresh.p"), {
      storeId: storeId("LVR-MS"),
      itemId: itemRow(cement, lake).id,
    });
    assert.equal(card.now.damagedMilli, 400);
    assert.equal(card.now.quantityMilli, 133600);
    assert.equal(card.closing.quantityMilli, 133600);
    assert.deepEqual(
      t.ledger.map((e) => [e.project, e.words, e.amountPaise]),
      [
        [bridge, "Transfer out", -24200000],
        [lake, "Transfer in", 24200000],
        [lake, "Transfer costs", 1840000],
      ],
    );
    assert.equal(cost(lake)[1] - before[lake], 26040000);
    assert.equal(cost(bridge)[1] - before[bridge], -24200000);
    // The bags keep the week they were made in.
    assert.equal(
      row(
        "SELECT made_on d FROM inv_lots WHERE source_type='INV_TRANSFER' AND source_id=?",
        line.id,
      ).d,
      "2026-11-09",
    );
    // The receiving Site Engineer checks what the Storekeeper wrote.
    refuses(() => checkTransfer(now, actor("gopal.k"), t.id), 403, /./);
    refuses(() => checkTransfer(now, actor("naresh.p"), t.id), 403, /./);
    assert.ok(checkTransfer(now, actor("kiran.j"), t.id).checked.by);
    refuses(() => receive("STO-0001", [39600, 400], []), 409, /is received/);
    // Damaged material: the receiving Project Manager claims it.
    const claim = { lineId: line.id, part: "DAMAGED", how: "CLAIM", note: "8" };
    refuses(
      () => settleTransfer(now, actor("venkat.s"), t.id, claim, key()),
      403,
      /Project Manager of LVR-A/,
    );
    assert.equal(
      settleTransfer(now, actor("ramesh.p"), t.id, claim, key()).label,
      "Received",
    );
  }));
test("only the receiving store receives, and every tonne is named", () => {
  const [line] = sto().lines,
    body = (goodMilli, damagedMilli, shortMilli, note = "Torn") => ({
      lines: [{ lineId: line.id, goodMilli, damagedMilli, shortMilli, note }],
    }),
    take = (who, b) => () =>
      inside(() => receiveTransfer(now, actor(who), "STO-0001", b, key()));
  refuses(take("yadagiri.m", body(40000, 0, 0)), 403, /Lakeview main store/);
  refuses(take("kiran.j", body(40000, 0, 0)), 403, /Lakeview main store/);
  refuses(take("naresh.p", body(39000, 400, 0)), 422, /must be 40.000 t/);
  refuses(take("naresh.p", body(41000, -1000, 0)), 422, /quantity/);
  refuses(take("naresh.p", body(39600, 400, 0, "")), 422, /damaged or short/);
  refuses(take("naresh.p", { lines: [] }), 422, /every line/);
  refuses(take("naresh.p", body(40000, 0, 0)), 422, /photo/);
  // A cost needs its paper, and an order has to be one of the project that pays.
  const paid = (costs) => () =>
    inside(() => receive("STO-0001", [40000], costs));
  refuses(paid([voucher("FREIGHT", 100, "")]), 422, /number of the paper/);
  refuses(paid([voucher("FREIGHT", 0)]), 422, /amount of Freight/);
  refuses(paid([{ ...voucher("BRIBE", 100) }]), 422, /what the cost is for/);
  refuses(
    paid([{ ...voucher("FREIGHT", 100, "SO-0009"), sourceType: "SERVICE" }]),
    422,
    /not an approved service order of LVR-A/,
  );
  assert.equal(sto().state, "DISPATCHED");
});
test("costs that come after a part was issued follow the material", () =>
  inside(() => {
    receive("STO-0001", [39600, 400], []);
    assert.deepEqual(stock("LVR-MS", cement), [133600, 58656000 + 23958000]);
    const later = moment("2026-12-19T06:00Z");
    createIssue(
      later,
      actor("naresh.p"),
      {
        kind: "PLANT",
        storeId: storeId("LVR-MS"),
        plantId: "CLS:LVR-A:rmc:plants",
        lines: [
          {
            itemId: itemRow(cement).id,
            wbsCode: "LVR-A.01",
            quantityMilli: 50000,
          },
        ],
      },
      key(),
    );
    const [, value] = stock("LVR-MS", cement),
      actual = cost(lake)[1],
      add = (who, costs, deps = later) =>
        addTransferCosts(deps, actor(who), "STO-0001", { costs });
    refuses(() => add("yadagiri.m", threeCosts), 403, /./);
    refuses(() => add("naresh.p", []), 422, /Enter a cost/);
    refuses(
      () => add("naresh.p", threeCosts, moment("2027-01-18T06:00Z")),
      409,
      /30 days/,
    );
    const t = add("naresh.p", threeCosts);
    assert.equal(t.lines[0].costing.landedRatePaise, 651000);
    // The stock keeps its share, 83.6 of 133.6 t; the plant's line pays the rest.
    const raised = stock("LVR-MS", cement)[1] - value,
      good = 25779600 - 23958000,
      issued = t.ledger.filter((e) =>
        e.words.startsWith("Transfer costs, already issued"),
      );
    assert.equal(raised, Math.round((good * 83600) / 133600));
    assert.deepEqual(
      issued.map((e) => [e.wbsCode, e.amountPaise]),
      [["LVR-A.01", good - raised]],
    );
    assert.equal(damaged("LVR-MS", cement).v, 260400);
    assert.equal(cost(lake)[1] - actual, 1840000);
    assert.equal(sumOf("STO-0001", lake), 26040000);
  }));
test("what is short belongs to the sender until it is settled", () =>
  inside(() => {
    const t = receive("STO-0001", [39000, 0, 1000], threeCosts),
      lineId = t.lines[0].id,
      loss = 651000,
      settle = (who, how) =>
        settleTransfer(
          now,
          actor(who),
          t.id,
          { lineId, part: "SHORT", how, note: "Not in the truck" },
          key(),
        );
    assert.equal(t.lines[0].costing.short.paise, loss);
    assert.equal(sumOf("STO-0001", lake), 26040000 - loss);
    refuses(() => settle("ramesh.p", "CLAIM"), 403, /NH44-B/);
    refuses(() => settle("naresh.p", "WRITE_OFF"), 403, /NH44-B/);
    const asked = settle("yadagiri.m", "WRITE_OFF"),
      { reference } = asked.lines[0].writeOff,
      { id } = row(
        "SELECT id FROM inv_adjustments WHERE reference=?",
        reference,
      );
    assert.equal(asked.label, "Damaged or short to settle");
    refuses(() => settle("venkat.s", "CLAIM"), 409, /on its way/);
    const before = cost(bridge)[1];
    decide(now, "venkat.s", "INV_ADJUST", id);
    decide(now, "lakshmi.v", "INV_ADJUST", id);
    const done = sto();
    assert.deepEqual(
      [done.label, done.lines[0].settled.short.words],
      ["Received", "Written off"],
    );
    // The loss is a cost of the sending project, and no stock moves for it.
    assert.equal(cost(bridge)[1] - before, loss);
    assert.equal(done.ledger.at(-1).words, "Lost in transit");
    assert.deepEqual(stock("NH44-MS", bulk, bridge), [132000, 79860000]);
    assert.equal(
      row(
        "SELECT amount_paise a FROM core_posting_queue WHERE doc_no=?",
        reference,
      ).a,
      loss,
    );
  }));
test("within a project the Storekeeper moves stock at once", () =>
  inside(() => {
    bring(now, "LVR-YD", cement, 5000, 600000);
    const [q, v] = stock("LVR-MS", cement),
      [from, value] = stock("LVR-YD", cement),
      move = (who, more) =>
        createTransfer(
          now,
          actor(who),
          {
            fromStoreId: storeId("LVR-YD"),
            toStoreId: storeId("LVR-MS"),
            reason: "Dry place",
            lines: [{ itemId: itemRow(cement).id, quantityMilli: 5000 }],
            ...more,
          },
          key(),
        );
    refuses(() => move("kiran.j"), 403, /Storekeeper/);
    refuses(
      () => inside(() => move("naresh.p", { toStoreId: storeId("LVR-YD") })),
      422,
      /two different/,
    );
    const paid = cost(lake)[1],
      t = move("naresh.p");
    assert.deepEqual([t.label, t.sent, t.costs], ["Received", false, []]);
    assert.deepEqual(stock("LVR-YD", cement), [from - 5000, 0]);
    assert.deepEqual(stock("LVR-MS", cement), [q + 5000, v + value]);
    assert.equal(cost(lake)[1], paid);
  }));
test("between projects: free stock, the budget and the four approvals", () =>
  inside(() => {
    refuses(
      () => inside(() => ask("naresh.p", 200000)),
      422,
      /only 132.000 t is free/,
    );
    refuses(
      () => inside(() => ask("naresh.p", 1000, {}, { toWbsCode: "" })),
      422,
      /WBS code/,
    );
    refuses(
      () =>
        inside(() =>
          ask("naresh.p", 1000, {}, { toItemId: itemRow("M-sand").id }),
        ),
      422,
      /is kept in/,
    );
    refuses(() => inside(() => ask("gopal.k", 1000)), 403, /./);
    refuses(
      () =>
        inside(() =>
          ask("naresh.p", 1000, { fromStoreId: storeId("NH44-FT1") }),
        ),
      422,
      /tank to tank/,
    );
    // The first asks by phone from the site, the second is offered.
    const small = ask("kiran.j", 10000);
    assert.deepEqual(
      [small.label, small.amountPaise, small.offered],
      ["Requested", null, false],
    );
    refuses(() => agree(small.id, "ramesh.p"), 403, /./);
    agree(small.id, "venkat.s");
    assert.equal(sto(small.id).label, "Waiting approval");
    refuses(() => inside(() => send(small.id)), 422, /Not dispatched until Lakshmi V approves/);
    agree(small.id, "ramesh.p", "lakshmi.v");
    assert.equal(sto(small.id).label, "To dispatch");
    // ₹5,44,500.00 goes to the Project Director too.
    const big = ask("yadagiri.m", 90000);
    assert.equal(big.offered, true);
    agree(big.id, "venkat.s", "ramesh.p", "lakshmi.v");
    assert.equal(sto(big.id).state, "SUBMITTED");
    agree(big.id, "mahesh.r");
    assert.equal(sto(big.id).state, "APPROVED");
    assert.deepEqual(listTransfers(now, actor("ramesh.p"), {}).counts, {
      "In transit": 1,
      "To dispatch": 2,
    });
    assert.equal(
      listTransfers(now, actor("ramesh.p"), { direction: "out" }).page.total,
      0,
    );
  }));
test("dispatch: the average, the photo, the e-way bill and the truck", () =>
  inside(() => {
    const { id, lines } = ask("naresh.p", 10000);
    agree(id, "venkat.s", "ramesh.p", "lakshmi.v");
    const [{ id: lineId }] = lines,
      tries = (body, who) => () => inside(() => send(id, body, who));
    refuses(tries({}, "naresh.p"), 403, /NH-44 main store/);
    refuses(tries({ photos: [] }), 422, /photo/);
    refuses(tries({ vehicleNo: "" }), 422, /vehicle/);
    refuses(tries({ driverName: " " }), 422, /driver/);
    refuses(tries({ driverPhone: "12" }), 422, /10 digits/);
    refuses(tries({ ewayBillNo: "" }), 422, /₹50,000 or more/);
    refuses(tries({ ewayBillNo: "12" }), 422, /12 digits/);
    refuses(
      tries({ lines: [{ lineId, quantityMilli: 11000 }] }),
      422,
      /Not more than 10.000 t/,
    );
    refuses(
      tries({ dispatchedAt: "2026-12-19T06:00:00Z" }),
      422,
      /time of the dispatch/,
    );
    // Less than ₹50,000.00 travels without an e-way bill.
    const t = send(id, {
      ewayBillNo: "",
      lines: [{ lineId, quantityMilli: 8000 }],
    });
    assert.deepEqual(
      [t.state, t.amountPaise, t.gst.taxPaise],
      ["DISPATCHED", 4840000, 871200],
    );
    assert.deepEqual(stock("NH44-MS", bulk, bridge), [
      124000,
      79860000 - 4840000,
    ]);
    const queued = row(
      "SELECT * FROM core_posting_queue WHERE doc_id=? AND event_name='inv.transfer.dispatched'",
      id,
    );
    assert.deepEqual(
      [queued.amount_paise, JSON.parse(queued.tax_split)],
      [4840000, { igstPaise: 871200 }],
    );
  }));
test("the sending project bears the costs where its setting says so", () =>
  inside(() => {
    db.prepare(
      "INSERT INTO core_parameters(id,company_id,project_id,code,setting_value,state,created_at,created_by,updated_at,updated_by) VALUES('try','CLS','LVR-A','inv.transfer.costs_borne_by','SENDING','Live','x','x','x','x')",
    ).run();
    const { id } = ask("naresh.p", 10000);
    agree(id, "venkat.s", "ramesh.p", "lakshmi.v");
    send(id);
    const order = row(
        "SELECT o.id,l.event_id FROM proc_orders o JOIN proc_order_lines l ON l.order_id=o.id WHERE o.reference='SO-0009'",
      ),
      committed = cost(bridge)[0],
      t = receive(
        id,
        [10000],
        [
          {
            kind: "LIFTING",
            amountPaise: 100000,
            sourceType: "SERVICE",
            sourceId: "SO-0009",
          },
        ],
      );
    assert.ok(order.event_id);
    assert.equal(t.borneBy, bridge);
    assert.equal(t.lines[0].costing.landedRatePaise, 605000);
    assert.equal(sumOf(t.reference, lake), 6050000);
    assert.equal(sumOf(t.reference, bridge), -6050000 + 100000);
    // The order gives up what the transfer paid from it.
    assert.equal(committed - cost(bridge)[0], 100000);
  }));
test("stock by site adds up to the stock itself, and names what is spare", () => {
  const site = (who, q) => stockBySite(now, actor(who), q),
    { stores, rows } = site("raju.k", { size: 100 }),
    row1 = rows.find((r) => r.codes.length === 2 && /cement/i.test(r.name)),
    cell = (code) => row1.cells.find((c) => c.storeId === storeId(code));
  assert.deepEqual(
    stores.map((x) => x.code),
    ["LVR-MS", "LVR-YD", "NH44-FT1", "NH44-MS"],
  );
  const sums = row(
    "SELECT sum(quantity_milli) q,sum(value_paise) v FROM inv_stock WHERE deleted_at IS NULL",
  );
  assert.deepEqual(
    ["quantityMilli", "valuePaise"].map((k) =>
      rows.flatMap((r) => r.cells).reduce((n, c) => n + c[k], 0),
    ),
    [sums.q, sums.v],
  );
  assert.deepEqual(
    [cell("LVR-MS").quantityMilli, cell("LVR-MS").valuePaise],
    [94000, 58656000],
  );
  assert.deepEqual(
    [cell("NH44-MS").quantityMilli, cell("NH44-MS").valuePaise],
    [132000, 79860000],
  );
  assert.deepEqual(
    row1.transit.map((t) => [t.reference, t.quantityMilli, t.valuePaise]),
    [["STO-0001", 40000, 24200000]],
  );
  assert.deepEqual([row1.totalMilli, row1.totalPaise], [266000, 162716000]);
  // 132.000 t less the 14 days' use of NH-44; Lakeview needs all of its own.
  const used = row(
    "SELECT sum(out_milli) n FROM inv_stock_moves WHERE store_id=? AND item_id=? AND doc_type='INV_ISSUE' AND moved_on BETWEEN '2026-12-04' AND '2026-12-17'",
    storeId("NH44-MS"),
    itemRow(bulk, bridge).id,
  ).n;
  assert.equal(cell("NH44-MS").spareMilli, 132000 - used);
  assert.equal(cell("LVR-MS").spareMilli, 0);
  // A Site Engineer reads quantities without values.
  const plain = site("kiran.j", {}).rows.flatMap((r) => r.cells);
  assert.ok(plain.length && plain.every((c) => c.valuePaise === null));
  assert.ok(site("kiran.j", {}).rows.every((r) => r.totalPaise === null));
});
test("find stock leaves out what is reserved, on hold or needed", () =>
  inside(() => {
    const find = (who, name, qty, to = "LVR-MS", project = lake) =>
        findStock(now, actor(who), {
          itemId: itemRow(name, project).id,
          qty,
          toStoreId: storeId(to),
        }).rows,
      [there] = find("naresh.p", cement, 10000);
    assert.deepEqual(
      [there.store, there.enough, there.ratePaise],
      ["NH-44 main store", true, 605000],
    );
    assert.equal(find("kiran.j", cement, 10000)[0].ratePaise, null);
    assert.equal(find("naresh.p", cement, 100000)[0].enough, false);
    refuses(() => find("gopal.k", cement, 1), 403, /./);
    // A store of the same project comes before the other site.
    bring(now, "LVR-YD", cement, 50000, 600000);
    assert.deepEqual(
      find("naresh.p", cement, 10000).map((r) => r.project),
      [lake, bridge],
    );
    const yard = () =>
      find("naresh.p", cement, 10000).find((r) => r.project === lake);
    assert.equal(yard().spareMilli, 50000);
    const line = row(
      "SELECT l.id FROM inv_requisition_lines l JOIN inv_requisitions r ON r.id=l.requisition_id WHERE r.reference='SRQ-0014'",
    ).id;
    db.prepare(
      "INSERT INTO inv_reservations(id,company_id,project_id,created_at,created_by,updated_at,updated_by,store_id,item_id,requisition_line_id,quantity_milli) VALUES('try','CLS','LVR-A','x','x','x','x',?,?,?,20000)",
    ).run(storeId("LVR-YD"), itemRow(cement).id, line);
    assert.equal(yard().spareMilli, 30000);
  }));
test("gate passes: who approves, who is reminded and what comes back", () =>
  inside(() => {
    const pass = (body, line = {}) =>
      createGatePass(
        now,
        actor("naresh.p"),
        {
          storeId: storeId("LVR-MS"),
          kind: "RETURNABLE",
          partyName: "Sample Workshop",
          reason: "Repair",
          lines: [
            {
              description: "Needle vibrator",
              quantityMilli: 2000,
              valuePaise: 1000000,
              expectedBackOn: "2026-12-20",
              ...line,
            },
          ],
          ...body,
        },
        key(),
      );
    const demo = onePass(now, actor("ramesh.p"), "GP-0001");
    assert.deepEqual(
      [demo.label, demo.amountPaise, demo.dueOn],
      ["Out", 6200000, "2026-12-21"],
    );
    // Cheap and coming back: out at once.
    const cheap = pass({});
    assert.deepEqual([cheap.label, cheap.sent], ["Out", false]);
    refuses(
      () => inside(() => pass({}, { expectedBackOn: null })),
      422,
      /comes back/,
    );
    refuses(
      () =>
        createGatePass(
          now,
          actor("kiran.j"),
          { storeId: storeId("LVR-MS") },
          key(),
        ),
      403,
      /./,
    );
    // From ₹50,000.00 and what stays away: the Project Manager. A sale: Finance.
    const dear = pass({}, { valuePaise: 5000000 });
    assert.equal(dear.label, "Waiting for approval");
    decide(now, "ramesh.p", "INV_GATEPASS", dear.id);
    assert.equal(onePass(now, actor("ramesh.p"), dear.id).label, "Out");
    const sold = pass(
      { kind: "NOT_RETURNABLE", forSale: true },
      { description: "Empty cement bags" },
    );
    decide(now, "ramesh.p", "INV_GATEPASS", sold.id);
    assert.equal(onePass(now, actor("ramesh.p"), sold.id).state, "SUBMITTED");
    decide(now, "lakshmi.v", "INV_GATEPASS", sold.id);
    assert.equal(
      onePass(now, actor("ramesh.p"), sold.id).label,
      "Left the site",
    );
    // Stock that stays away leaves at its average.
    const away = pass(
      { kind: "NOT_RETURNABLE" },
      { itemId: itemRow(cement).id, quantityMilli: 1000 },
    );
    decide(now, "ramesh.p", "INV_GATEPASS", away.id);
    assert.deepEqual(stock("LVR-MS", cement), [93000, 58656000 - 624000]);
    // The guard's list, and the line that is past its day.
    const open = (deps) =>
        listGatePasses(deps, actor("naresh.p"), {
          storeId: storeId("LVR-MS"),
          open: "true",
        }).rows,
      late = moment("2026-12-24T06:00Z"),
      reminders = (who) =>
        invNeeds(late, actor(who), lake).filter((r) =>
          r.id.startsWith("inv-pass:"),
        );
    assert.deepEqual(
      open(now).map((r) => r.label),
      ["Out", "Out", "Out"],
    );
    assert.equal(
      open(late).find((r) => r.reference === "GP-0001").label,
      "Overdue 3 days",
    );
    assert.equal(reminders("naresh.p").length, 3);
    assert.equal(reminders("ramesh.p").length, 3);
    assert.equal(reminders("kiran.j").length, 0);
    // One of the two comes back, then the other.
    const back = (quantityMilli) =>
      returnGatePass(late, actor("naresh.p"), cheap.id, {
        lines: [{ lineId: cheap.lines[0].id, quantityMilli }],
      });
    assert.equal(back(1000).state, "OUT");
    refuses(() => back(1500), 422, /only 1.000 Nos is out/);
    assert.equal(back(1000).label, "Back");
    refuses(() => back(1), 409, /Nothing is out/);
    assert.equal(reminders("naresh.p").length, 2);
  }));
test("a returned transfer can be withdrawn and never moves stock", () =>
  inside(() => {
    const { id } = ask("naresh.p", 10000),
      f = workflow(now),
      who = actor("venkat.s"),
      { taskId } = f.protocol(who, { docType: "INV_TRANSFER", docId: id });
    f.transition(
      who,
      taskId,
      "act",
      { action: "reject", comment: "Needed here" },
      key(),
    );
    assert.equal(sto(id).label, "Rejected");
    refuses(() => inside(() => send(id)), 409, /rejected/);
    assert.deepEqual(stock("NH44-MS", bulk, bridge), [132000, 79860000]);
  }));
test("the routes answer the people of both sites and nobody else", async () => {
  const site = await login("naresh.p"),
    far = await login("yadagiri.m"),
    engineer = await login("kiran.j"),
    pm = await login("ramesh.p"),
    farPm = await login("venkat.s"),
    outside = await login("kavitha.n"),
    list = "inv/transfers",
    one = list + "/STO-0001",
    checks =
      `?fromStoreId=${storeId("NH44-MS")}&toStoreId=${storeId("LVR-MS")}` +
      `&itemId=${encodeURIComponent(itemRow(bulk, bridge).id)}&toItemId=${encodeURIComponent(itemRow(cement).id)}`,
    finds = `inv/stock/find?itemId=${encodeURIComponent(itemRow(cement).id)}&qty=10000&toStoreId=${storeId("LVR-MS")}`,
    passes = "inv/gate-passes";
  const start = await site(list + "/start" + checks),
    bulkRow = start.items.find((i) => i.name === bulk);
  assert.deepEqual(
    [bulkRow.freeMilli, bulkRow.ratePaise, bulkRow.toItemId],
    [132000, 605000, itemRow(cement).id],
  );
  const words = await site(
    list + "/check" + checks + "&toWbsCode=LVR-A.01&quantityMilli=90000",
  );
  assert.deepEqual(
    [words.valuePaise, words.approvers.length, words.blocked],
    [54450000, 4, false],
  );
  assert.ok(words.works.some((w) => w.code === "LVR-A.01"));
  assert.equal((await far(one)).reference, "STO-0001");
  assert.equal((await engineer(one)).amountPaise, null);
  assert.equal((await farPm(one)).amountPaise, 24200000);
  assert.equal((await pm(list + "?projectId=LVR-A")).rows.length, 1);
  assert.equal(
    (await pm(list + "?projectId=LVR-A&status=Received")).rows.length,
    0,
  );
  assert.equal(
    (await farPm(list + "?projectId=NH44-B&direction=out&status=In transit"))
      .rows[0].reference,
    "STO-0001",
  );
  for (const read of [pm, far])
    assert.equal(String((await read(one + "/challan")).subarray(0, 4)), "%PDF");
  await engineer(one + "/challan", "GET", undefined, 403);
  assert.equal((await site("inv/stock/by-site")).stores.length, 2);
  assert.equal((await site(finds)).rows[0].project, bridge);
  // The server runs on the day of the test, so the pass is out or overdue.
  assert.match(
    (await pm(passes + "?open=true")).rows[0].label,
    /^(Out|Overdue \d+ days?)$/,
  );
  assert.equal(
    (await pm(passes + "/GP-0001")).party,
    "Sri Sai Motor Rewinding",
  );
  assert.equal(
    (await site(passes + "/start?projectId=LVR-A")).stores.length,
    2,
  );
  assert.equal(
    String((await pm(passes + "/GP-0001/print")).subarray(0, 4)),
    "%PDF",
  );
  for (const path of [
    list,
    list + "/start",
    list + "/check" + checks,
    one,
    one + "/challan",
    "inv/stock/by-site",
    finds,
    passes,
    passes + "/start",
    passes + "/GP-0001",
    passes + "/GP-0001/print",
  ])
    await outside(path, "GET", undefined, 403);
  await far(passes + "/GP-0001", "GET", undefined, 403);
  // Every write asks for its right.
  await pm(
    list,
    "POST",
    { fromStoreId: storeId("NH44-MS"), toStoreId: storeId("LVR-MS") },
    403,
  );
  await pm(one + "/dispatch", "POST", {}, 403);
  await far(one + "/receive", "POST", { lines: [] }, 403);
  await far(one + "/costs", "POST", { costs: threeCosts }, 403);
  await site(one + "/check", "POST", {}, 403);
  await outside(
    one + "/settle",
    "POST",
    { lineId: "x", part: "SHORT", how: "CLAIM", note: "x" },
    403,
  );
  await engineer(passes, "POST", { storeId: storeId("LVR-MS") }, 403);
  await engineer(passes + "/GP-0001/return", "POST", {}, 403);
  await site(one + "/costs", "POST", { costs: threeCosts }, 409);
  const [line] = (await site(one)).lines;
  await site(
    one + "/receive",
    "POST",
    {
      lines: [
        { lineId: line.id, goodMilli: 1, damagedMilli: 0, shortMilli: 0 },
      ],
    },
    422,
  );
  const made = await site(
    list,
    "POST",
    {
      fromStoreId: storeId("NH44-MS"),
      toStoreId: storeId("LVR-MS"),
      reason: "Next week",
      needBy: row("SELECT date('now','+30 day') d").d,
      lines: [
        {
          itemId: itemRow(bulk, bridge).id,
          toItemId: itemRow(cement).id,
          toWbsCode: "LVR-A.01",
          quantityMilli: 1000,
        },
      ],
    },
    201,
  );
  assert.equal(made.reference, "STO-0002");
  assert.equal(
    (await site(passes + "/GP-0001/return", "POST", {})).label,
    "Back",
  );
});
