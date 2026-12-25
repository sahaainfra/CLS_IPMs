import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import { applies, chains } from "../src/server/platform/workflow/chains.js";
import { transaction } from "../src/server/platform/db/index.js";
import { withInv } from "../src/server/modules/inv/index.js";
import {
  averageRate,
  post,
  stockOf,
  valueOf,
} from "../src/server/modules/inv/posting.js";
import { nextNumber } from "../src/server/modules/inv/service.js";
import { store } from "../src/server/modules/updates/store.js";
const url = "inv/opening-stock",
  send = url + "/import";
const deps = withInv({ db, config: { mode: "test", demo: true } });
const scope = (who, projectId) => ({
  deps,
  actor: actor(who),
  s: store(deps, actor(who)),
  projectId,
});
const g = scope("naresh.p", "LVR-A");
const itemOf = (projectId, name) =>
  db
    .prepare("SELECT id,code FROM mdm_items WHERE project_id=? AND name=?")
    .get(projectId, name);
const placeOf = (code) =>
  db.prepare("SELECT id FROM inv_stores WHERE code=?").get(code).id;
const count = (table) => db.prepare("SELECT count(*) n FROM " + table).get().n;
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const rows = (...list) => ({
  storeId: placeOf("LVR-MS"),
  asOf: "2026-12-01",
  dryRun: true,
  rows: list,
});
// An item of the project that has no stock yet, with its unit.
const spare = db
  .prepare(
    "SELECT i.id,i.code,p.unit FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id WHERE i.project_id='LVR-A' AND i.in_use=1 AND p.stock_unit IS NULL ORDER BY i.code LIMIT 3",
  )
  .all();
const row = (more) => ({
  item: spare[0].code,
  quantity: "10.500",
  unit: spare[0].unit,
  rate: "1,200.50",
  ...more,
});
test("the stock counted before the ERP is approved and in the ledger", async () => {
  const naresh = await as("naresh.p");
  const { rows: list, canImport } = await naresh(url + "?projectId=LVR-A");
  assert.ok(canImport);
  assert.deepEqual(
    list.map((r) => [r.reference, r.state, r.postedOn, r.amountPaise]),
    [["OPS-0001", "APPROVED", "2026-12-01", 5869299_00]],
  );
  for (const [code, project, name, milli, value] of [
    ["LVR-MS", "LVR-A", "TMT Fe550D · Reinforcement", 11620, 777959_00],
    ["LVR-MS", "LVR-A", "Cement OPC 53 grade", 94000, 586560_00],
    ["NH44-FT1", "NH44-B", "HSD diesel", 3680000, 328992_00],
  ]) {
    const stock = stockOf(g.s, placeOf(code), itemOf(project, name).id);
    assert.deepEqual([stock.quantity_milli, stock.value_paise], [milli, value]);
  }
  // Every balance is the sum of its moves.
  assert.deepEqual(
    db
      .prepare(
        `SELECT s.id FROM inv_stock s JOIN inv_stock_moves m ON m.store_id=s.store_id AND m.item_id=s.item_id
         GROUP BY s.id HAVING s.quantity_milli<>sum(m.in_milli-m.out_milli)`,
      )
      .all(),
    [],
  );
  assert.deepEqual(
    db
      .prepare("SELECT received_milli m,made_on d FROM inv_lots ORDER BY m")
      .all()
      .map((r) => [r.m, r.d]),
    [
      [320000, "2026-11-09"],
      [412000, "2026-11-09"],
    ],
  );
  // It is not a cost of the project a second time.
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM bud_cost_entries WHERE doc_no LIKE 'OPS-%'",
      )
      .get().n,
    0,
  );
  const { rows: stores } = await naresh("inv/stores?projectId=LVR-A");
  assert.deepEqual(
    stores.map((r) => [r.code, r.kind, r.storekeeper]),
    [
      ["LVR-MS", "MAIN", "Naresh P"],
      ["LVR-YD", "YARD", "Naresh P"],
    ],
  );
  const far = await (await as("yadagiri.m"))("inv/stores?projectId=NH44-B");
  assert.ok(far.rows.find((r) => r.code === "NH44-FT1").tank);
});
test("each row of the count sheet is OK or says what is wrong", async () => {
  const naresh = await as("naresh.p"),
    plywood = itemOf("LVR-A", "Shuttering plywood 12 mm").code,
    cement = itemOf("LVR-A", "Cement OPC 53 grade").code,
    before = count("inv_opening_stock");
  db.exec("SAVEPOINT resting");
  db.prepare("UPDATE mdm_items SET in_use=0 WHERE id=?").run(spare[2].id);
  const answer = await naresh(
    send,
    "POST",
    rows(
      row(),
      row({ item: "ABC-1" }),
      row({ item: spare[1].code, unit: "xyz" }),
      row({ item: spare[1].code, unit: spare[1].unit, rate: "0" }),
      row({ item: spare[1].code, unit: spare[1].unit, quantity: "1.2345" }),
      row({ item: spare[2].code, unit: spare[2].unit }),
      row({ item: plywood, unit: "no." }),
      row(),
      row({ item: cement, unit: "t", store: "LVR-YD" }),
      row({ store: "XX" }),
      row({ item: spare[1].code, unit: spare[1].unit, reduction: "99999999" }),
      row({
        item: spare[1].code,
        unit: spare[1].unit,
        lastMovedOn: "2026-12-02",
      }),
      row({ store: "LVR-YD", lastMovedOn: "2026-08-20" }),
    ),
  );
  db.exec("ROLLBACK TO resting");
  db.exec("RELEASE resting");
  const taken = "The stock of this item is in the ERP already";
  assert.deepEqual(
    answer.rows.map((r) => r.word),
    [
      "OK",
      "Unknown item",
      "The item's unit is " + spare[1].unit,
      "The rate is 0",
      "Check the quantity",
      "The item is not active",
      taken,
      taken,
      "Enter the manufacture date",
      "Unknown store",
      "Check the value reduction so far",
      "Check the last movement date",
      "OK",
    ],
  );
  assert.equal(answer.ready, 2);
  // Both stores of one item are one total.
  assert.deepEqual(
    answer.totals.map((r) => [r.item, r.quantityMilli, r.valuePaise]),
    [[spare[0].code, 21000, 2521050]],
  );
  assert.equal(count("inv_opening_stock"), before);
  await naresh(
    send,
    "POST",
    { ...rows(row({ item: "ABC-1" })), dryRun: false },
    422,
  );
  await naresh(send, "POST", { ...rows(row()), asOf: "2099-01-01" }, 422);
  await naresh(
    send,
    "POST",
    rows(...Array.from({ length: 501 }, () => row())),
    422,
  );
  assert.equal(count("inv_opening_stock"), before);
});
test("an import is posted only when both people have approved it", async () => {
  const naresh = await as("naresh.p"),
    ramesh = await as("ramesh.p"),
    lakshmi = await as("lakshmi.v"),
    body = { ...rows(row(), row({ item: "ABC-1" })), dryRun: false },
    key = crypto.randomUUID();
  const { document } = await naresh(send, "POST", body, 201, key);
  assert.equal(document.reference, "OPS-0003");
  // The same request again makes no second document.
  assert.deepEqual(
    (await naresh(send, "POST", body, 201, key)).document,
    document,
  );
  const read = async () =>
    (await naresh(url + "?projectId=LVR-A")).rows.find(
      (r) => r.id === document.id,
    );
  const waiting = await read();
  assert.equal(waiting.lines.length, 1);
  assert.deepEqual(waiting.waitingWith, ["Ramesh P"]);
  const protocol = "workflow/protocol?docType=INV_OPENING&docId=" + document.id;
  const act = async (who, status = 200) => {
    const { taskId } = await lakshmi(protocol);
    return who(
      "workflow/tasks/" + taskId + "/act",
      "POST",
      { action: "approve", comment: "Checked" },
      status,
    );
  };
  await act(naresh, 403);
  await act(lakshmi, 403);
  await act(ramesh);
  assert.equal(stockOf(g.s, placeOf("LVR-MS"), spare[0].id), undefined);
  await act(ramesh, 403);
  await act(lakshmi);
  const stock = stockOf(g.s, placeOf("LVR-MS"), spare[0].id);
  assert.deepEqual([stock.quantity_milli, stock.value_paise], [10500, 1260525]);
  assert.equal((await read()).label, "Posted to stock");
  await naresh(send, "POST", { ...body, rows: [row()] }, 422);
});
test("a person sees and enters only the stores of their work", async () => {
  await (
    await as("yadagiri.m")
  )(url + "?projectId=LVR-A", "GET", undefined, 403);
  await (
    await as("yadagiri.m")
  )(send, "POST", rows(row()), 403);
  await (
    await as("ramesh.p")
  )(send, "POST", rows(row()), 403);
  await (
    await as("kavitha.n")
  )("inv/stores?projectId=LVR-A", "GET", undefined, 403);
  db.exec("UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.inv.p1601'");
  try {
    await (
      await as("naresh.p")
    )(url + "?projectId=LVR-A", "GET", undefined, 404);
  } finally {
    db.exec(
      "UPDATE core_feature_flags SET enabled=1 WHERE flag='ff.inv.p1601'",
    );
  }
});
test("stock is valued at the weighted average and never goes below nothing", () => {
  const storeId = placeOf("LVR-MS"),
    item = itemOf("LVR-A", "TMT Fe550D · Reinforcement"),
    move = (docNo, lines) =>
      post(g, {
        docType: "TRY",
        docId: docNo,
        docNo,
        movedOn: "2026-12-05",
        lines: lines.map((l, i) => ({
          lineId: docNo + i,
          storeId,
          itemId: item.id,
          ...l,
        })),
      }),
    now = () => stockOf(g.s, storeId, item.id);
  assert.throws(
    () => move("OUTSIDE", [{ outMilli: 1 }]),
    /Check the stock document/,
  );
  const undo = Error("undo");
  assert.throws(
    () =>
      transaction(db, () => {
        // 38.420 MT at ₹66,950 and 10.000 MT at ₹68,000.
        move("BACK", [{ inMilli: 26800, valuePaise: 179426000 }]);
        move("IN", [{ inMilli: 10000, valuePaise: valueOf(10000, 6800000) }]);
        assert.deepEqual(
          [now().quantity_milli, now().value_paise],
          [48420, 3252219_00],
        );
        assert.equal(averageRate(3252219_00, 48420), 6716685);
        const [out] = move("OUT", [{ outMilli: 36800 }]);
        assert.equal(out.valuePaise, 247174017);
        assert.throws(
          () => move("MORE", [{ outMilli: 12000 }]),
          (e) =>
            e.status === 422 &&
            e.message === "Only 11.620 MT in stock at Lakeview main store",
        );
        assert.throws(
          () => move("OUT", [{ outMilli: 1 }]),
          (e) => e.status === 409,
        );
        // The last of it takes the last paisa.
        move("LAST", [{ outMilli: 11620 }]);
        assert.deepEqual([now().quantity_milli, now().value_paise], [0, 0]);
        throw undo;
      }),
    undo,
  );
  assert.equal(now().quantity_milli, 11620);
});
test("two lines of one document are posted together or not at all", () => {
  const storeId = placeOf("LVR-MS"),
    moves = count("inv_stock_moves");
  assert.throws(
    () =>
      transaction(db, () =>
        post(g, {
          docType: "TRY",
          docId: "two",
          docNo: "TWO",
          movedOn: "2026-12-05",
          lines: [5000, 100000].map((outMilli, i) => ({
            lineId: "two" + i,
            storeId,
            itemId: itemOf("LVR-A", "TMT Fe550D · Reinforcement").id,
            outMilli,
          })),
        }),
      ),
    /Only 6.620 MT in stock/,
  );
  assert.equal(count("inv_stock_moves"), moves);
});
test("of two issues of the last stock one passes and one is refused", async () => {
  const issue = async (n) =>
    transaction(db, () =>
      post(g, {
        docType: "TRY",
        docId: "last" + n,
        docNo: "LAST-" + n,
        movedOn: "2026-12-05",
        lines: [
          {
            lineId: "last" + n,
            storeId: placeOf("LVR-YD"),
            itemId: itemOf("LVR-A", "M-sand").id,
            outMilli: 24000,
          },
        ],
      }),
    );
  const [first, second] = await Promise.allSettled([issue(1), issue(2)]);
  assert.equal(first.status, "fulfilled");
  assert.equal(
    second.reason.message,
    "Only 10.000 m³ in stock at Lakeview aggregate yard",
  );
});
test("the numbers of Stores start where the demo documents start", () => {
  db.exec("BEGIN");
  try {
    for (const [prefix, who, number] of [
      ["GRN", "naresh.p", "GRN-0004"],
      ["SRQ", "kiran.j", "SRQ-0017"],
      ["ISS", "naresh.p", "ISS-0067"],
      ["MRT", "kiran.j", "MRT-0001"],
      ["STO", "naresh.p", "STO-0002"],
      ["GP", "naresh.p", "GP-0002"],
      ["CNT", "naresh.p", "CNT-0002"],
      ["ADJ", "naresh.p", "ADJ-0002"],
      ["MRC", "kiran.j", "MRC-0001"],
    ])
      assert.equal(
        nextNumber(scope(who, "LVR-A"), prefix, "try-" + prefix),
        number,
      );
  } finally {
    db.exec("ROLLBACK");
  }
});
test("the chains of Stores skip and add steps by what the document is", () => {
  const run = (chain, context) =>
    chains[chain].filter((s) => applies(s, context)).map((s) => s.code);
  for (const [chain, context, steps] of [
    ["INV_OPENING", {}, ["PM", "FIN"]],
    ["INV_GRN", { measured: true, hold: true }, ["SE", "QCE"]],
    ["INV_GRN", {}, []],
    ["INV_GRN_EXCEPTION", { financePaise: 999999 }, ["PM", "PROCMGR"]],
    [
      "INV_GRN_EXCEPTION",
      { financePaise: 1000000, noOrder: true },
      ["PM", "PROCMGR", "FIN", "PD"],
    ],
    ["INV_ISSUE", { freeIssue: true }, ["PM"]],
    ["INV_RETURN", { damagedPaise: 2499999 }, ["SK"]],
    ["INV_RETURN", { damagedPaise: 2500000 }, ["SK", "PM"]],
    ["INV_TRANSFER", {}, ["PMFROM"]],
    [
      "INV_TRANSFER",
      { betweenProjects: true, betweenPaise: 50000000 },
      ["PMFROM", "PMTO", "FIN", "PD"],
    ],
    ["INV_ADJUST", { amount: 9999999 }, ["PM", "FIN"]],
    ["INV_ADJUST", { amount: 100000000 }, ["PM", "FIN", "PD", "DIR"]],
    ["INV_VALUE_REDUCTION", { amount: 10000000 }, ["PM", "FIN", "CFO"]],
    ["INV_RECON", { makerRole: "SK" }, ["SE", "PM"]],
    ["INV_RECON", { makerRole: "SE", recovery: true }, ["SK", "PM", "FIN"]],
  ])
    assert.deepEqual(
      run(chain, context),
      steps,
      chain + JSON.stringify(context),
    );
});
