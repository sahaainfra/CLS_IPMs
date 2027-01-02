import assert from "node:assert/strict";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { all, awaited, bridge, inside, itemRow, key, lake, decide, moment, photo, refuses, row, storeId } from "./helpers/receipts.js";
import { openBooks, run } from "./helpers/books.js";
import { seedFinStock } from "../seeds/demo/finStock.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { getConsumption } from "../src/server/modules/bill/consumption.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { closingStock, stockScope, valuation } from "../src/server/modules/fin/stock/ledger.js";
import { atSite } from "../src/server/modules/fin/stock/site.js";
import { slowStock } from "../src/server/modules/fin/stock/slow.js";
import { reconciliation } from "../src/server/modules/fin/stock/use.js";
import { writeOffStock } from "../src/server/modules/inv/adjustments.js";
import { post } from "../src/server/modules/inv/posting.js";
import { reducedOf } from "../src/server/modules/inv/reductionBook.js";
import { returnGrn } from "../src/server/modules/inv/noPo.js";
import { makeReduction } from "../src/server/modules/inv/reductions.js";
import { queuePosting, emit } from "../src/server/platform/events/index.js";
import { store } from "../src/server/modules/updates/store.js";
// Stock in the books: the stock ledger of Stores and the stock accounts of the journal are
// read side by side and have to be the same to the paisa. What is not is named.
const deps = withFinance(withBill(moment("2026-12-18T06:10Z"))),
  who = "naveen.k",
  pipe = "GI pipe 50 mm",
  config = { mode: "test", demo: true },
  sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
const stockOn = (q = {}, name = who) => valuation(deps, actor(name), q),
  of = (projectId, q = {}) => stockOn({ projectId, ...q }).projects[0],
  booked = (codes, project, sign = 1) =>
    sign *
    row(
      "SELECT coalesce(sum(l.debit_paise-l.credit_paise),0) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE a.code IN (SELECT value FROM json_each(?)) AND l.project_id=?",
      JSON.stringify(codes),
      project,
    ).n || 0;
// The goods move as a slip of Stores would move them, with or without their paper for Accounts.
function issue(project, code, name, outMilli, { day = "2026-12-18", queue = true, doc = key() } = {}) {
  const who_ = actor("mahesh.r"),
    s = store(deps, who_),
    item = itemRow(name, project),
    [done] = post({ deps, actor: who_, s, projectId: project }, { docType: "INV_ISSUE", docId: doc, docNo: "ISS-TEST", movedOn: day, lines: [{ lineId: key(), storeId: storeId(code), itemId: item.id, outMilli }] });
  if (queue)
    queuePosting(deps, who_, {
      eventId: emit(deps, who_, "inv.issue.posted", {
        projectId: project,
        docNo: "ISS-TEST",
        docId: doc,
        moves: [],
        lines: [{ itemId: item.id, amountPaise: done.valuePaise, wbsCode: project === lake ? "LVR-A.04.002" : "NH44-B.02", costCode: "MAT-STL" }],
      }),
      module: "inv",
      eventName: "inv.issue.posted",
      docType: "INV_ISSUE",
      docId: doc,
      docNo: "ISS-TEST",
      projectId: project,
      amountPaise: done.valuePaise,
      postingDate: day,
    });
  return done.valuePaise;
}
const agrees = (side) => {
  assert.equal(sum(side.reasons, "differencePaise"), side.differencePaise);
  for (const r of side.reasons) assert.equal(sum(r.papers, "differencePaise"), r.differencePaise);
};
let before;
test.before(() => {
  before = of(lake);
  openBooks();
  run();
});
// ---------- valuation ----------
test("before the first entry nothing is called equal", () => {
  assert.equal(before.stock.state, "EMPTY");
  assert.equal(before.stock.booksPaise, 0);
});
test("the value of the day is the stock of Stores to the paisa, by store and by category", () => {
  for (const project of [lake, bridge]) {
    const p = of(project),
      now = row("SELECT sum(value_paise) v,sum(damaged_paise) d FROM inv_stock WHERE project_id=? AND deleted_at IS NULL", project);
    assert.equal(p.costPaise, now.v);
    assert.equal(p.damagedPaise, now.d);
    for (const list of [p.stores, p.categories]) for (const k of ["costPaise", "provisionPaise"]) assert.equal(sum(list, k), p[k]);
    assert.equal(sum(p.stores, "netPaise") + p.roadPaise, p.netPaise);
    const rows = p.stores.flatMap((x) => stockOn({ storeId: x.id }).rows);
    assert.equal(sum(rows, "netPaise") + p.roadPaise, p.netPaise);
    agrees(p.stock);
  }
  const all_ = stockOn();
  assert.equal(all_.totals.netPaise, sum(all_.projects, "netPaise"));
});
test("opening stock without its entry is the named difference; with it the ledger equals the books", () => {
  const p = of(lake),
    opening = row("SELECT sum(value_paise) n FROM inv_stock_moves WHERE doc_type='INV_OPENING' AND project_id=?", lake).n;
  assert.deepEqual(
    p.stock.reasons.map((r) => [r.kind, r.differencePaise]),
    [["OPENING", opening]],
  );
  assert.ok(seedFinStock(db, config) > 0);
  assert.equal(seedFinStock(db, config), 0);
  for (const project of [lake, bridge]) {
    const q = of(project);
    assert.deepEqual([q.stock.state, q.stock.differencePaise, q.stock.reasons], ["EQUAL", 0, []]);
    assert.equal(q.stock.booksPaise, booked(["130001", "130002", "130004"], project));
    assert.equal(q.stock.storesPaise, q.costPaise + q.damagedPaise + q.roadPaise);
    assert.deepEqual([q.provision.state, q.provision.booksPaise], ["EQUAL", booked(["130005"], project, -1)]);
  }
  // The pipe of the bridge came into the ERP with a part of its value taken off.
  assert.equal(of(bridge).provisionPaise, 984000);
});
test("a transfer that left stands on the road of the project that gets it", () => {
  const [t, ...more] = of(lake).road;
  assert.equal(more.length, 0);
  assert.deepEqual([t.no, t.day, t.paise], ["STO-0001", "2026-12-17", 24200000]);
  assert.equal(of(lake, { day: "2026-12-16" }).road.length, 0);
});
test("an issue waits for its entry, then both are equal again", () =>
  inside(() => {
    const paise = issue(bridge, "NH44-MS", "TMT Fe550D · Reinforcement", 1000),
      [r, ...more] = of(bridge).stock.reasons;
    assert.equal(more.length, 0);
    assert.deepEqual([r.kind, r.count, r.differencePaise, r.papers[0].no], ["WAITING", 1, -paise, "ISS-TEST"]);
    run();
    assert.equal(of(bridge).stock.state, "EQUAL");
  }));
test("a move without any paper for Accounts, a failed one and an entry of another day are told apart", () =>
  inside(() => {
    const steel = "TMT Fe550D · Reinforcement",
      kinds = (q) => of(bridge, q).stock.reasons.map((r) => r.kind);
    issue(bridge, "NH44-MS", steel, 1000, { queue: false });
    assert.deepEqual(kinds(), ["NO_ENTRY"]);
    issue(bridge, "NH44-MS", steel, 1000, { doc: "late" });
    db.prepare("UPDATE core_posting_queue SET state='FAILED',failure_reason='X' WHERE doc_id='late'").run();
    assert.deepEqual(kinds(), ["FAILED", "NO_ENTRY"]);
    agrees(of(bridge).stock);
    // Two mistakes that hide each other are still two mistakes.
    db.prepare("UPDATE core_posting_queue SET state='WAITING',posting_date='2026-12-17',failure_reason=NULL WHERE doc_id='late'").run();
    run();
    assert.deepEqual(kinds({ day: "2026-12-17" }), ["DAY"]);
    assert.deepEqual(kinds(), ["NO_ENTRY"]);
  }));
test("goods that go back to their vendor are one paper with their receipt", () =>
  inside(() => {
    const grn = awaited(deps, {}, { ratePaise: 112000 }),
      kinds = () => of(lake).stock.reasons.map((r) => [r.kind, r.count]);
    assert.deepEqual(kinds(), [["WAITING", 1]]);
    run();
    assert.equal(of(lake).stock.state, "EQUAL");
    const was = of(lake).costPaise;
    photo(deps, "naresh.p", grn.id, "GATE");
    returnGrn(deps, actor("naresh.p"), grn.id, { lineId: grn.lines[0].id, quantityMilli: 40000, reason: "Too much dust in the sand", vehicleNo: "TS 07 1234", receiver: "Driver" }, key());
    assert.ok(of(lake).costPaise < was);
    run();
    assert.deepEqual(kinds(), []);
  }));
test("the value of an earlier day is the sum of its moves, and tomorrow is refused", () => {
  const p = of(lake, { day: "2026-12-04" }),
    last = all(
      "SELECT balance_paise v FROM inv_stock_moves m WHERE project_id=? AND moved_on<='2026-12-04' AND coalesce(bin,'')<>'DAMAGED' AND seq=(SELECT max(seq) FROM inv_stock_moves x WHERE x.store_id=m.store_id AND x.item_id=m.item_id AND x.moved_on<='2026-12-04')",
      lake,
    );
  assert.equal(p.costPaise, sum(last, "v"));
  assert.equal(p.stock.state, "EQUAL");
  refuses(() => stockOn({ day: "2026-12-19" }), 422, /Check the date/);
  refuses(() => stockOn({ day: "18 Dec" }), 422, /Check the date/);
});
// ---------- slow stock ----------
test("the provision of the books is the value reductions of Stores, item by item", () =>
  inside(() => {
    for (const [project, pm] of [
      [lake, "ramesh.p"],
      [bridge, "venkat.s"],
    ]) {
      const id = makeReduction(deps, "CLS", project);
      decide(deps, pm, "INV_VALUE_REDUCTION", id);
      decide(deps, "lakshmi.v", "INV_VALUE_REDUCTION", id);
    }
    assert.deepEqual(of(lake).provision.reasons.map((r) => r.kind), ["WAITING"]);
    run();
    const d = slowStock(deps, actor(who)),
      s = store(deps, actor(who));
    for (const p of d.projects) {
      const posted = row("SELECT coalesce(sum(l.posted_paise),0) n FROM inv_value_reduction_lines l JOIN inv_value_reductions r ON r.id=l.reduction_id WHERE r.project_id=? AND r.state='APPROVED'", p.id).n,
        opening = row("SELECT coalesce(sum(reduction_paise),0) n FROM inv_opening_lines WHERE project_id=?", p.id).n;
      assert.ok(posted > 0);
      assert.equal(p.provision.state, "EQUAL");
      assert.equal(p.provision.booksPaise, posted + opening);
      assert.equal(p.reducedPaise, posted + opening);
      assert.equal(sum(p.reductions, "amountPaise"), posted);
      assert.ok(p.reductions[0].journal);
      assert.equal(sum(p.buckets, "costPaise"), p.costPaise);
      assert.equal(sum(p.buckets, "currentPaise"), p.costPaise - p.reducedPaise);
      for (const r of all("SELECT store_id x,item_id i FROM inv_stock WHERE project_id=? AND quantity_milli>0", p.id)) {
        const shown = stockOn({ storeId: r.x }).rows.find((z) => z.itemId === r.i);
        assert.equal(shown.provisionPaise, reducedOf(s, r.x, r.i));
      }
    }
    const scrap = d.projects.find((p) => p.id === lake).scrap;
    assert.deepEqual(scrap.map((x) => [x.code, x.quantityMilli, x.valuePaise]), [["ITM-00128", 640, 0]]);
  }));
test("a write-off of reduced stock takes its whole value and its provision out of the books", () =>
  inside(() => {
    const loss = () => booked(["560007"], bridge),
      was = loss(),
      a = writeOffStock(deps, actor("yadagiri.m"), { storeId: storeId("NH44-MS"), itemId: itemRow(pipe, bridge).id, source: "UNUSED", quantityMilli: 120000, note: "Too old to use" }, key());
    decide(deps, "venkat.s", "INV_ADJUST", a.id);
    decide(deps, "lakshmi.v", "INV_ADJUST", a.id);
    run();
    const p = of(bridge);
    assert.deepEqual([p.stock.state, p.provision.state, p.provisionPaise], ["EQUAL", "EQUAL", 0]);
    // ₹49,200.00 less the ₹9,840.00 that was taken off before, in the books and in the budget.
    assert.equal(loss() - was, 3936000);
    assert.deepEqual(all("SELECT kind k,amount_paise a FROM bud_cost_entries WHERE doc_no=?", a.reference), [{ k: "ACTUAL", a: 3936000 }]);
  }));
// ---------- use ----------
test("the steel of Lakeview is 2.60 % above the theory, as the check of the client says", () => {
  const p = reconciliation(deps, actor(who), { projectId: lake }).projects[0],
    [steel, cement] = p.client.rows,
    theirs = getConsumption(deps, { actor: actor("pavan.r"), query: { projectId: lake } }).projects[0].checks.find((c) => c.material === "Steel");
  assert.deepEqual([p.client.reference, p.client.bill, p.client.on], ["MCC-03", "LVR-A/RA-18", "2026-12-08"]);
  assert.deepEqual(
    [steel.shouldMilli, steel.usedMilli, steel.bp, steel.plusBp, steel.word, steel.beyondMilli, steel.ratePaise, steel.beyondPaise],
    [6240000, 6402240, 260, 200, "BEYOND", 37440, 5840000, 218649600],
  );
  assert.deepEqual([theirs.bp, theirs.beyondMilli, theirs.beyondPaise], [steel.bp, steel.beyondMilli, steel.beyondPaise]);
  assert.deepEqual([cement.bp, cement.word, cement.beyondMilli], [-120, "WITHIN", 0]);
  assert.equal(reconciliation(deps, actor(who), { projectId: lake, day: "2026-12-07" }).projects[0].client.reference, null);
});
test("by the records of Stores a material without a norm is named and not judged", () => {
  const d = reconciliation(deps, actor(who)),
    p = d.projects.find((x) => x.id === lake),
    by = (code) => p.stores.find((r) => r.code === code),
    cement = by("CEM-00019");
  assert.equal(d.from, "2026-04-01");
  // The cement of the plant against its mix designs, with the allowed wastage on top.
  assert.equal(cement.usedMilli, row("SELECT sum(out_milli-in_milli) n FROM inv_stock_moves WHERE item_id='CLS:CEM-00019' AND doc_type IN ('INV_ISSUE','INV_RETURN')").n);
  assert.equal(cement.beyondMilli, cement.usedMilli - cement.shouldMilli - Math.round((cement.shouldMilli * cement.plusBp) / 10000));
  assert.equal(cement.word, "BEYOND");
  const sand = by("ITM-00123");
  assert.deepEqual([sand.word, sand.bp, sand.beyondPaise, sand.why], ["NOT_KNOWN", null, null, "NONE"]);
  assert.equal(by("ITM-00127"), undefined);
  refuses(() => reconciliation(deps, actor(who), { from: "2026-12-19" }), 422, /first and the last day/);
});
// ---------- material at site ----------
test("an issue is use unless the project keeps stock at its works", () =>
  inside(() => {
    const at = () => atSite(deps, actor(who), { projectId: lake }).projects[0],
      p = at(),
      moved = row(
        "SELECT sum(CASE WHEN m.out_milli>0 THEN m.value_paise ELSE -m.value_paise END) n FROM inv_stock_moves m JOIN inv_issues l ON l.id=m.line_id JOIN inv_issue_slips d ON d.id=l.slip_id WHERE m.doc_type='INV_ISSUE' AND m.project_id=? AND d.plant_id IS NULL AND d.machine_id IS NULL",
        lake,
      ).n;
    assert.deepEqual([p.keeps, p.sitePaise, p.issuedPaise], [false, null, moved]);
    db.prepare("INSERT INTO core_parameters(id,company_id,project_id,code,setting_value,state,created_at,created_by,updated_at,updated_by) VALUES('site-stock','CLS',?,'inv.opt.site_stock','on','Live','x','x','x','x')").run(lake);
    const kept = at(),
      [r] = kept.works[0].rows;
    assert.equal(kept.keeps, true);
    // Nobody recorded the progress of the slab, so the page does not guess what is left.
    assert.deepEqual([r.builtMilli, r.siteMilli, r.sitePaise, r.why], [null, null, null, "PROGRESS"]);
  }));
test("the secured advance stands beside the materials that carry it", () => {
  const { secured } = atSite(deps, actor(who), { projectId: lake }).projects[0],
    steel = row("SELECT sum(value_paise) v FROM inv_stock WHERE item_id='CLS:ITM-00125'").v;
  assert.equal(secured.outstandingPaise, 422670000);
  assert.deepEqual([secured.bill.reference, secured.bill.materials[0].quantityMilli], ["LVR-A/RA-18", 96500]);
  assert.ok(Math.abs(secured.valuePaise - steel) <= 100);
  assert.equal(secured.coverPaise, Math.round(secured.valuePaise * 0.75));
  assert.equal(atSite(deps, actor(who), { projectId: lake, day: "2026-12-16" }).projects[0].secured, null);
  // A contract without the advance says nothing.
  assert.equal(atSite(deps, actor(who), { projectId: bridge }).projects[0].secured, null);
});
test("one closing stock serves the statements and the drawing power", () => {
  const g = stockScope(deps, actor(who), {}),
    list = closingStock(g);
  assert.deepEqual(list.map((p) => p.id), [lake, bridge]);
  assert.equal(sum(list, "netPaise"), stockOn().totals.netPaise);
});
// ---------- rights ----------
const paths = ["valuation", "at-site", "reconciliation", "slow"].map((p) => "fin/stock/" + p);
test("every route answers from the server, and 403 to a person without the right", async () => {
  const accounts = await login(who),
    keeper = await login("naresh.p"),
    pm = await login("ramesh.p");
  for (const path of paths) {
    assert.equal((await accounts(path)).projects.length, 2);
    await keeper(path, "GET", undefined, 403);
    assert.deepEqual((await pm(path)).projects.map((p) => p.id), [lake]);
    await pm(path + "?projectId=" + bridge, "GET", undefined, 403);
  }
  await pm("fin/stock/valuation?storeId=" + storeId("NH44-MS"), "GET", undefined, 403);
  await accounts("fin/stock/valuation?storeId=none", "GET", undefined, 403);
});
