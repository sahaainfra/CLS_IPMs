import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import {
  all,
  cost,
  decide,
  inside,
  itemRow,
  key,
  lake,
  bridge,
  moment,
  refuses,
  row,
  stock,
  storeId,
} from "./helpers/receipts.js";
import { createChange } from "../src/server/modules/fin/changes.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import {
  oneAdjustment,
  writeOffStock,
} from "../src/server/modules/inv/adjustments.js";
import {
  ageingRules,
  listAgeing,
  monthly,
  noteAgeing,
  seeAgeing,
} from "../src/server/modules/inv/ageing.js";
import { invNeeds } from "../src/server/modules/inv/home.js";
import { itemCard } from "../src/server/modules/inv/itemCard.js";
import { post } from "../src/server/modules/inv/posting.js";
import {
  listReductions,
  makeReduction,
  monthEnd,
  oneReduction,
  reviseReduction,
} from "../src/server/modules/inv/reductions.js";
import { findStock } from "../src/server/modules/inv/stockBySite.js";
import { ledger } from "../src/server/modules/bud/ledger.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const now = moment("2026-12-18T06:00Z"),
  at = (day) => moment(day + "T06:00Z"),
  ply = "Shuttering plywood 12 mm",
  pipe = "GI pipe 50 mm",
  type = "INV_VALUE_REDUCTION";

const aged = (name, deps = now, who = "mahesh.r") =>
  listAgeing(deps, actor(who)).rows.find((r) => r.item === name);
const run = (project = lake, deps = now) => makeReduction(deps, "CLS", project);
const one = (id, who = "mahesh.r") => oneReduction(now, actor(who), id);
const figures = (r) => [
  r.quantityMilli,
  r.days,
  r.band,
  r.costPaise,
  r.reducedPaise,
  r.currentPaise,
  r.proposedPaise,
];
const booked = (docNo) =>
  all(
    "SELECT kind k,amount_paise a FROM bud_cost_entries WHERE doc_no=? AND deleted_at IS NULL",
    docNo,
  );
const queue = (event) =>
  all(
    "SELECT doc_no n,amount_paise a FROM core_posting_queue WHERE event_name=? ORDER BY rowid",
    event,
  );
// Stock moves like an issue, a transfer or a receipt would post it.
const move = (deps, code, name, project, more, docType = "INV_ISSUE") =>
  post(
    {
      deps,
      actor: actor("mahesh.r"),
      s: store(deps, actor("mahesh.r")),
      projectId: project,
    },
    {
      docType,
      docId: key(),
      docNo: "TEST-1",
      movedOn: deps.today,
      lines: [
        {
          lineId: key(),
          storeId: storeId(code),
          itemId: itemRow(name, project).id,
          ...more,
        },
      ],
    },
  );
const on = (day) => Object.assign(at(day), { today: day });
const change = (key_, values, who = "lakshmi.v") =>
  createChange(
    withFinance(now),
    actor(who),
    {
      title: "Stock ageing rule",
      reason: "Confirmed by Finance",
      items: [{ kind: "STOCK_AGEING", key: key_, values }],
    },
    key(),
  );
const rule = {
  slowDays: 90,
  nonMovingDays: 365,
  slowRate: 1,
  nonMovingRate: 2,
  floor: 10,
};

test("the demo has one slow and one non-moving item, all else moves", () => {
  const page = listAgeing(now, actor("mahesh.r"));
  assert.deepEqual(figures(aged(ply)), [
    140000,
    120,
    "SLOW",
    25900000,
    0,
    25900000,
    259000,
  ]);
  assert.deepEqual(figures(aged(pipe)), [
    120000,
    564,
    "NON_MOVING",
    4920000,
    984000,
    3936000,
    98400,
  ]);
  assert.deepEqual(
    [page.counts.SLOW, page.counts.NON_MOVING, page.totals.proposedPaise],
    [1, 1, 357400],
  );
  assert.deepEqual(page.buckets.map((b) => b.items).slice(1), [1, 0, 1]);
  assert.equal(
    page.buckets.reduce((n, b) => n + b.costPaise, 0),
    row("SELECT sum(value_paise) n FROM inv_stock WHERE quantity_milli>0").n,
  );
  // Cement and the like follow their shelf life.
  assert.equal(aged("Cement OPC 53 grade").band, "SHELF");
});
test("the band changes at exactly 90 and 365 days", () => {
  for (const [day, band] of [
    ["2026-11-17", "MOVING"],
    ["2026-11-18", "SLOW"],
    ["2027-08-19", "SLOW"],
    ["2027-08-20", "NON_MOVING"],
  ])
    assert.equal(aged(ply, at(day)).band, band, day);
});
test("a receipt does not make old stock young, an issue does", () =>
  inside(() => {
    const day = on("2026-12-18");
    move(
      day,
      "LVR-MS",
      ply,
      lake,
      { inMilli: 1000, valuePaise: 185000 },
      "INV_GRN",
    );
    assert.deepEqual(
      [aged(ply).days, aged(ply).lastReceipt],
      [120, "2026-12-18"],
    );
    move(day, "LVR-MS", ply, lake, { outMilli: 1000 });
    assert.deepEqual([aged(ply).days, aged(ply).band], [0, "MOVING"]);
  }));
test("the rate counts on the original cost and stops at the floor", () => {
  assert.equal(monthly(100000, 0, 1, 10), 1000);
  assert.equal(monthly(100000, 50000, 2, 10), 2000);
  assert.equal(monthly(100000, 89500, 1, 10), 500);
  assert.equal(monthly(100000, 90000, 2, 10), 0);
  // Steel can keep all of its value.
  assert.equal(monthly(100000, 0, 2, 100), 0);
});
test("nothing changes before Finance approves, and the stock stays at cost", () =>
  inside(() => {
    const id = run(),
      before = cost();
    let d = one(id);
    assert.match(d.reference, /^VRD-\d{4}$/);
    assert.deepEqual(
      [d.amountPaise, d.month, d.label],
      [259000, "2026-12", "Waiting for approval"],
    );
    assert.deepEqual(d.rules, [{ band: "Slow-moving", rate: 1, floor: 10 }]);
    assert.deepEqual(d.waitingWith, [actor("ramesh.p").name]);
    decide(now, "ramesh.p", type, id);
    assert.equal(aged(ply).currentPaise, 25900000);
    assert.deepEqual(booked(d.reference), []);
    assert.equal(queue("inv.value_reduction.posted").length, 0);
    // Below one lakh the CFO is not asked.
    decide(now, "lakshmi.v", type, id);
    d = one(id);
    assert.deepEqual(
      [d.label, d.postedOn, d.finance, d.lines[0].afterPaise],
      [
        "Posted",
        "2026-12-18",
        "Waiting for Finance posting rules (Step 23)",
        25641000,
      ],
    );
    assert.deepEqual(figures(aged(ply)), [
      140000,
      120,
      "SLOW",
      25900000,
      259000,
      25641000,
      null,
    ]);
    assert.deepEqual(stock("LVR-MS", ply), [140000, 25900000]);
    // On its own line in the ledger, not in committed or actual cost.
    assert.deepEqual(booked(d.reference), [{ k: "REDUCTION", a: 259000 }]);
    assert.deepEqual(cost(), before);
    const who = actor("mahesh.r"),
      rows = ledger(
        { deps: now, actor: who, s: store(now, who), projectId: lake },
        { by: "wbs" },
      );
    assert.equal(
      rows.reduce((n, r) => n + (r.stockReduction ?? 0), 0),
      259000,
    );
    assert.deepEqual(queue("inv.value_reduction.posted"), [
      { n: d.reference, a: 259000 },
    ]);
  }));
test("the pipe keeps its opening reduction and both projects have their own paper", () =>
  inside(() => {
    const id = run(bridge);
    decide(now, "venkat.s", type, id);
    decide(now, "lakshmi.v", type, id);
    assert.deepEqual(
      [aged(pipe).reducedPaise, aged(pipe).currentPaise],
      [1082400, 3837600],
    );
    const event = JSON.parse(
      row(
        "SELECT payload p FROM wf_outbox WHERE event='inv.value_reduction.posted' ORDER BY rowid DESC",
      ).p,
    );
    assert.equal(event.lines[0].expenseAccount, "510001");
    assert.equal(event.lines[0].provisionAccount, "130005");
    // One for a month.
    assert.equal(run(bridge), null);
    run();
    assert.equal(
      listReductions(now, actor("mahesh.r"), { month: "2026-12" }).rows.length,
      2,
    );
  }));
test("from one lakh in the month the CFO decides as well", () =>
  inside(() => {
    db.prepare(
      "UPDATE inv_stock SET value_paise=1000000000 WHERE store_id=? AND item_id=?",
    ).run(storeId("LVR-MS"), itemRow(ply).id);
    const id = run();
    assert.equal(one(id).amountPaise, 10000000);
    decide(now, "ramesh.p", type, id);
    decide(now, "lakshmi.v", type, id);
    assert.equal(one(id).label, "Waiting for approval");
    decide(now, "suresh.b", type, id);
    assert.equal(one(id).label, "Posted");
  }));
test("an issue at cost releases its share of the reduction", () =>
  inside(() => {
    // 30 of 120 m leave at Rs 410, and a quarter of Rs 9,840 with them.
    const [done] = move(on("2026-12-18"), "NH44-MS", pipe, bridge, {
      outMilli: 30000,
    });
    assert.deepEqual([done.valuePaise, done.releasedPaise], [1230000, 246000]);
    assert.deepEqual(
      [aged(pipe).costPaise, aged(pipe).reducedPaise, aged(pipe).currentPaise],
      [3690000, 738000, 2952000],
    );
    assert.deepEqual(booked("TEST-1"), [{ k: "REDUCTION", a: -246000 }]);
    assert.deepEqual(queue("inv.value_reduction.released"), [
      { n: "TEST-1", a: -246000 },
    ]);
    // The rest leaves with the rest.
    move(on("2026-12-18"), "NH44-MS", pipe, bridge, { outMilli: 90000 });
    assert.equal(
      row("SELECT sum(amount_paise) n FROM inv_reduction_releases").n,
      984000,
    );
  }));
test("a write-off loses only what was not reduced before", () =>
  inside(() => {
    const a = writeOffStock(
      now,
      actor("yadagiri.m"),
      {
        storeId: storeId("NH44-MS"),
        itemId: itemRow(pipe, bridge).id,
        source: "UNUSED",
        quantityMilli: 120000,
        note: "Too old to use",
      },
      key(),
    );
    assert.deepEqual(
      [a.lines[0].valuePaise, a.lines[0].reducedPaise],
      [4920000, 984000],
    );
    decide(now, "venkat.s", "INV_ADJUST", a.id);
    assert.deepEqual(stock("NH44-MS", pipe, bridge), [120000, 4920000]);
    decide(now, "lakshmi.v", "INV_ADJUST", a.id);
    assert.deepEqual(stock("NH44-MS", pipe, bridge), [0, 0]);
    const done = oneAdjustment(now, actor("mahesh.r"), a.id);
    assert.equal(done.lines[0].reducedPaise, 984000);
    assert.deepEqual(booked(a.reference), [{ k: "ACTUAL", a: 3936000 }]);
    assert.deepEqual(queue("inv.adjust.posted").at(-1), {
      n: a.reference,
      a: 3936000,
    });
  }));
test("Finance changes the rules through a change request, never at once", () =>
  inside(() => {
    refuses(() => change("ALL", rule, "ramesh.p"), 403, /./);
    refuses(
      () => change("ALL", { ...rule, slowDays: 400 }),
      422,
      /Non-moving starts after/,
    );
    const category = row(
      "SELECT category_code c FROM mdm_item_profiles WHERE id=?",
      itemRow(pipe, bridge).id,
    ).c;
    // A category that keeps its value, like steel.
    const c = change(category, { ...rule, floor: 100 });
    assert.equal(aged(pipe).proposedPaise, 98400);
    assert.equal(ageingRules(now, actor("ramesh.p")).waiting.length, 1);
    for (const who of ["suresh.b"])
      decide(withFinance(now), who, "FMC_CHANGE", c.id);
    assert.deepEqual(
      [aged(pipe).band, aged(pipe).proposedPaise],
      ["NON_MOVING", 0],
    );
    assert.equal(run(bridge), null);
    const rules = ageingRules(now, actor("ramesh.p"));
    assert.deepEqual(
      rules.rows.map((r) => [r.category, r.source, r.floor]),
      [
        ["ALL", "Default", 10],
        [category, "Changed", 100],
      ],
    );
    assert.equal(rules.canEdit, false);
    assert.equal(ageingRules(now, actor("lakshmi.v")).canEdit, true);
  }));
test("what comes back is counted again and sent by the Storekeeper", () =>
  inside(() => {
    const id = run();
    decide(now, "ramesh.p", type, id, "return", "Forty sheets are in use");
    move(
      on("2026-12-18"),
      "LVR-MS",
      ply,
      lake,
      { outMilli: 40000 },
      "INV_RETURN",
    );
    refuses(
      () => reviseReduction(now, actor("ramesh.p"), id, key()),
      403,
      /Storekeeper/,
    );
    const d = reviseReduction(now, actor("naresh.p"), id, key());
    assert.deepEqual(
      [d.label, d.lines.length, d.lines[0].quantityMilli],
      ["Waiting for approval", 1, 100000],
    );
    assert.equal(one(id).amountPaise, 185000);
  }));
test("the run is made on the last day of the month only", () =>
  inside(() => {
    monthEnd(at("2026-12-30"), "CLS");
    assert.equal(listReductions(now, actor("mahesh.r")).rows.length, 0);
    monthEnd(at("2026-12-31"), "CLS");
    monthEnd(at("2026-12-31"), "CLS");
    assert.equal(listReductions(now, actor("mahesh.r")).rows.length, 2);
  }));
test("those who can act are told once", () =>
  inside(() => {
    const seen = (who, project = lake) =>
        invNeeds(now, actor(who), project).filter((n) =>
          n.id.startsWith("inv-ageing:"),
        ),
      scheduler = { companyId: "CLS", userId: "scheduler" };
    noteAgeing(now, scheduler);
    noteAgeing(now, scheduler);
    assert.equal(seen("naresh.p").length, 1);
    assert.equal(seen("ramesh.p").length, 1);
    assert.equal(seen("venkat.s", bridge).length, 1);
    assert.equal(seen("rajesh.b", bridge).length, 1);
    assert.match(seen("rajesh.b", bridge)[0].title, /Non-moving/);
    seeAgeing(
      now,
      actor("ramesh.p"),
      seen("ramesh.p")[0].id.split(":").slice(1).join(":"),
    );
    noteAgeing(now, scheduler);
    assert.equal(seen("ramesh.p").length, 0);
  }));
test("a site that needs the item is found, and the item card has both values", () => {
  const found = findStock(now, actor("naresh.p"), {
    itemId: itemRow(ply).id,
    fromStoreId: storeId("LVR-MS"),
  });
  assert.equal(found.freeMilli, 140000);
  assert.ok(found.rows.some((r) => r.project === bridge));
  assert.ok(found.rows.every((r) => r.storeId !== storeId("LVR-MS")));
  const card = itemCard(now, actor("naresh.p"), {
    storeId: storeId("LVR-MS"),
    itemId: itemRow(ply).id,
    from: "2026-12-01",
    to: "2026-12-18",
  });
  assert.equal(card.ageing.band, "SLOW");
  assert.ok(card.writeOff.some((x) => x.source === "UNUSED"));
});
test("the routes ask for the right", async () => {
  const keeper = await login("naresh.p"),
    engineer = await login("kiran.j"),
    finance = await login("lakshmi.v");
  for (const path of ["ageing", "ageing/settings", "value-reductions"]) {
    assert.ok((await keeper("inv/" + path)).rows, path);
    assert.ok((await finance("inv/" + path)).rows, path);
    await engineer("inv/" + path, "GET", undefined, 403);
  }
  const id = run();
  assert.equal((await keeper("inv/value-reductions/" + id)).id, id);
  await engineer("inv/value-reductions/" + id, "GET", undefined, 403);
  await keeper("inv/value-reductions/" + id + "/again", "POST", {}, 409);
});
