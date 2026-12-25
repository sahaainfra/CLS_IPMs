import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withInv } from "../src/server/modules/inv/index.js";
import { withMdm } from "../src/server/modules/mdm/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { monthEnd } from "../src/server/modules/inv/reductions.js";
// Stores from the receipt to the reconciliation on the demo story of
// 18 Dec 2026, through the real API only. The month end is the nightly job.
const lake = "LVR-A",
  bridge = "NH44-B",
  steel = "TMT Fe550D · Reinforcement",
  cement = "Cement OPC 53 grade",
  aggregate = "20 mm aggregate",
  sand = "M-sand",
  picture = readFileSync(new URL("../seeds/demo/challan.png", import.meta.url));
// The balance of every store and item is the sum of its moves, in quantity and
// in value, and the last balance written beside them. Nothing is below zero.
export function stockHolds(db) {
  const rows = db
    .prepare(
      `SELECT k.quantity_milli AS q,k.value_paise AS v,k.damaged_milli AS dq,k.damaged_paise AS dv,
        coalesce(sum(CASE WHEN coalesce(m.bin,'')<>'DAMAGED' THEN m.in_milli-m.out_milli END),0) AS mq,
        coalesce(sum(CASE WHEN coalesce(m.bin,'')<>'DAMAGED' THEN CASE WHEN m.out_milli>0 THEN -m.value_paise ELSE m.value_paise END END),0) AS mv,
        coalesce(sum(CASE WHEN m.bin='DAMAGED' THEN m.in_milli-m.out_milli END),0) AS mdq,
        coalesce(sum(CASE WHEN m.bin='DAMAGED' THEN CASE WHEN m.out_milli>0 THEN -m.value_paise ELSE m.value_paise END END),0) AS mdv,
        k.store_id AS store,k.item_id AS item
       FROM inv_stock k LEFT JOIN inv_stock_moves m ON m.store_id=k.store_id AND m.item_id=k.item_id
       GROUP BY k.id`,
    )
    .all();
  assert.ok(rows.length);
  for (const r of rows) {
    assert.deepEqual([r.q, r.v, r.dq, r.dv], [r.mq, r.mv, r.mdq, r.mdv]);
    assert.ok(r.q >= 0 && r.v >= 0 && r.dq >= 0 && r.dv >= 0);
  }
  return rows.length;
}
export async function storesWalk(login, db, config, clock) {
  const people = new Map();
  const as = async (user) => {
    if (!people.has(user)) people.set(user, await login(user));
    return people.get(user);
  };
  const say = (n, text) => console.log("PASS stores " + n + ": " + text);
  const loginOf = (name) => name.toLowerCase().replace(" ", ".");
  const naresh = await as("naresh.p"),
    yadagiri = await as("yadagiri.m"),
    kiran = await as("kiran.j"),
    ramesh = await as("ramesh.p"),
    mahesh = await as("mahesh.r"),
    sunil = await as("sunil.t"),
    anand = await as("anand.k");
  const places = Object.fromEntries(
    (await mahesh("inv/stores?projectId=all")).rows.map((r) => [r.code, r.id]),
  );
  const stockRows = async (projectId) =>
    (await mahesh("inv/stock?projectId=" + projectId)).rows;
  const stockAt = async (projectId, code, item) =>
    (await stockRows(projectId)).find(
      (r) => r.storeId === places[code] && r.item === item,
    );
  const stock = async (projectId, code, item) => {
    const r = await stockAt(projectId, code, item);
    return [r?.quantityMilli ?? 0, r?.valuePaise ?? 0];
  };
  const values = async () =>
    Promise.all(
      [lake, bridge].map(
        async (p) => (await mahesh("inv/stock?projectId=" + p)).totalPaise,
      ),
    );
  const ledger = async (projectId) =>
    (await mahesh("bud/ledger?projectId=" + projectId + "&by=wbs")).rows;
  const sums = async (projectId, key) =>
    (await ledger(projectId)).reduce((n, r) => n + (r[key] ?? 0), 0);
  const cost = async (projectId) => [
    await sums(projectId, "committed"),
    await sums(projectId, "actual"),
  ];
  const tiles = async (projectId) =>
    Object.fromEntries(
      (await mahesh("inv/home?projectId=" + projectId)).tiles.map((t) => [
        t.key,
        t.value,
      ]),
    );
  const upload = async (user, projectId, purpose) => {
    const form = new FormData();
    form.append(
      "facts",
      JSON.stringify({
        projectId,
        purpose,
        taken_at: new Date(clock.now).toISOString(),
      }),
    );
    form.append(
      "file",
      new Blob([picture], { type: "image/png" }),
      purpose.toLowerCase() + ".png",
    );
    return { purpose, fileId: (await user("core/files", form)).id };
  };
  const protocol = (reader, docType, docId) =>
    reader("workflow/protocol?docType=" + docType + "&docId=" + docId);
  const act = async (user, docType, docId, back) => {
    const { taskId } = await protocol(user, docType, docId);
    assert.ok(taskId, docType + " waits for " + user.person);
    return user("workflow/tasks/" + taskId + "/act", {
      action: back ? "return" : "approve",
      comment: back ?? "Checked",
    });
  };
  // Everybody who is asked approves, in turn. Gives their names.
  const approve = async (reader, docType, docId) => {
    const names = [];
    for (;;) {
      const p = await protocol(reader, docType, docId);
      if (p.status !== "SUBMITTED") {
        assert.equal(p.status, "APPROVED", docType);
        return names;
      }
      // Either Site Engineer may check. In the story it is Kiran J.
      const { names: asked } = p.waitingWith,
        name = asked.includes("Kiran J") ? "Kiran J" : asked[0];
      names.push(name);
      assert.ok(names.length < 9, docType + " ends");
      await act(await as(loginOf(name)), docType, docId);
    }
  };

  const costOf = async (user, projectId) => {
    const { rows } = await user(
      "bud/ledger?projectId=" + projectId + "&by=wbs",
    );
    return ["committed", "actual", "stockReduction"].map((k) =>
      rows.reduce((n, r) => n + (r[k] ?? 0), 0),
    );
  };

  // 0. The same figures everywhere before anything moves.
  assert.deepEqual(await tiles(lake), {
    deliveries: 0,
    receipts: 1,
    awaited: 0,
    allocate: 1,
    low: 2,
    out: 2,
    waiting: 1,
    transit: 1,
    stockValue: 190548900,
    slow: 1,
  });
  assert.deepEqual(await tiles(bridge), {
    deliveries: 1,
    receipts: 0,
    awaited: 0,
    allocate: 1,
    low: 0,
    out: 0,
    waiting: 0,
    transit: 1,
    stockValue: 174535200,
    slow: 1,
  });
  assert.deepEqual(await values(), [190548900, 174535200]);
  const table = [
    [lake, "LVR-MS", steel, 11620, 77795900],
    [lake, "LVR-MS", cement, 94000, 58656000],
    [lake, "LVR-YD", aggregate, 168200, 24389000],
    [lake, "LVR-YD", sand, 34000, 3808000],
    [lake, "LVR-MS", "Shuttering plywood 12 mm", 140000, 25900000],
    [bridge, "NH44-MS", "TMT Fe550D · Reinforcement", 9200, 56856000],
    [bridge, "NH44-FT1", "HSD diesel", 3680000, 32899200],
    [bridge, "NH44-MS", "GI pipe 50 mm", 120000, 4920000],
  ];
  for (const [project, code, item, milli, paise] of table)
    assert.deepEqual(await stock(project, code, item), [milli, paise], item);
  const summary = async (projectId) =>
    (await mahesh("inv/reports/stock-summary?projectId=" + projectId)).totals
      .value;
  assert.deepEqual(
    [await summary(lake), await summary(bridge)],
    [190548900, 174535200],
  );
  const ageing = async (projectId, item) =>
    (await mahesh("inv/ageing?projectId=" + projectId)).rows.find(
      (r) => r.item === item,
    );
  const ply = await ageing(lake, "Shuttering plywood 12 mm"),
    pipe = await ageing(bridge, "GI pipe 50 mm");
  assert.deepEqual(
    [ply.band, ply.costPaise, pipe.band, pipe.costPaise, pipe.currentPaise],
    ["SLOW", 25900000, "NON_MOVING", 4920000, 3936000],
  );
  assert.equal(174535200 - pipe.reducedPaise, 173551200);
  assert.deepEqual(await cost(lake), [14804571000, 80649000]);
  const due = async (projectId, reference) =>
    (await mahesh("proc/follow-up?projectId=" + projectId)).rows
      .filter((r) => r.reference === reference)
      .map((r) => [r.dueOn, r.label]);
  assert.deepEqual(await due(lake, "PO-0398"), [
    ["2026-12-05", "Received"],
    ["2026-12-12", "Received short 3.800 m³"],
    ["2026-12-19", "Due"],
    ["2026-12-26", "Due"],
  ]);
  say(0, "tiles, stock, ledger, deliveries and ageing agree");

  // 1. The challan photo and the check of GRN-0003.
  await naresh("inv/grns/GRN-0003/post", {}, { status: 422 });
  await naresh(
    "inv/grns/GRN-0003/files",
    await upload(naresh, lake, "CHALLAN"),
    { status: 201 },
  );
  await naresh("inv/grns/GRN-0003/post", {});
  assert.equal((await kiran("inv/grns/GRN-0003/check", {})).state, "POSTED");
  assert.deepEqual(await stock(lake, "LVR-YD", aggregate), [308200, 44689000]);
  assert.equal((await due(lake, "PO-0398"))[2][1], "Partly received");
  assert.deepEqual(await cost(lake), [14784271000, 100949000]);
  say(1, "GRN-0003 is posted, the yard has 308.200 m³");

  // 2. The cement of NH-44 comes, with its costs, its damage and the write-off.
  const before = [await cost(lake), await cost(bridge)],
    [road] = (await naresh("inv/transfers/STO-0001")).lines,
    paper = (kind, amountPaise) => ({
      kind,
      amountPaise,
      sourceType: "VOUCHER",
      sourceId: "SEV-01",
    });
  const came = await naresh("inv/transfers/STO-0001/receive", {
    lines: [
      {
        lineId: road.id,
        goodMilli: 39600,
        damagedMilli: 400,
        shortMilli: 0,
        note: "8 torn bags",
      },
    ],
    costs: [
      paper("FREIGHT", 1600000),
      paper("LOADING", 120000),
      paper("UNLOADING", 120000),
    ],
    photos: [await upload(naresh, lake, "ARRIVAL")],
  });
  await kiran("inv/transfers/STO-0001/check", {});
  // The store sees quantities, the person of the reports sees the values.
  const told = (await ramesh("inv/transfers/" + came.id)).lines[0].costing;
  assert.equal(told.landedRatePaise, 651000);
  assert.deepEqual(await stock(lake, "LVR-MS", cement), [133600, 84435600]);
  assert.equal((await stockAt(lake, "LVR-MS", cement)).ratePaise, 632003);
  assert.equal((await cost(bridge))[1] - before[1][1], -24200000);
  assert.equal((await cost(lake))[1] - before[0][1], 26040000);
  assert.deepEqual(
    [(await tiles(lake)).transit, (await tiles(bridge)).transit],
    [0, 0],
  );
  await naresh("inv/transfers/STO-0001/settle", {
    lineId: road.id,
    part: "DAMAGED",
    how: "WRITE_OFF",
    note: "8 torn bags",
  });
  const [settled] = (await ramesh("inv/transfers/STO-0001")).lines,
    torn = await ramesh("inv/adjustments/" + settled.damageOff.reference);
  assert.equal(Math.abs(torn.lines[0].valuePaise), 260400);
  const tornBy = await approve(naresh, "INV_ADJUST", torn.id);
  assert.deepEqual(await stock(lake, "LVR-MS", cement), [133600, 84435600]);
  stockHolds(db);
  say(
    2,
    "STO-0001 landed at 6,510.00, " +
      tornBy.join(" and ") +
      " wrote off 0.400 t",
  );

  // 3. The steel of slab 14 leaves and Kiran J acknowledges it.
  const srq = await naresh("inv/requisitions/SRQ-0014"),
    slip = await naresh(
      "inv/issues",
      {
        kind: "WBS",
        storeId: places["LVR-MS"],
        issuedTo: "CLS:kiran.j",
        photos: [await upload(naresh, lake, "HANDOVER")],
        lines: [{ requisitionLineId: srq.lines[0].id, quantityMilli: 11620 }],
      },
      { status: 201 },
    );
  await kiran("inv/issues/" + slip.id + "/acknowledge", {});
  assert.deepEqual(await stock(lake, "LVR-MS", steel), [0, 0]);
  const low = (await naresh("inv/reorder?projectId=" + lake)).rows,
    lowSteel = low.find((r) => r.item === steel);
  assert.equal(lowSteel.word, "LOW", "TMT is below its minimum");
  say(3, slip.reference + " took the last 11.620 MT to slab 14");

  // 4. ADJ-0001 goes back once, then through its two approvals.
  const yard = await ramesh("inv/adjustments/ADJ-0001");
  const paid = await cost(lake),
    back = await act(ramesh, "INV_ADJUST", yard.id, "Measure once more");
  assert.equal(back.status, "RETURNED");
  await naresh("workflow/instances/" + back.instanceId + "/resubmit", {});
  assert.deepEqual(await approve(naresh, "INV_ADJUST", yard.id), [
    "Ramesh P",
    "Lakshmi V",
  ]);
  const wasted = await stock(lake, "LVR-YD", aggregate);
  assert.equal(wasted[0], 308200 - 6400);
  assert.equal(wasted[1], 44689000 - 928000);
  // The loss is a cost of the project of its own: wastage.
  assert.deepEqual(await cost(lake), [paid[0], paid[1] + 928000]);
  stockHolds(db);
  say(4, "ADJ-0001 took 6.400 m³ and 9,280.00 out of the yard");

  // 5. One draft indent for M-sand, raised by the buyer.
  const lowSand = low.find((r) => r.item === sand),
    ask = "inv/reorder/" + lowSand.storeId + "/" + lowSand.itemId + "/suggest",
    first = await naresh(ask, {}),
    again = await naresh(ask, {});
  assert.deepEqual([again.already, again.indent.id], [true, first.indent.id]);
  const drafts = (await sunil("proc/indents?projectId=" + lake)).rows.filter(
    (r) => r.id === first.indent.id,
  );
  assert.equal(drafts.length, 1);
  const raised = await sunil(
    "proc/indents/" + first.indent.id + "/submit",
    {},
    { status: 202 },
  );
  assert.equal(raised.lines[0].inBudget, true);
  say(5, first.indent.reference + ": " + raised.lines[0].gateWords);

  // 6. Diesel for EX-4 has both sides in the plant's own matching.
  const machine = db
    .prepare(
      "SELECT machine_id AS id FROM inv_issue_slips WHERE reference='ISS-0066'",
    )
    .get().id;
  const diesel = await stockAt(bridge, "NH44-FT1", "HSD diesel");
  const filled = await yadagiri(
    "inv/issues",
    {
      kind: "MACHINE",
      storeId: places["NH44-FT1"],
      machineId: machine,
      issuedTo: "CLS:srinu.m",
      meterMilli: 2298000,
      operator: "Sample Operator",
      photos: [await upload(yadagiri, bridge, "HANDOVER")],
      lines: [{ itemId: diesel.itemId, quantityMilli: 180000 }],
    },
    { status: 201 },
  );
  // The machine's own entry of the day names the slip.
  const srinu = await as("srinu.m"),
    tank = db
      .prepare("SELECT site_store_id AS id FROM inv_stores WHERE id=?")
      .get(places["NH44-FT1"]).id,
    entry = await srinu("plant/entries/fuel-issue", {
      projectId: bridge,
      storeId: tank,
      day: "2026-12-18",
      machineId: machine,
      slip: filled.reference,
      litres: "180",
      note: "Pier excavation",
    });
  await srinu("plant/entries/fuel-issue/submit", {
    ...entry,
    projectId: bridge,
  });
  await approve(srinu, "PLANT_ENTRY", entry.id);
  const matched = (
    await srinu(
      "plant/fuel/matching?projectId=NH44-B&from=2026-12-18&to=2026-12-18",
    )
  ).rows.find((r) => r.slip === filled.reference);
  assert.deepEqual(
    [
      matched.tag,
      matched.storeMilli,
      matched.machineMilli,
      matched.differenceMilli,
      matched.storeCertifiedBy,
    ],
    ["EX-4", 180000, 180000, 0, "Yadagiri M"],
  );
  say(6, filled.reference + " has the store's and the machine's side");

  // 7. The late steel of OPN-0002 comes.
  await anand(
    "proc/orders/OPN-0002/follow-ups",
    {
      note: "The truck is at the gate",
      promisedDate: "2026-12-18",
    },
    { status: 201 },
  );
  const load = (await anand("proc/follow-up?projectId=" + bridge)).rows.find(
      (r) => r.reference === "OPN-0002",
    ),
    late = await yadagiri(
      "inv/grns",
      {
        storeId: places["NH44-MS"],
        orderId: load.orderId,
        challanNo: "CH/0912",
        vehicleNo: "TS 07 1234",
        lines: [{ scheduleId: load.id, deliveredMilli: 12000 }],
      },
      { status: 201 },
    );
  await yadagiri(
    "inv/grns/" + late.id + "/files",
    await upload(yadagiri, bridge, "CHALLAN"),
    { status: 201 },
  );
  // Steel is counted by weight on the challan: nothing to measure, so no check.
  const inStore = await yadagiri("inv/grns/" + late.id + "/post", {});
  assert.equal(inStore.state, "POSTED");
  assert.equal(inStore.label, "On quality hold");
  assert.equal((await stock(bridge, "NH44-MS", steel))[0], 21200);
  assert.equal((await tiles(bridge)).deliveries, 0);
  const bought = (await mahesh("proc/home?projectId=" + bridge)).tiles;
  assert.equal(bought.find((t) => t.key === "late").value, 0);
  say(7, late.reference + " brought 12.000 MT, nothing is late");

  // 8. The pump comes back.
  const pass = await naresh("inv/gate-passes/GP-0001/return", {});
  assert.equal(pass.state, "CLOSED");
  say(8, "GP-0001 is " + pass.label);

  // 9. The reconciliations.
  const period = { projectId: lake, from: "2026-12-01", to: "2026-12-18" },
    cementId = (await stockAt(lake, "LVR-MS", cement)).itemId,
    card = async (code, itemId) =>
      ramesh(
        "inv/ledger?" +
          new URLSearchParams({ ...period, storeId: places[code], itemId }),
      ),
    agrees = async (line, code, itemId) => {
      const c = await card(code, itemId);
      assert.equal(line.opening.quantityMilli, c.opening.quantityMilli);
      assert.equal(line.closing.quantityMilli, c.closing.quantityMilli);
      assert.equal(line.closing.valuePaise, c.closing.valuePaise);
    };
  await naresh(
    "inv/reconciliations",
    { ...period, storeId: "ALL", items: [cementId] },
    { status: 422 },
  );
  const ofSand = await naresh(
    "inv/reconciliations",
    { ...period, storeId: "ALL", items: [lowSand.itemId] },
    { status: 201 },
  );
  await agrees(
    (await ramesh("inv/reconciliations/" + ofSand.id)).lines[0],
    "LVR-YD",
    lowSand.itemId,
  );
  const demo = await naresh("inv/reconciliations/MRC-0001/refresh", {}),
    path = "inv/reconciliations/" + demo.id;
  await agrees((await ramesh(path)).lines[0], "LVR-MS", cementId);
  await naresh(path + "/print?final=true", undefined, { status: 422 });
  await naresh(
    path,
    {
      lines: [
        {
          id: demo.lines[0].id,
          physicalMilli: 133200,
          remarks: "Counted with the site engineer",
          photos: [await upload(naresh, lake, "PHYSICAL_STOCK")],
        },
      ],
    },
    { method: "PATCH" },
  );
  await naresh(path + "/submit", {});
  const signed = await approve(naresh, "INV_RECON", demo.id);
  const printed = await naresh(path + "/print?view=pages&final=true"),
    words = printed.pages
      .flatMap((p) => [...p.ops, ...(p.marks ?? [])])
      .filter((o) => o.s)
      .map((o) => o.s)
      .join(" ");
  assert.equal(printed.faults, 0);
  assert.doesNotMatch(words, /DRAFT/);
  for (const name of ["Naresh P", ...signed])
    assert.ok(words.includes(name), name + " stands on the paper");
  say(9, "MRC-0001 approved by " + signed.join(", ") + " and printed");

  // 10. Two downloads with their people.
  const movement = await mahesh(
    "inv/reports/stock-movement?format=xlsx&" + new URLSearchParams(period),
  );
  assert.equal(movement.subarray(0, 2).toString(), "PK");
  const slipPages = await mahesh(
      "inv/reports/issue-slip?format=pdf&view=pages&" +
        new URLSearchParams({ ...period, id: "ISS-0002" }),
    ),
    slipWords = JSON.stringify(slipPages.pages);
  assert.equal(slipPages.faults, 0);
  for (const name of ["Naresh P, Storekeeper", "Kiran J, Receiver check"])
    assert.ok(slipWords.includes(name), name + " stands on the slip");
  const list = await mahesh(
      "inv/reports/stock-movement?" + new URLSearchParams(period),
    ),
    signOff = await mahesh("core/report-signoffs", {
      reportKey: list.logKey,
      projectId: lake,
      period: list.asOf,
      filters: { digest: list.digest, from: period.from, to: period.to },
      fileName: list.logKey + "-2026-12-18-" + lake + ".xlsx",
      rowCount: list.rows.length,
    });
  assert.equal(signOff.signOff[0].name, "Mahesh R");
  say(10, "the movement and the slip ISS-0002 carry their people");

  // 11. Who has no right gets nothing from the server.
  const kavitha = await as("kavitha.n");
  for (const page of [
    "home",
    "stock",
    "grns",
    "requisitions",
    "issues",
    "transfers",
    "counts",
    "reorder",
    "ageing",
    "reports",
    "reconciliations",
  ])
    await kavitha("inv/" + page, undefined, { status: 403 });
  await kiran("inv/reports", undefined, { status: 403 });
  await yadagiri("inv/stock?projectId=" + lake, undefined, { status: 403 });
  await yadagiri(
    "inv/ledger?" +
      new URLSearchParams({
        storeId: places["LVR-MS"],
        itemId: cementId,
      }),
    undefined,
    { status: 403 },
  );
  await yadagiri(path, undefined, { status: 403 });
  // A Site Engineer reads the same lists without any money.
  const money = (x, at = "") =>
    x && typeof x === "object"
      ? Object.entries(x).flatMap(([k, v]) =>
          /paise$|^value$/i.test(k) && Number.isFinite(v) && v
            ? [at + k]
            : money(v, at + k + "."),
        )
      : [];
  for (const page of [
    "stock?projectId=" + lake,
    "reorder?projectId=" + lake,
    "grns?projectId=" + lake,
    "issues?projectId=" + lake,
    "requisitions?projectId=" + lake,
    "transfers?projectId=" + lake,
    "counts?projectId=" + lake,
    "stock/by-site",
    "reconciliations/MRC-0001",
    "grns/GRN-0003",
    "transfers/STO-0001",
    "adjustments/ADJ-0001",
    "approvals?projectId=" + lake,
  ]) {
    // What a requisition asks for is priced at the budget rate, not the stock's.
    const told = money(await kiran("inv/" + page)).filter(
      (k) => !(page.startsWith("requisitions") && k.endsWith(".amountPaise")),
    );
    assert.deepEqual(told, [], page);
  }
  const seen = (await kiran("inv/home?projectId=" + lake)).tiles;
  assert.ok(!seen.some((x) => x.key === "stockValue"));
  stockHolds(db);
  say(11, "no right, no page; a Site Engineer reads quantities only");

  // 12. The month end proposes the value reduction, Finance approves it. The
  // day is another one, so everybody signs in again.
  clock.now = Date.parse("2026-12-31T06:00:00Z");
  people.clear();
  const director = await as("mahesh.r"),
    nightly = withMdm(
      withBudget(withProc(withInv({ db, config, clock: () => clock.now }))),
    ),
    earlier = [await costOf(director, lake), await costOf(director, bridge)];
  monthEnd(nightly, "CLS");
  monthEnd(nightly, "CLS");
  const { rows: papers } = await director(
    "inv/value-reductions?projectId=all&month=2026-12",
  );
  assert.deepEqual(
    papers
      .map((r) => [r.project, r.amountPaise])
      .sort((a, b) => a[0].localeCompare(b[0])),
    [
      [lake, 259000],
      [bridge, 98400],
    ],
  );
  const agreed = [];
  for (const r of papers)
    agreed.push(await approve(director, "INV_VALUE_REDUCTION", r.id));
  assert.ok(agreed.every((names) => names.at(-1) === "Lakshmi V"));
  // On its own line in the ledger. Committed and actual stay what they were.
  for (const [i, project, paise] of [
    [0, lake, 259000],
    [1, bridge, 98400],
  ]) {
    const [committed, actual, reduced] = await costOf(director, project);
    assert.deepEqual([committed, actual], earlier[i].slice(0, 2));
    assert.equal(reduced - earlier[i][2], paise);
  }
  stockHolds(db);
  say(12, "the value reductions of December stand on their own line");
}
