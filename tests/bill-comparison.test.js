import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withBill } from "../src/server/modules/bill/index.js";
import {
  getComparison,
  heldLines,
  monthRows,
  planWord,
  projectComparison,
  unbilledWork,
} from "../src/server/modules/bill/billingComparison.js";
import { billingFigures } from "../src/server/modules/bill/figures.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { billingRows } from "../src/server/modules/bud/phasing.js";
import { current } from "../src/server/modules/bud/service.js";
import { store } from "../src/server/modules/updates/store.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  deps = withBill({ ...base, clock }),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  scope = (project, who = "harish.n") =>
    billScope(deps, actor(who), project, "bill.home.view", "ff.bill.p2211"),
  read = (query = {}, who = "harish.n") => getComparison(deps, { actor: actor(who), query }),
  row = (data, project) => data.rows.find((r) => r.projectId === project),
  fails = (fn, status) => assert.throws(fn, { status }),
  add = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
// Undoes what a test changed, so that the next one reads the demo again.
const undone = (fn) => {
  db.exec("SAVEPOINT story");
  try {
    fn();
  } finally {
    db.exec("ROLLBACK TO story;RELEASE story");
  }
};
test.before(() => advance(Date.parse("2026-12-18T05:10:00Z") - clock()));

test("one row for each project, and the total is their sum", () => {
  const all = read(),
    l = row(all, lake),
    n = row(all, bridge);
  assert.deepEqual(
    [l, n].map((r) => [r.salePaise, r.billedPaise, r.certifiedPaise, r.receivedPaise, r.balancePaise].map((p) => p / 100)),
    [
      [1480000000, 887636200, 858400000, 701200000, 592363800],
      [860000000, 325940000, 292400000, 214000000, 534060000],
    ],
  );
  for (const key of ["salePaise", "planPaise", "billedPaise", "certifiedPaise", "receivedPaise", "balancePaise", "againstPlanPaise"])
    assert.equal(all.total[key], l[key] + n[key], key);
  // 1,15,08,00,000 of 2,34,00,00,000.
  assert.equal(all.total.certifiedBp, 4918);
  assert.deepEqual(read({ projectId: bridge }).rows.map((r) => r.projectId), [bridge]);
});
test("billed is what is certified and what waits, and the sources are those of the owners", () => {
  for (const project of [lake, bridge]) {
    const g = scope(project),
      x = projectComparison(g),
      ledger = one("SELECT sum(amount_paise) n FROM bill_client_bills WHERE project_id=? AND kind<>'ESCALATION' AND deleted_at IS NULL", project).n,
      waiting = one("SELECT sum(gross_paise) n FROM bill_bills WHERE project_id=? AND state='SUBMITTED' AND bill_kind_detail<>'ESCALATION' AND deleted_at IS NULL", project).n;
    assert.equal(x.certifiedPaise, ledger);
    assert.equal(x.billedPaise, ledger + waiting);
    // The plan is the billing in of Step 12 up to the end of last month.
    const plan = billingRows(g, current(g)).filter((m) => m.month < "2026-12");
    assert.equal(x.planPaise, add(plan, "billing_paise"));
    assert.equal(x.againstPlanPaise, x.billedPaise - x.planPaise);
    // The parts and what has no part make the whole.
    assert.equal(add(x.parts.rows, "billedPaise") + x.parts.unsplitPaise, x.billedPaise);
    assert.equal(add(x.parts.rows, "salePaise"), x.salePaise);
  }
});
test("ahead, on plan within one per cent, behind", () => {
  assert.equal(planWord(100, null), null);
  assert.deepEqual([9900, 10000, 10100].map((b) => planWord(b, 10000)), ["ON_PLAN", "ON_PLAN", "ON_PLAN"]);
  assert.deepEqual([9899, 10101].map((b) => planWord(b, 10000)), ["BEHIND", "AHEAD"]);
  // The figures of the prompt: 90.10 and 31.82 crore of plan up to November.
  assert.equal(planWord(88763620000, 90100000000), "BEHIND");
  assert.equal(planWord(32594000000, 31820000000), "AHEAD");
  // A project without a plan has no word, and leaves the total without one.
  undone(() => {
    db.prepare("UPDATE bud_billing_plan SET deleted_at='2026-12-18' WHERE project_id=?").run(lake);
    const all = read();
    assert.deepEqual([row(all, lake).planPaise, row(all, lake).word, all.total.planPaise, all.total.word], [null, null, null, null]);
    assert.ok(row(all, bridge).planPaise > 0);
  });
});
test("price variation and extra items stand on their own lines, once", () => {
  undone(() => {
    const before = row(read(), lake),
      g = scope(lake);
    s.save("bill_client_bills", { project_id: lake, reference: "ESC-90", posted_on: "2026-12-18", amount_paise: 5000000, kind: "ESCALATION" });
    s.save("bill_bills", {
      project_id: lake,
      contract_id: before.contractId,
      reference: "LVR-A/ESC-91",
      bill_kind_detail: "ESCALATION",
      period_from: "2026-10-01",
      period_to: "2026-12-31",
      state: "SUBMITTED",
      client_state: "SUBMITTED",
      submitted_on: "2026-12-18",
      gross_paise: 7000000,
    });
    const after = row(read(), lake);
    assert.deepEqual(after.escalation, { certifiedPaise: 5000000, waitingPaise: 7000000 });
    assert.deepEqual([after.billedPaise, after.certifiedPaise], [before.billedPaise, before.certifiedPaise]);
    // An extra item in a sent bill is in its gross; here it is only named.
    const item = one("SELECT i.* FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE b.reference='LVR-A/RA-18' ORDER BY i.position LIMIT 1");
    db.prepare("UPDATE bill_client_bill_items SET item_kind='EXTRA' WHERE id=?").run(item.id);
    const x = projectComparison(g);
    assert.equal(x.extra.billedPaise, item.amount_paise);
    assert.equal(x.billedPaise, before.billedPaise);
  });
  assert.equal(row(read(), lake).extra.waitingPaise, 38400000);
  assert.equal(row(read(), bridge).extra.waitingPaise, 624000000);
});
test("receivable is the certified net less the money, and a short payment shows", () => {
  const f = billingFigures(scope(bridge)),
    net = (ref) => one("SELECT certified_net_paise n FROM bill_bills WHERE reference=?", ref).n;
  assert.deepEqual(
    f.receivable.bills.map((b) => [b.reference, b.amountPaise, b.daysLate, b.short]),
    [
      ["NH44-B/SPS-13", net("NH44-B/SPS-13") - 2114000000, 21, true],
      ["NH44-B/SPS-14", net("NH44-B/SPS-14"), 0, false],
    ],
  );
  assert.equal(f.receivable.bills[0].amountPaise, 124000000);
  assert.equal(row(read(), bridge).receivablePaise, f.receivable.amountPaise);
});
test("only the log of the gates says that a line is held", () => {
  const g = scope(bridge);
  assert.deepEqual(
    heldLines(g).map((h) => [h.code, h.gate, h.sourceNo, h.amountPaise]),
    [
      ["01-P-P8", "NCR", "NCR-0022", 1548000000],
      ["02-P-P6", "NCR", "NCR-0020", 1290000000],
    ],
  );
  assert.equal(add(heldLines(g), "amountPaise"), billingFigures(g).held.amountPaise);
  undone(() => {
    db.prepare("UPDATE bill_gate_log SET state='CLOSED' WHERE source_no='NCR-0022'").run();
    assert.deepEqual(heldLines(g).map((h) => h.sourceNo), ["NCR-0020"]);
  });
});
test("work done and not billed: once, until the client has the bill", () => {
  const l = unbilledWork(scope(lake)),
    n = unbilledWork(scope(bridge));
  // The four entries of RA-19, which is still a draft.
  assert.deepEqual([l.entries, l.amountPaise, l.stagesKnown, l.stages], [4, 745015000, false, 0]);
  // P8 is achieved; the piles of P6 are with the client in SPS-15 already.
  assert.deepEqual([n.stages, n.stagePaise, n.entries], [1, 1548000000, 0]);
  undone(() => {
    db.prepare("UPDATE bill_bills SET state='SUBMITTED',submitted_on='2026-12-18',client_state='SUBMITTED' WHERE reference='LVR-A/RA-19'").run();
    const g = scope(lake);
    assert.equal(unbilledWork(g).amountPaise, 0);
    assert.equal(billingFigures(g).billedPaise, 88763620000 + 745015000);
    // An entry without a rate has no value and is counted apart.
    db.prepare("UPDATE bill_mb_entries SET item_id=NULL,rate_paise=NULL WHERE id=(SELECT id FROM bill_mb_entries WHERE project_id=? LIMIT 1)").run(lake);
    assert.deepEqual([unbilledWork(g).amountPaise, unbilledWork(g).unpriced], [0, 1]);
  });
});
test("another day: what came after it is taken off again", () => {
  const at = (to, from) => row(read({ projectId: bridge, to, ...(from && { from }) }), bridge),
    today = row(read(), bridge);
  // 24 November: SPS-14 was with the client, SPS-15 was not sent, SPS-13 not paid.
  assert.deepEqual(
    [at("2026-11-24").certifiedPaise, at("2026-11-24").billedPaise, at("2026-11-24").receivedPaise],
    [today.certifiedPaise - 2580000000, today.certifiedPaise, today.receivedPaise - 2114000000],
  );
  assert.equal(at("2026-11-25").certifiedPaise, today.certifiedPaise);
  // The day of the submission and the day before it.
  assert.equal(at("2026-12-05").billedPaise - at("2026-12-04").billedPaise, 3354000000);
  // A period is the difference of its two ends, so two halves make the whole.
  const whole = at("2026-12-18", "2026-11-01"),
    parts = [at("2026-11-30", "2026-11-01"), at("2026-12-18", "2026-12-01")];
  for (const key of ["billedPaise", "certifiedPaise", "receivedPaise", "planPaise"])
    assert.equal(add(parts, key), whole[key], key);
  assert.deepEqual([whole.certifiedPaise, whole.billedPaise, whole.receivedPaise], [2580000000, 3354000000 + 2580000000, 2114000000]);
  // Before the first bill on record nobody can say, and nothing is shown as zero.
  const early = read({ to: "2026-08-31" });
  assert.deepEqual([early.rows[0].known, early.rows[0].billedPaise, early.total], [false, null, null]);
  fails(() => read({ to: "2026-12-19" }), 422);
  fails(() => read({ from: "2026-12-10", to: "2026-12-01" }), 422);
  fails(() => read({ to: "18-12-2026" }), 422);
});
test("the months: the plan always, the figures from the first bill on record", () => {
  const months = monthRows(scope(bridge));
  assert.equal(months.length, 12);
  assert.deepEqual([months[0].month, months.at(-1).month], ["2026-01", "2026-12"]);
  assert.ok(months.every((m) => m.planPaise > 0));
  assert.deepEqual(months.map((m) => m.billedPaise === null), [...Array(9).fill(true), false, false, false]);
  assert.equal(months.at(-1).billedPaise, 3354000000);
  assert.equal(months.at(-1).receivedPaise, 2114000000);
  assert.equal(months[10].certifiedPaise, 2580000000);
  assert.equal(months.at(-1).billedTotalPaise, billingFigures(scope(bridge)).billedPaise);
  assert.equal(months.at(-1).planTotalPaise, billingFigures(scope(bridge)).planPaise);
});
test("from the server: 403 without the right or in another project, and no money leaks", async () => {
  const mounika = await login("mounika.s"),
    site = await login("raju.b");
  assert.deepEqual((await mounika("bill/billing-comparison")).rows.map((r) => r.projectId), [bridge]);
  await mounika("bill/billing-comparison?projectId=" + lake, "GET", undefined, 403);
  await site("bill/billing-comparison", "GET", undefined, 403);
  await site("bill/billing-comparison?projectId=" + lake, "GET", undefined, 403);
});
