// ERP-147: the BOQ item-rate type. The items of the client's BOQ with what is done, billed,
// certified and left. The demo stands on 18 Dec 2026, 10:40.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { billNeeds } from "../src/server/modules/bill/home.js";
import { eligibleLines, partsOf } from "../src/server/modules/bill/billLines.js";
import { getItem, listBoq, saveItemPart } from "../src/server/modules/bill/boqPages.js";
import { priced } from "../src/server/modules/bill/calc.js";
import { saveForecast, saveStatement } from "../src/server/modules/bill/deviations.js";
import { previewBill } from "../src/server/modules/bill/billPreview.js";
import { contractRules } from "../src/server/modules/bill/options.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { dailyOf } from "../src/server/modules/bill/types/boq/daily.js";
import { boq } from "../src/server/modules/bill/types/boq/index.js";
import { partOfLine, versionsOf } from "../src/server/modules/bill/types/boq/items.js";
import { withProjects } from "../src/server/modules/proj/provision.js";
import { store } from "../src/server/modules/updates/store.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  december = { periodFrom: "2026-12-01", periodTo: "2026-12-31" },
  deps = withBill(withProjects({ ...base, clock })),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  ask = (who, body = {}, id = undefined) => ({ actor: actor(who), body, params: id ? { id } : {}, query: body }),
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  scope = (project = lake) => billScope(deps, actor("harish.n"), project, "bill.home.view", "ff.bill.p2227"),
  list = (who = "harish.n", body = { projectId: lake }) => listBoq(deps, ask(who, body)).contracts[0],
  item = (code) => list().items.find((i) => i.code === code),
  part = (name) => partsOf(scope()).find((p) => p.name === name),
  preview = () => previewBill(deps, ask("pavan.r", { projectId: lake, ...december })),
  // An approved entry of the book. Its own way is tested with the book (ERP-133).
  entry = (line, fields) =>
    s.save("bill_mb_entries", {
      project_id: lake,
      contract_id: list().contractId,
      reference: "T-" + key().slice(0, 8),
      boq_line_id: line.boqLineId ?? line.id,
      item_code: line.code,
      description: line.name,
      unit: line.unit,
      rate_paise: line.ratePaise,
      part_id: line.partId,
      measured_on: "2026-12-10",
      template: "QTY",
      state: "APPROVED",
      ...fields,
    }),
  drop = (ids) => {
    for (const id of ids) s.save("bill_mb_entries", { deleted_at: "2026-12-18", item_id: null }, s.find("bill_mb_entries", id));
  };
// Undone at the end, whatever the test wrote.
const trial = (fn) => () => {
  db.exec("SAVEPOINT trial");
  try {
    fn();
  } finally {
    db.exec("ROLLBACK TO trial; RELEASE trial");
  }
};
test.before(() => advance(Date.parse("2026-12-18T05:10:00Z") - clock()));
test("Lakeview on 18 December: the quantities of the contract, done, billed and left", () => {
  const c = list(),
    row = (code) => {
      const i = item(code);
      return [i.contractMilli, i.executedMilli, i.billedMilli, i.balanceMilli, i.word];
    };
  assert.deepEqual([c.version.reference, c.version.number, c.unnamed], ["BOQ-0005", 1, 0]);
  assert.deepEqual(row("C-3.03"), [9800000, 5612400, 5413150, 4187600, "WITHIN"]);
  assert.deepEqual(row("C-2.05"), [2140000, 1712600, 1686300, 427400, "WITHIN"]);
  assert.deepEqual(row("C-2.08"), [84000000, 51170000, 48210000, 32830000, "WITHIN"]);
  assert.deepEqual(row("E-1.03"), [29500000, 24800000, 21600000, 4700000, "NEAR"]);
  assert.deepEqual(row("E-2.01"), [18800000, 24400000, 18000000, -5600000, "BEYOND"]);
  assert.equal(item("E-4.05").word, "NOT_STARTED");
  assert.deepEqual([item("E-2.01").deviationBp, item("E-1.03").usedBp], [3000, 8400]);
  assert.deepEqual(
    c.bills.map((b) => [b.reference, b.sent, b.amountPaise, b.parts.map((p) => [p.name, p.amountPaise])]),
    [
      ["LVR-A/RA-18", true, 2923620000, [["Civil and structure", 2664000000], ["Lifts and E&M", 259620000]]],
      ["LVR-A/RA-19", false, 745015000, [["Civil and structure", 599015000], ["Lifts and E&M", 146000000]]],
    ],
  );
  // The bridge is paid by its stages: it has no item here.
  const nh = list("harish.n", { projectId: bridge });
  assert.deepEqual([nh.parts, nh.items], [[], []]);
});
test("the items are those of the version in force, each in its part", () => {
  const g = scope(),
    civil = part("Civil and structure"),
    master = boq.masterOf(g, civil),
    version = one("SELECT * FROM proj_records WHERE project_id=? AND reference='BOQ-0005'", lake),
    lines = db.prepare("SELECT quantity_milli,rate_paise FROM proj_boq_lines WHERE record_id=? AND deleted_at IS NULL").all(version.id),
    own = list().items.filter((i) => i.source === "BOQ");
  assert.deepEqual(own.map((i) => [i.contractMilli, i.ratePaise]).sort(), lines.map((l) => [l.quantity_milli, l.rate_paise]).sort());
  assert.deepEqual([master.name, master.version, master.valuePaise], ["BOQ-0005", 1, civil.amount_paise]);
  assert.equal(master.itemsPaise, master.lines.reduce((n, l) => n + l.valuePaise, 0));
  for (const l of master.lines) assert.equal(l.valuePaise, priced(l.qtyTh, l.rateX4 / 100));
  // The parts together have every item once.
  const counts = partsOf(g).map((p) => boq.masterOf(g, p).count);
  assert.equal(counts.reduce((a, b) => a + b, 0), list().items.length);
  // A new measurement of an item goes to its part: one by the schedule, one as it was said.
  for (const code of ["LVR-A.03.004", "LVR-A.04.002"]) assert.equal(partOfLine(g, item(code).id), civil.id);
});
test("a bill takes what is approved and not billed at its rate, and goes on from the bills before", trial(() => {
  const steel = item("LVR-A.03.001"),
    made = [entry(steel, { quantity_milli: 1501 }), entry(steel, { quantity_milli: 2000, measured_on: "2026-12-31" }), entry(steel, { quantity_milli: 4000, measured_on: "2027-01-01" }), entry(steel, { quantity_milli: 9000, state: "SUBMITTED" })],
    g = scope(),
    draft = one("SELECT id FROM bill_bills WHERE reference='LVR-A/RA-19' AND deleted_at IS NULL").id,
    lines = eligibleLines(g, contractRules(g), part("Civil and structure"), { to: "2026-12-31", exceptId: draft }),
    line = lines.find((l) => l.code === steel.code),
    slab = lines.find((l) => l.code === "C-3.03");
  // Up to the last day of the period, and only what is approved.
  assert.deepEqual([line.qtyTh, line.thisPaise, line.prevPaise], [3501, priced(3501, steel.ratePaise), 0]);
  // Before the ERP 5,014.650 m³ were billed on paper, and RA-18 had 398.500 m³.
  assert.deepEqual([slab.qtyTh, slab.prevPaise, slab.cumPaise], [199250, priced(5413150, 960000), priced(5612400, 960000)]);
  for (const l of lines) assert.equal(l.prevPaise + l.thisPaise, l.cumPaise, l.code);
  const shown = item(steel.code);
  assert.deepEqual([shown.approvedMilli, shown.waitingMilli, shown.executedMilli], [7501, 9000, 16501]);
  drop(made);
  assert.equal(item(steel.code).executedMilli, 0);
}));
test("a new version of the BOQ goes on with what was done of an item", trial(() => {
  const old = item("LVR-A.03.001"),
    record = one("SELECT * FROM proj_records WHERE project_id=? AND reference='BOQ-0005'", lake),
    strip = ({ id: _i, version: _v, created_at: _a, created_by: _b, updated_at: _c, updated_by: _d, company_id: _e, ...rest }) => rest;
  entry(old, { quantity_milli: 5000000 });
  saveForecast(deps, ask("pavan.r", { projectId: lake, itemKey: old.id, forecastMilli: 4000000, version: one("SELECT version FROM bill_qty_forecasts WHERE boq_line_id=?", old.id)?.version }));
  const paper = saveStatement(deps, ask("pavan.r", { projectId: lake, itemKey: old.id, reason: "The level of the rock" }), key());
  // Step 11 writes every line anew.
  const next = s.save("proj_records", { ...strip(record), reference: "BOQ-0009" });
  db.prepare("UPDATE proj_records SET created_at='2099-01-01' WHERE id=?").run(next);
  for (const l of db.prepare("SELECT * FROM proj_boq_lines WHERE record_id=? AND deleted_at IS NULL").all(record.id))
    s.save("proj_boq_lines", { ...strip(l), record_id: next, ...(l.id === old.id && { quantity_milli: 6000000 }) });
  const now = item(old.code);
  assert.notEqual(now.id, old.id);
  assert.deepEqual([list().version.reference, now.contractMilli, now.executedMilli, now.forecastMilli, now.partId], ["BOQ-0009", 6000000, 5000000, 4000000, old.partId]);
  // The measurement of the old line and one of the new are one item in the bill: 6,000 and
  // 25 % are 7,500 m³, so 500 m³ of the 8,000 lie beyond, also when the older line has them.
  entry({ ...now, boqLineId: now.id }, { quantity_milli: 3000000, measured_on: "2026-12-09" });
  const p = preview(),
    of = (rows) => rows.filter((l) => l.code === old.code).map((l) => [l.rateRule, l.thisMilli]);
  assert.equal(of(p.lines).reduce((n, [, m]) => n + m, 0), 7500000);
  assert.deepEqual(of(p.held), [["BEYOND", 500000]]);
  // The second line goes on where the first one of the same item ends.
  assert.deepEqual(p.lines.filter((l) => l.code === old.code).map((l) => l.previousMilli + l.thisMilli).sort().at(-1), 7500000);
  // The statement of the old line is the one of the item: it changes, and no second one starts.
  const gate = () => preview().checklist.find((l) => l.key === "DEVIATION").word,
    statement = (body, id) => saveStatement(deps, ask("pavan.r", { projectId: lake, itemKey: now.id, reason: "The level of the rock", ...body }, id), key());
  fails(() => statement({}), 409, "A statement of this item is open already");
  statement({ version: paper.version }, paper.id);
  assert.deepEqual([one("SELECT contract_milli n FROM bill_deviation_statements WHERE id=?", paper.id).n, gate()], [6000000, "MISSING"]);
  const waits = () => billNeeds(deps, actor("pavan.r"), lake).some((n) => JSON.stringify(n).includes(old.code) && n.link.includes("/bill/deviations"));
  assert.equal(waits(), true);
  s.save("bill_deviation_statements", { state: "WITH_CLIENT" }, s.find("bill_deviation_statements", paper.id));
  assert.deepEqual([gate(), waits()], ["DONE", false]);
  // The old id opens the same card.
  assert.equal(getItem(deps, ask("harish.n", {}, old.id)).id, now.id);
}));
test("what the client approves beside the BOQ is the next version", trial(() => {
  const g = scope(),
    civil = part("Civil and structure"),
    like = one("SELECT * FROM bill_extra_items WHERE reference='EI-04'"),
    { id: _i, version: _v, created_at: _a, created_by: _b, updated_at: _c, updated_by: _d, company_id: _e, work_order_item_id: _w, ...same } = like,
    steel = item("LVR-A.04.002"),
    before = boq.masterOf(g, civil);
  s.save("bill_extra_items", {
    ...same, reference: "EI-90", kind: "SUBSTITUTED", replaces_line_id: steel.id, state: "APPROVED", part_id: civil.id, decided_on: "2026-12-17",
    approved_milli: 10000, approved_rate_paise: 7000000, approved_paise: 70000000, source: "ERP",
    approval_file_id: one("SELECT document_file_id id FROM bill_client_instructions WHERE reference='CLI-0009'").id,
  });
  const after = boq.masterOf(g, civil),
    extra = item("EI-90");
  assert.deepEqual([after.version, after.name, after.count, after.itemsPaise - before.itemsPaise], [2, "BOQ-0005 · 2", before.count + 1, 70000000]);
  assert.deepEqual(versionsOf(g).map((v) => [v.number, v.reference]), [[1, "BOQ-0005"], [2, "EI-90"]]);
  assert.deepEqual([extra.source, extra.contractMilli, extra.word, item("LVR-A.04.002").replacedBy], ["EXTRA", 10000, "NOT_STARTED", "EI-90"]);
  // What waits for the client is in no version.
  assert.equal(item("EI-04"), undefined);
}));
test("the work of the days: sent or approved, and two periods add up to the paisa", trial(() => {
  const g = scope(),
    steel = item("LVR-A.03.001"),
    value = (from, to) => dailyOf(g, { from, to }).reduce((n, r) => n + (r.valuePaise ?? 0), 0);
  entry(steel, { quantity_milli: 333, measured_on: "2026-12-10" });
  entry(steel, { quantity_milli: 333, measured_on: "2026-12-11", state: "SUBMITTED" });
  entry(steel, { quantity_milli: 777, measured_on: "2026-12-11", state: "DRAFT" });
  const mine = dailyOf(g, { from: "2026-12-10", to: "2026-12-11" }).filter((r) => r.code === steel.code);
  assert.deepEqual(mine.map((r) => [r.day, r.milli, r.approved]), [["2026-12-10", 333, true], ["2026-12-11", 333, false]]);
  assert.equal(value("2026-12-01", "2026-12-10") + value("2026-12-11", "2026-12-18"), value("2026-12-01", "2026-12-18"));
}));
test("the card of an item: its entries, its bills and its statement make its figures", () => {
  const d = getItem(deps, ask("harish.n", {}, item("E-2.01").id));
  assert.deepEqual(d.entries.map((e) => [e.reference.startsWith("CMB-"), e.quantityMilli, e.bill]), [[true, 18000000, "LVR-A/RA-18"]]);
  assert.deepEqual(d.bills.map((b) => [b.reference, b.quantityMilli, b.amountPaise]), [["LVR-A/RA-18", 18000000, 58500000]]);
  assert.deepEqual(d.statements.map((x) => x.reference), ["DS-03"]);
  assert.equal(d.entries.reduce((n, e) => n + e.quantityMilli, 0) + d.earlierMilli, d.approvedMilli);
  assert.equal(d.bills.reduce((n, b) => n + b.amountPaise, 0) + priced(d.beforeErp.billed, d.ratePaise), d.billedPaise);
  // Nobody can say which item a payment before the ERP was for.
  assert.deepEqual([item("C-3.03").paidMilli, d.paidMilli], [null, 0]);
});
test("the part of an item is said once, by who keeps the terms, and not when a bill has it", trial(() => {
  const steel = item("LVR-A.04.002"),
    services = part("Lifts and E&M"),
    made = entry(steel, { quantity_milli: 1000, part_id: null }),
    put = (who, id, body) => saveItemPart(deps, ask(who, body, id));
  fails(() => put("pavan.r", steel.id, { partId: services.id, version: steel.version }), 403);
  fails(() => put("harish.n", steel.id, { partId: services.id, version: 99 }), 409);
  fails(() => put("harish.n", steel.id, { partId: "nobody", version: steel.version }), 422, "Choose a part of this contract that is billed by its items");
  fails(() => put("harish.n", key(), { partId: services.id }), 404);
  const paper = item("C-3.03");
  fails(() => put("harish.n", paper.id, { partId: services.id, version: paper.version }), 422, "This item stands in a bill under another part");
  assert.equal(put("harish.n", steel.id, { partId: services.id, version: steel.version }).partName, "Lifts and E&M");
  // What is measured and not billed goes with it.
  assert.equal(s.find("bill_mb_entries", made).part_id, services.id);
}));
test("over HTTP: the two routes, their rights, a part and another project", async () => {
  const manager = await login("harish.n"),
    site = await login("kiran.j"),
    qs = await login("mounika.s"),
    all = await manager("bill/boq?projectId=" + lake),
    [{ contractId, parts, items }] = all.contracts,
    services = await manager(`bill/boq?contractId=${contractId}&partId=${parts[1].id}`);
  assert.equal(items.length, 15);
  assert.deepEqual(services.contracts[0].items.map((i) => i.code), ["E-1.03", "E-2.01", "E-2.03", "E-4.02", "E-4.05"]);
  assert.equal((await manager("bill/boq/items/" + items[0].id)).code, items[0].code);
  await manager("bill/boq/items/" + key(), "GET", undefined, 404);
  await site("bill/boq", "GET", undefined, 403);
  await site("bill/boq/items/" + items[0].id, "GET", undefined, 403);
  // The surveyor of the bridge does not see Lakeview.
  await qs("bill/boq?contractId=" + contractId, "GET", undefined, 403);
  await qs("bill/boq/items/" + items[0].id, "GET", undefined, 403);
});
test("the migration goes back and comes again", () => {
  const sql = (way) => readFileSync(new URL(`../migrations/20270105114700_bill_boq.${way}.sql`, import.meta.url), "utf8");
  db.exec("PRAGMA foreign_keys=OFF; BEGIN");
  try {
    db.exec(sql("down"));
    assert.equal(db.prepare("PRAGMA table_info(bill_qty_forecasts)").all().some((c) => c.name === "rate_paise"), false);
    db.exec(sql("up"));
    assert.equal(one("SELECT permission FROM ui_navigation_entries WHERE id='/bill/boq'").permission, "bill.home.view");
  } finally {
    db.exec("ROLLBACK; PRAGMA foreign_keys=ON");
  }
});
