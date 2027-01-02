import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import {
  all,
  inside,
  key,
  moment,
  refuses,
  row,
  vendorId,
} from "./helpers/receipts.js";
import { entry, openBooks, run, sent } from "./helpers/books.js";
import { seedAccruals } from "../seeds/demo/accruals.js";
import { availability, entries, gate } from "../src/server/modules/bud/ledger.js";
import { current, effective } from "../src/server/modules/bud/service.js";
import {
  changeAccrual,
  confirmAccruals,
  createSpread,
  decideSpread,
  dropAccrual,
  listAccruals,
  runAccruals,
  scheduledAccruals,
  standingOn,
} from "../src/server/modules/fin/accruals.js";
import {
  askRelease,
  listAlerts,
  readAlert,
  seeAlert,
} from "../src/server/modules/fin/budgetAlerts.js";
import {
  bcaPapers,
  budgetActual,
  budgetOn,
  costFacts,
} from "../src/server/modules/fin/budgetActual.js";
import { budgetSheet } from "../src/server/modules/fin/budgetFiles.js";
import { accrualClose } from "../src/server/modules/fin/close.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { balanceOf } from "../src/server/modules/fin/journals.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { emit } from "../src/server/platform/events/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { readOwned } from "../src/server/modules/core/ownedReports.js";
// Budget against committed against actual, and the accruals of a month. Every
// figure is compared with the paper, the budget ledger or the books to the paisa.
const lake = "LVR-A",
  road = "NH44-B",
  tmt = "TMT Fe550D · Reinforcement",
  line = { wbsCode: "LVR-A.04.002", costCode: "MAT-OTH", item: tmt },
  naveen = "naveen.k",
  lakshmi = "lakshmi.v",
  ramesh = "ramesh.p",
  at = (time) => withFinance(moment(time)),
  today = at("2026-12-18T07:00Z"),
  november = at("2026-11-30T12:00Z"),
  december = at("2026-12-01T05:00Z");
const system = (deps) => store(deps, { companyId: "CLS", userId: "system" }),
  scope = (deps, who = "mahesh.r", projectId = lake) => ({
    deps,
    actor: actor(who),
    s: store(deps, actor(who)),
    projectId,
  });
const put = (table, r) =>
  db
    .prepare(
      `INSERT INTO ${table}(${Object.keys(r).join()}) VALUES(${Object.keys(r)
        .map(() => "?")
        .join()})`,
    )
    .run(...Object.values(r));
function copy(table, where, changes) {
  const r = {
    ...row(`SELECT * FROM ${table} WHERE ${where} LIMIT 1`),
    id: randomUUID(),
    ...changes,
  };
  put(table, r);
  return r;
}
const say = (deps, name, payload, who = "sravani.t") =>
  atomic(db, () =>
    emit(deps, actor(who), name, {
      projectId: lake,
      docType: "TEST",
      docId: randomUUID(),
      taxSplit: {},
      ...payload,
    }),
  );
const page = (deps, q = {}, who = lakshmi) =>
    budgetActual(deps, actor(who), { project: lake, ...q }),
  head = (d, name) =>
    d.groups.flatMap((g) => g.rows).find((r) => r.name === name),
  add = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
let n = 0;
/** Goods received on an order, with the cost that the receipt sends to the
 * budget and to the books. */
function goods(deps, { milli, ratePaise, day, place = line, vendor = "GCA" }) {
  n++;
  const value = Math.round((milli * ratePaise) / 1000),
    order = copy("proc_orders", "reference='PO-0398'", {
      reference: "PO-B" + n,
      project_id: lake,
      vendor_id: vendorId(vendor),
      state: "ISSUED",
    }),
    orderLine = copy("proc_order_lines", "gst_code='GST18' AND received_milli>0", {
      order_id: order.id,
      project_id: lake,
      quantity_milli: milli,
      rate_paise: ratePaise,
      freight_paise: 0,
      received_milli: milli,
      billed_milli: 0,
      event_id: null,
      unit: "t",
    }),
    grn = copy("inv_grns", "reference='GRN-0001'", {
      reference: "GRN-B" + n,
      order_id: order.id,
      vendor_id: vendorId(vendor),
      received_on: day,
      posted_on: day,
      amount_paise: value,
      settled_on: null,
    }),
    got = copy("inv_grn_lines", "rejected_milli=0 AND value_paise>0", {
      grn_id: grn.id,
      order_line_id: orderLine.id,
      schedule_id: null,
      unit: "t",
      delivered_milli: milli,
      accepted_milli: milli,
      rate_paise: ratePaise,
      value_paise: value,
      wbs_code: place.wbsCode,
      cost_code: place.costCode,
      event_id: null,
      quality_state: null,
    });
  say(deps, "inv.grn.posted", {
    docType: "INV_GRN",
    docId: grn.id,
    docNo: grn.reference,
    eventId: got.id,
    postingDate: day,
    ...place,
    vendor: "Godavari Cement Agencies",
    quantityMilli: milli,
    amountPaise: value,
  });
  sent("inv.grn.posted", {
    docType: "INV_GRN",
    docId: grn.id,
    docNo: grn.reference,
    postingDate: day,
    party: vendor,
    amountPaise: value,
  });
  return { grn, got, value };
}
/** An approved bill without an order that is in the books. */
function bill({ head: expense, day, paise, costCode = "SOH-UTIL", partner = "SKA", wbs = "LVR-A.01" }) {
  n++;
  const p = row(
      "SELECT code,name FROM mdm_catalog WHERE page='partners' AND code=?",
      partner,
    ),
    id = randomUUID(),
    made = {
      company_id: "CLS",
      project_id: lake,
      created_at: day + "T05:00:00Z",
      created_by: actor(naveen).userId,
      updated_at: day + "T05:00:00Z",
      updated_by: actor(naveen).userId,
    },
    b = {
      ...made,
      id,
      kind: "DIRECT",
      financial_year: "2026-27",
      number: "APB/T/" + n,
      state: "APPROVED",
      place: "PROJECT",
      department: null,
      expense_head: expense,
      partner_code: p.code,
      partner_name: p.name,
      invoice_no: "T" + n,
      invoice_key: "t" + n,
      invoice_date: day,
      received_on: day,
      approved_on: day,
      taxable_paise: paise,
      cgst_paise: 0,
      sgst_paise: 0,
      igst_paise: 0,
      total_paise: paise,
    };
  put("fin_ap_bills", b);
  put("fin_ap_bill_lines", {
    ...made,
    id: randomUUID(),
    bill_id: b.id,
    description: "Monthly bill",
    quantity_milli: 1000,
    unit: "lot",
    rate_paise: paise,
    position: 1,
    wbs_code: wbs,
    cost_code: costCode,
    taxable_paise: paise,
    cgst_paise: 0,
    sgst_paise: 0,
    igst_paise: 0,
    itc_blocked: 0,
    reverse_paise: 0,
  });
  sent("ap.expense.approved", {
    docType: "FIN_AP_DIRECT",
    docId: b.id,
    docNo: b.number,
    amountPaise: paise,
    postingDate: day,
  });
  run();
  return b;
}
const act = (deps, who, docType, docId, action = "approve") => {
  const flow = workflow(deps),
    a = actor(who);
  return flow.transition(
    a,
    flow.protocol(a, { docType, docId }).taskId,
    "act",
    { action, comment: "Checked the paper" },
    key(),
  );
};
const confirm = (deps, month, who = lakshmi) =>
  confirmAccruals(deps, actor(who), {
    projectId: lake,
    month,
    totalPaise: listAccruals(deps, actor(who), { project: lake, month })
      .totalPaise,
  });
test.before(() => {
  openBooks();
  run();
});

test("The page has the budget of Step 12, and each row, group, file and paper makes the same sum", () => {
  const g = scope(today),
    d = page(today),
    budget = current(g),
    lines = effective(g, budget),
    rows = d.groups.flatMap((x) => x.rows);
  assert.equal(d.budget.reference, budget.reference);
  assert.equal(d.total.budgetPaise, budget.amount_paise);
  assert.deepEqual(
    d.groups.map((x) => x.name),
    ["Direct cost", "Site overheads", "Head office share", "Contingency", "Reserve"].filter(
      (x) => d.groups.some((y) => y.name === x),
    ),
  );
  assert.equal(
    head(d, "Materials").budgetPaise,
    lines.filter((l) => l.category === "MATERIAL").reduce((x, l) => x + l.amount_paise, 0),
  );
  // Committed is the open part of the orders, less the work that is done and not billed.
  const ledger = entries(g),
    done = all("SELECT accrued_paise FROM site_daily_measures WHERE project_id='LVR-A' AND accrued_paise>0 AND accrual_bill_id IS NULL");
  assert.equal(
    d.total.committedPaise,
    ledger.filter((r) => r.kind === "COMMITTED").reduce((x, r) => x + r.open, 0) - add(done, "accrued_paise"),
  );
  assert.equal(head(d, "Subcontract").actualPaise, add(done, "accrued_paise"));
  for (const k of ["budgetPaise", "committedPaise", "actualPaise", "balancePaise"]) {
    for (const x of d.groups) assert.equal(add(x.rows, k), x.total[k], x.name + k);
    assert.equal(add(d.groups.map((x) => x.total), k), d.total[k]);
  }
  for (const r of rows)
    assert.equal(r.balancePaise, r.budgetPaise - r.committedPaise - r.actualPaise);
  // A head opens to its cost codes and works, a figure to its papers.
  for (const r of rows) {
    const q = { group: r.group, head: r.key };
    for (const level of ["costcode", "wbs"])
      for (const k of ["budgetPaise", "committedPaise", "actualPaise"])
        assert.equal(page(today, { level, ...q }).total[k], r[k], r.name + level + k);
    for (const [figure, k] of [["budget", "budgetPaise"], ["committed", "committedPaise"], ["actual", "actualPaise"]]) {
      const papers = bcaPapers(today, actor(lakshmi), { project: lake, figure, ...q });
      assert.equal(papers.totalPaise, r[k]);
      assert.equal(add(papers.rows, "amountPaise"), r[k]);
    }
  }
  // The file has the figures of the page, and the download log reads it again.
  const file = budgetSheet(today, actor(lakshmi), "fin-budget-actual", { projectId: lake });
  assert.equal(file.totals.budget, d.total.budgetPaise);
  assert.equal(file.totals.actual, d.total.actualPaise);
  assert.equal(readOwned("fin-budget-actual", today, actor(lakshmi), "fin-budget-actual", { projectId: lake }).digest, file.digest);
});

test("A row has the level of Step 12, and a cost without a budget its own word", () => {
  const d = page(today, { level: "wbs", head: "MATERIAL" }),
    steel = d.groups[0].rows.find((r) => r.wbs === line.wbsCode && r.item === tmt);
  // The demo of the prompt: the order from before the ERP and MR-0203 fill Rev 0.
  assert.equal(steel.budgetPaise, 14327300000);
  assert.equal(steel.committedPaise + steel.actualPaise, 14327300000);
  assert.equal(steel.balancePaise, 0);
  assert.equal(steel.usedBp, 10000);
  assert.equal(steel.word, availability(scope(today), line).level);
  assert.equal(steel.word, "Over");
  assert.equal(head(page(today), "Head office share")?.word ?? "NONE", "NONE");
});

test("A day before shows the budget, the orders and the cost of that day", () =>
  inside(() => {
    const early = page(today, { asOf: "2026-12-04" }),
      late = page(today, { asOf: "2026-12-05" });
    // GRN-0001 was posted on 5 Dec: it takes from the order what it brings as cost.
    const a = head(early, "Materials"),
      b = head(late, "Materials");
    assert.equal(b.actualPaise - a.actualPaise, 40600000);
    assert.equal(a.committedPaise - b.committedPaise, 40600000);
    assert.equal(a.balancePaise, b.balancePaise);
    assert.equal(early.earnedKnown, false);
    assert.equal(a.earnedPaise, null);
    assert.ok(head(page(today), "Materials").earnedPaise > 0);
    // Before its approval there was no budget.
    assert.equal(budgetOn(scope(today), "2025-04-27"), null);
    assert.equal(budgetOn(scope(today), "2025-04-28").revision, 0);
    refuses(() => page(today, { asOf: "2026-12-19" }), 422, /up to today/);
    refuses(() => page(today, { level: "vendor" }), 422, /cost head/);
  }));

test("A cost that only the books have counts once, and a paper of the budget ledger is not read twice", () =>
  inside(() => {
    const before = page(today);
    // A bill for the site goes into the books and, with its work, into the budget ledger.
    const b = bill({ head: "SITE", day: "2026-12-10", paise: 4200000 });
    let after = page(today);
    assert.equal(head(after, "Electricity and water").actualPaise - head(before, "Electricity and water").actualPaise, 4200000);
    say(today, "ap.bill.posted", {
      docNo: b.number,
      eventId: randomUUID(),
      wbsCode: "LVR-A.01",
      costCode: "SOH-UTIL",
      amountPaise: 4200000,
    });
    after = page(today);
    assert.equal(after.total.actualPaise - before.total.actualPaise, 4200000);
    // An issue of stock moves the cost that the receipt brought; it adds none.
    say(today, "inv.issue.posted", { docNo: "ISS-T", moves: [] });
    assert.equal(page(today).total.actualPaise, after.total.actualPaise);
  }));

test("Goods received without a bill accrue at the PO rate, count once and end with the month", () =>
  inside(() => {
    const day = "2026-11-28",
      late = at(day + "T08:00Z"),
      before = page(november, { asOf: "2026-11-30" }),
      // 46.000 t at 66,950.00 is 30,79,700.00, the figure of the prompt.
      { value, grn } = goods(late, { milli: 46000, ratePaise: 6695000, day });
    assert.equal(value, 307970000);
    run();
    const d = runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" }),
      r = d.rows.find((x) => x.sourceNo === grn.reference);
    assert.equal(r.kind, "RECEIVED");
    assert.equal(r.amountPaise, 307970000);
    assert.equal(r.ratePaise, 6695000);
    assert.equal(r.quantityMilli, 46000);
    assert.match(r.number, /^ACR-\d{4}$/);
    // The receipt has brought it into the books; the run writes nothing a second time.
    assert.ok(r.journal, JSON.stringify(all("SELECT reason,facts FROM fin_posting_log WHERE result<>'POSTED'")));
    const held = balanceOf(system(november), "230006", { to: "2026-11-30", projectId: lake });
    confirm(november, "2026-11");
    assert.equal(balanceOf(system(november), "230006", { to: "2026-11-30", projectId: lake }), held);
    assert.equal(all("SELECT 1 FROM fin_journals WHERE source_type='FIN_ACCRUAL' AND source_id=?", r.id).length, 0);
    const after = page(november, { asOf: "2026-11-30" });
    assert.equal(head(after, "Materials").actualPaise - head(before, "Materials").actualPaise, 307970000);
    // In the next month it is a line of that month, until its bill is approved.
    assert.ok(standingOn(scope(december, lakshmi), "2026-12-01").some((x) => x.sourceNo === grn.reference));
    const list = listAccruals(december, actor(lakshmi), { project: lake, month: "2026-11" });
    assert.equal(list.backOn, "2026-12-01");
  }));

test("Work of a subcontractor that is measured and not billed accrues once", () =>
  inside(() => {
    // 68.400 t at 6,200.00 is 4,24,080.00, the figure of the prompt.
    db.exec("UPDATE site_daily_measures SET accrued_paise=0 WHERE project_id='LVR-A'");
    const m = row("SELECT r.* FROM site_daily_measures r JOIN ctr_work_order_items i ON i.id=r.work_order_item_id WHERE r.project_id='LVR-A' AND r.state='APPROVED' AND i.rate_paise=620000 LIMIT 1"),
      before = page(today);
    db.prepare("UPDATE site_daily_measures SET quantity_milli=68400,accrued_paise=42408000 WHERE id=?").run(m.id);
    const after = page(today),
      a = head(after, "Subcontract"),
      b = head(before, "Subcontract");
    assert.equal(a.actualPaise - b.actualPaise, 42408000);
    // It is no commitment any more, so the balance stays.
    assert.equal(a.committedPaise - b.committedPaise, -42408000);
    assert.equal(a.balancePaise, b.balancePaise);
    assert.equal(a.accruedPaise, 42408000);
    const end = at("2026-12-31T10:00Z"),
      d = runAccruals(end, actor(naveen), { projectId: lake, month: "2026-12" }),
      again = runAccruals(end, actor(naveen), { projectId: lake, month: "2026-12" }),
      mine = (x) => x.rows.filter((r) => r.kind === "WORK_DONE");
    assert.equal(mine(d).length, 1);
    assert.equal(mine(d)[0].amountPaise, 42408000);
    assert.equal(mine(d)[0].quantityMilli, 68400);
    assert.deepEqual(mine(again).map((r) => r.number), mine(d).map((r) => r.number));
    // The bill of the work takes it out of the accruals.
    db.prepare("UPDATE site_daily_measures SET accrual_bill_id=(SELECT id FROM ctr_bills LIMIT 1) WHERE id=?").run(m.id);
    db.exec("UPDATE ctr_bills SET approved_on='2026-12-18'");
    if (row("SELECT 1 FROM ctr_bills LIMIT 1")) {
      const [r] = mine(runAccruals(end, actor(naveen), { projectId: lake, month: "2026-12" }));
      assert.equal(r.state, "DROPPED");
      assert.equal(head(page(today), "Subcontract").accruedPaise, 0);
      // On the day before the bill it still stood.
      assert.equal(head(page(today, { asOf: "2026-12-17" }), "Subcontract").accruedPaise, 42408000 * Number(m.day <= "2026-12-17"));
    }
  }));

test("A monthly cost whose bill has not come is accrued at the bill before, and taken back on day 1", () =>
  inside(() => {
    bill({ head: "RENT", day: "2026-10-10", paise: 6000000, costCode: "SOH-EST" });
    const d = runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" }),
      r = d.rows.find((x) => x.title === "Rent");
    assert.equal(r.amountPaise, 6000000);
    assert.equal(r.basis, "LAST_BILL");
    assert.equal(r.billOpen, true);
    assert.deepEqual(r.missing, []);
    const before = page(november),
      done = confirm(november, "2026-11").rows.find((x) => x.id === r.id);
    assert.equal(done.confirmedBy, "Lakshmi V");
    const journal = row("SELECT j.* FROM fin_journals j JOIN fin_accruals x ON x.journal_id=j.id WHERE x.id=?", r.id);
    assert.equal(journal.posting_date, "2026-11-30");
    assert.deepEqual(entry(journal.id), [["560004", "Dr", 6000000], ["240013", "Cr", 6000000]]);
    assert.equal(head(page(november), "Site set-up and camp").actualPaise - head(before, "Site set-up and camp").actualPaise, 6000000);
    // Nobody presses anything on the first day.
    scheduledAccruals(december);
    scheduledAccruals(december);
    const back = all("SELECT * FROM fin_journals WHERE reverses_id=?", journal.id);
    assert.equal(back.length, 1);
    assert.equal(back[0].posting_date, "2026-12-01");
    assert.equal(head(page(december), "Site set-up and camp").actualPaise, head(before, "Site set-up and camp").actualPaise);
    // The last day keeps its figure for good.
    assert.equal(head(page(december, { asOf: "2026-11-30" }), "Site set-up and camp").actualPaise - head(before, "Site set-up and camp").actualPaise, 6000000);
  }));

test("A laboratory test that is done accrues in the run of its month until its bill comes, and nowhere else", () =>
  inside(() => {
    const order = row("SELECT * FROM qa_test_requests WHERE reference='TRQ-0031'"),
      done = at("2026-11-27T07:00Z");
    db.prepare("UPDATE qa_test_requests SET state='DONE',done_on='2026-11-27',project_id=? WHERE id=?").run(lake, order.id);
    say(done, "qa.post.testing_accrual", {
      docType: "QA_TEST_REQUEST",
      docId: order.id,
      docNo: order.reference,
      amountPaise: order.amount_paise,
      postingDate: "2026-11-27",
    });
    run(done);
    // The message of Quality is a memo. It makes no journal that a bill would stand beside.
    const memo = row("SELECT * FROM core_posting_queue WHERE event_name='qa.post.testing_accrual' AND doc_id=?", order.id);
    assert.deepEqual([memo.state, memo.journal_id], ["PICKED", null]);
    const lineIn = () =>
      runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" }).rows.find((l) => l.sourceNo === order.reference);
    assert.deepEqual([lineIn().kind, lineIn().amountPaise], ["SERVICE", order.amount_paise]);
  }));

test("The run is for a month that is over, once; a person leaves out or changes a line with a reason", () =>
  inside(() => {
    refuses(() => runAccruals(today, actor(naveen), { projectId: lake, month: "2026-12" }), 422, /last day of the month/);
    bill({ head: "RENT", day: "2026-10-10", paise: 6000000, costCode: "SOH-EST" });
    bill({ head: "TELEPHONE", day: "2026-10-11", paise: 250000, costCode: "SOH-EST" });
    const find = (d, title) => d.rows.find((x) => x.title === title);
    let d = runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" });
    const rent = find(d, "Rent"),
      phone = find(d, "Telephone and internet");
    refuses(() => changeAccrual(november, actor(naveen), rent.id, { version: rent.version, amountPaise: 6500000, reason: "no" }), 422, /reason/);
    d = changeAccrual(november, actor(naveen), rent.id, { version: rent.version, amountPaise: 6500000, reason: "The rent went up in November" });
    assert.equal(find(d, "Rent").amountPaise, 6500000);
    d = dropAccrual(november, actor(naveen), phone.id, { version: phone.version, reason: "The line was given back" });
    assert.equal(find(d, "Telephone and internet").state, "DROPPED");
    // A new run keeps both decisions.
    d = runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" });
    assert.equal(find(d, "Rent").amountPaise, 6500000);
    assert.equal(find(d, "Telephone and internet").state, "DROPPED");
    refuses(() => confirmAccruals(november, actor(lakshmi), { projectId: lake, month: "2026-11", totalPaise: d.totalPaise - 1 }), 409, /figures changed/);
    refuses(() => confirmAccruals(november, actor(naveen), { projectId: lake, month: "2026-11", totalPaise: d.totalPaise }), 403, /./);
    // Who changed a line does not confirm it.
    const r = find(d, "Rent");
    changeAccrual(november, actor(lakshmi), r.id, { version: r.version, amountPaise: 6600000, reason: "Checked with the landlord" });
    refuses(() => confirm(november, "2026-11"), 403, /Another person/);
    const done = confirm(november, "2026-11", "suresh.b");
    assert.equal(find(done, "Rent").confirmedBy, "Suresh B");
    refuses(() => runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" }), 409, /confirmed already/);
    refuses(() => dropAccrual(november, actor(naveen), r.id, { version: 9, reason: "Too late for this" }), 409, /confirmed already/);
  }));

test("The month close asks for the accruals until they are confirmed", () =>
  inside(() => {
    const ask = () => accrualClose.check("2026-11", lake, { db, c: "CLS" }).lines;
    assert.deepEqual(ask(), ["Accruals not run"]);
    runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" });
    assert.deepEqual(ask(), ["Accruals not confirmed"]);
    confirm(november, "2026-11");
    assert.deepEqual(ask(), []);
  }));

test("A closed period takes no accrual", () =>
  inside(() => {
    bill({ head: "RENT", day: "2026-10-10", paise: 6000000, costCode: "SOH-EST" });
    runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" });
    db.exec("UPDATE core_financial_years SET state='Closed' WHERE project_id='LVR-A' AND '2026-11-30' BETWEEN starts_on AND ends_on");
    refuses(() => confirm(november, "2026-11"), 409, /closed/);
    assert.equal(row("SELECT state FROM fin_accrual_runs WHERE project_id='LVR-A' AND month='2026-11'").state, "PROPOSED");
  }));

test("The clock makes the run on the last day and tells the Accounts Manager once", () =>
  inside(() => {
    scheduledAccruals(at("2026-11-29T12:00Z"));
    assert.equal(all("SELECT 1 FROM fin_accrual_runs").length, 0);
    scheduledAccruals(november);
    scheduledAccruals(november);
    assert.deepEqual(all("SELECT project_id p,month FROM fin_accrual_runs ORDER BY 1"), [
      { p: lake, month: "2026-11" },
      { p: road, month: "2026-11" },
    ]);
    assert.equal(all("SELECT 1 FROM ui_work_items WHERE id='accruals-LVR-A-2026-11'").length, 1);
  }));

test("A cost paid in advance goes to its months to the paisa", () =>
  inside(() => {
    const b = bill({ head: "SITE", day: "2026-11-05", paise: 10000000, costCode: "SOH-EST" }),
      list = () => listAccruals(november, actor(naveen), { project: lake, month: "2026-11" });
    assert.ok(list().spreadBills.some((x) => x.id === b.id && x.amountPaise === 10000000));
    const before = head(page(november), "Site set-up and camp").actualPaise,
      body = { projectId: lake, month: "2026-11", billId: b.id, nature: "INSURANCE", firstMonth: "2026-11", months: 3 };
    refuses(() => createSpread(november, actor(naveen), { ...body, months: 1 }, key()), 422, /2 to 60/);
    createSpread(november, actor(naveen), body, key());
    refuses(() => createSpread(november, actor(naveen), body, key()), 422, /approved bill/);
    const [x] = list().spreads;
    refuses(() => decideSpread(november, actor(naveen), x.id, { version: x.version, month: "2026-11" }, true), 403, /./);
    decideSpread(november, actor(lakshmi), x.id, { version: x.version, month: "2026-11" }, true);
    assert.equal(head(page(november), "Site set-up and camp").actualPaise, before - 10000000);
    assert.equal(balanceOf(system(november), "160004"), 10000000);
    const shares = [];
    for (const [month, deps] of [["2026-11", november], ["2026-12", at("2026-12-31T10:00Z")], ["2027-01", at("2027-01-31T10:00Z")]]) {
      const d = runAccruals(deps, actor(naveen), { projectId: lake, month });
      // The hired machine of December names no work: nobody guesses it.
      for (const r of d.rows.filter((x) => x.missing.length)) {
        assert.deepEqual(r.missing, ["WBS", "COST_CODE"]);
        refuses(() => confirm(deps, month), 409, /work and the cost code of ACR-/);
        changeAccrual(deps, actor(naveen), r.id, { version: r.version, wbsCode: "LVR-A.01", costCode: "PLT-HIRE", reason: "It lifted for the basement" });
      }
      shares.push(d.rows.find((r) => r.kind === "SPREAD").amountPaise);
      confirm(deps, month);
      // The share of a month is no accrual: it is not taken back.
      scheduledAccruals(deps);
    }
    assert.equal(shares.reduce((a, c) => a + c, 0), 10000000);
    assert.equal(balanceOf(system(today), "160004"), 0);
    assert.equal(all("SELECT 1 FROM fin_journals r JOIN fin_accruals a ON a.journal_id=r.reverses_id WHERE a.kind='SPREAD'").length, 0);
  }));

test("An approved order that takes a line past 90 % tells the Project Manager at once, once", () =>
  inside(() => {
    db.exec("DELETE FROM fin_budget_alerts");
    const place = { wbsCode: "LVR-A.04.003", costCode: "MAT-OTH", item: tmt },
      budget = availability(scope(today), place).budget,
      send = (share, milli) => {
        const id = randomUUID();
        say(today, "proc.pr.approved", { docNo: "MR-T" + ++n, eventId: id, ...place, quantityMilli: milli, amountPaise: Math.round(budget * share) });
      },
      mine = () => listAlerts(today, actor(ramesh), { project: lake }).rows.filter((r) => r.wbs === place.wbsCode);
    send(0.7, 1000);
    assert.equal(mine().length, 0);
    send(0.21, 1000);
    const [a, ...rest] = mine();
    assert.equal(rest.length, 0);
    // From 70 % to 91 %: one alert, of the highest level.
    assert.equal(a.levelBp, 9000);
    assert.equal(a.toldTo, "Ramesh P");
    assert.equal(a.cause, "MR-T" + n);
    assert.equal(a.usedPaise, availability(scope(today), place).used);
    assert.match(row("SELECT title FROM ui_work_items WHERE id=?", "budget-alert-PM-" + a.id).title, /LVR-A\.04\.003 .* at 91 %/);
    send(0.01, 1000);
    assert.equal(mine().length, 1);
    // The Director hears only of a line at its full budget.
    assert.equal(row("SELECT id FROM ui_work_items WHERE id=?", "budget-alert-DIR-" + a.id), undefined);
    refuses(() => seeAlert(today, actor(lakshmi), a.id), 403, /Project Manager/);
    assert.equal(seeAlert(today, actor(ramesh), a.id).seenBy, "Ramesh P");
    assert.ok(row("SELECT completed_at FROM ui_work_items WHERE id=?", "budget-alert-PM-" + a.id).completed_at);
    // The option of Accounts stops the alerts, never the gate.
    put("fin_options", { ...row("SELECT * FROM fin_budget_alerts LIMIT 1") && {}, id: "opt-t", company_id: "CLS", project_id: lake, key: "fin.opt.budget_alerts", value: '{"on":false}', created_at: "x", created_by: "x", updated_at: "x", updated_by: "x" });
    send(0.08, 1000);
    assert.equal(mine().length, 1);
  }));

test("An accrual that takes a line past 90 % tells the Project Manager too, until it is taken back", () =>
  inside(() => {
    db.exec("DELETE FROM fin_budget_alerts");
    const place = { wbsCode: "LVR-A.04.003", costCode: "MAT-OTH", item: null },
      line = availability(scope(november), place),
      paise = Math.round(line.budget * 0.92) - line.used;
    bill({ head: "RENT", day: "2026-10-10", paise, costCode: place.costCode, wbs: place.wbsCode });
    runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" });
    confirm(november, "2026-11");
    const [a] = listAlerts(november, actor(ramesh), { project: lake }).rows.filter((r) => r.wbs === place.wbsCode);
    assert.equal(a.levelBp, 9000);
    assert.match(a.cause, /^ACR-/);
    assert.equal(a.usedPaise, line.used + paise);
    assert.equal(a.now.usedPaise, line.used + paise);
    scheduledAccruals(december);
    assert.equal(readAlert(december, actor(ramesh), a.id).now.usedPaise, line.used);
  }));

test("Who leaves a line out does not confirm the month", () =>
  inside(() => {
    bill({ head: "RENT", day: "2026-10-10", paise: 6000000, costCode: "SOH-EST" });
    const d = runAccruals(november, actor(naveen), { projectId: lake, month: "2026-11" }),
      rent = d.rows.find((x) => x.title === "Rent");
    dropAccrual(november, actor(lakshmi), rent.id, { version: rent.version, reason: "The house was given back" });
    refuses(() => confirm(november, "2026-11"), 403, /Another person/);
    assert.equal(confirm(november, "2026-11", "suresh.b").run.state, "CONFIRMED");
  }));

test("Above the budget the next order needs the reason of the PM and the approval of the PD", () =>
  inside(() => {
    const g = scope(today, "sravani.t"),
      ask = () => gate(g, { stage: "PO", ...line, amountPaise: 20085000, quantityMilli: 3000 }, false, false),
      alert = listAlerts(today, actor(ramesh), { project: lake }).rows.find((r) => r.levelBp === 10000);
    // The alert of the demo: 14,32,73,000.00 of 14,32,73,000.00, Rev 1 waits.
    assert.equal(alert.usedPaise, 14327300000);
    assert.equal(alert.budgetPaise, 14327300000);
    assert.equal(alert.usedBp, 10000);
    assert.equal(alert.waiting.revision, 1);
    assert.equal(alert.director, "Mahesh R");
    assert.equal(alert.can.ask, true);
    assert.equal(ask().blocked, true);
    const order = { docNo: "PO-T900", eventId: randomUUID(), ...line, quantityMilli: 3000, amountPaise: 20085000 };
    refuses(() => say(today, "proc.po.approved", order), 409, /Budget gate/);
    const body = { amountPaise: 20085000, quantityMilli: 3000, reason: "Steel for slab 13 before the price rise" };
    refuses(() => askRelease(today, actor(lakshmi), alert.id, body, key()), 403, /./);
    refuses(() => askRelease(today, actor(ramesh), alert.id, { ...body, reason: "short" }, key()), 422, /reason/);
    const asked = askRelease(today, actor(ramesh), alert.id, body, key()),
      [r] = asked.releases;
    assert.match(r.number, /^OBR-\d{4}$/);
    assert.deepEqual(r.waitingWith, ["Mahesh R"]);
    refuses(() => askRelease(today, actor(ramesh), alert.id, body, key()), 409, /already/);
    // The reason alone opens nothing.
    assert.equal(ask().blocked, true);
    act(today, "mahesh.r", "FIN_BUDGET_RELEASE", r.id, "return");
    askRelease(today, actor(ramesh), alert.id, { ...body, reason: "Steel for slab 13, quote attached to the order" }, key());
    act(today, "mahesh.r", "FIN_BUDGET_RELEASE", r.id);
    assert.equal(readAlert(today, actor(ramesh), alert.id).done, "RELEASED");
    const open = ask();
    assert.equal(open.blocked, false);
    assert.match(open.result, /approved on OBR-/);
    say(today, "proc.po.approved", order);
    // It opened the line for this much, not for more, and not for the store.
    assert.equal(ask().blocked, true);
    assert.equal(page(today, { level: "wbs", head: "MATERIAL" }).groups[0].rows.find((x) => x.item === tmt && x.wbs === line.wbsCode).balancePaise, -20085000);
    // Another line has nothing from it.
    assert.equal(gate(g, { stage: "PO", wbsCode: "LVR-A.01", costCode: "MAT-OTH", item: "Cement", amountPaise: 9000000000 }, false, false).blocked, true);
    // A newer budget in force ends the release.
    db.exec("UPDATE bud_documents SET state='SUPERSEDED' WHERE project_id='LVR-A' AND kind='BUDGET' AND state='APPROVED'");
    db.exec("UPDATE bud_documents SET state='APPROVED' WHERE project_id='LVR-A' AND kind='BUDGET' AND state='SUBMITTED'");
    assert.equal(readAlert(today, actor(ramesh), alert.id).inForce, false);
    refuses(() => askRelease(today, actor(ramesh), alert.id, body, key()), 409, /newer budget/);
  }));

test("The report of the alerts has each alert, who saw it and what was done", () =>
  inside(() => {
    const rows = listAlerts(today, actor("suresh.b"), { project: lake }).rows,
      file = budgetSheet(today, actor("suresh.b"), "fin-budget-alerts", { projectId: lake });
    assert.ok(rows.length);
    assert.equal(file.rows.length, rows.length);
    assert.equal(file.rows[0].used, rows[0].usedPaise);
    assert.equal(file.rows[0].told, "Ramesh P");
  }));

test("Salaries stand in the total and in no row for a person without their right", () =>
  inside(() => {
    const has = costFacts(scope(today, "suresh.b"), "2026-12-18").facts.filter((f) => f.salary);
    assert.ok(has.length);
    const q = { project: lake, figure: "actual", group: "SITE_OVERHEAD" },
      pm = bcaPapers(today, actor("sravani.t"), q).rows.filter((r) => r.salary),
      all_ = page(today),
      hers = page(today, {}, "sravani.t");
    for (const r of pm) {
      assert.equal(r.number, null);
      assert.equal(r.paper, null);
    }
    assert.equal(hers.total.actualPaise, all_.total.actualPaise);
    // The same for a payroll that stands in the cost ledger of the budget.
    say(today, "hr.payroll.posted", { docNo: "PAY-T", eventId: randomUUID(), wbsCode: "LVR-A.01", costCode: "SOH-STAFF", amountPaise: 7700000 }, lakshmi);
    const hidden = bcaPapers(today, actor("sravani.t"), { ...q, group: undefined }).rows.find((r) => r.amountPaise === 7700000);
    assert.equal(hidden.salary, true);
    assert.equal(hidden.number, null);
    assert.equal(bcaPapers(today, actor(lakshmi), { ...q, group: undefined }).rows.find((r) => r.amountPaise === 7700000).number, "PAY-T");
  }));

test("The demo runs November once for both projects", () =>
  inside(() => {
    const config = { mode: "test", demo: true };
    assert.ok(seedAccruals(db, config) > 0);
    assert.equal(seedAccruals(db, config), 0);
    for (const r of all("SELECT * FROM fin_accruals WHERE posted='RUN'")) {
      const j = row("SELECT * FROM fin_journals WHERE id=?", r.journal_id);
      assert.equal(j.debit_paise, r.amount_paise);
      assert.equal(row("SELECT posting_date d FROM fin_journals WHERE reverses_id=?", j.id).d, "2026-12-01");
    }
  }));

test("The routes ask for their right and their project", async () => {
  const accountant = await login(naveen),
    pm = await login(ramesh),
    store_ = await login("naresh.p");
  const ok = await accountant("fin/bca?project=LVR-A");
  assert.equal(ok.groups[0].name, "Direct cost");
  assert.ok(ok.accruals.some((x) => x.kind === "RECEIVED"));
  for (const path of ["fin/bca?project=LVR-A", "fin/bca", "fin/bca/papers?figure=actual", "fin/accruals", "fin/budget-alerts"])
    await store_(path, "GET", undefined, 403);
  // The Project Manager of Lakeview has no other project.
  await pm("fin/bca?project=NH44-B", "GET", undefined, 403);
  await pm("fin/accruals?project=NH44-B", "GET", undefined, 403);
  await pm("fin/accruals/run", "POST", { projectId: lake, month: "2026-11" }, 403);
  const list = await pm("fin/accruals?project=LVR-A&month=2026-11");
  assert.equal(list.can.run, false);
  assert.ok((await pm("fin/budget-alerts?project=LVR-A")).rows.length);
  const made = await accountant("fin/accruals/run", "POST", { projectId: lake, month: "2026-11" });
  assert.equal(made.run.state, "PROPOSED");
});
