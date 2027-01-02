import assert from "node:assert/strict";
import { sessionFor } from "./helpers/code.js";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { all, inside, key, moment, refuses, row } from "./helpers/receipts.js";
import { agreed, ask, entry, linesOf, openBooks, run, sent } from "./helpers/books.js";
import {
  bookOn,
  daysBetween,
  monthsLater,
  shareOf,
  wdvBp,
  wearDue,
} from "../src/server/modules/fin/assets/book.js";
import { registerFile, registerSheet } from "../src/server/modules/fin/assets/files.js";
import { blockYear } from "../src/server/modules/fin/assets/tax.js";
import {
  confirmMonth,
  monthPage,
  scheduledAssets,
} from "../src/server/modules/fin/assets/months.js";
import {
  assetChoices,
  assetOfMachine,
  assetPage,
  assetRegister,
  machineReturn,
  taxPage,
} from "../src/server/modules/fin/assets/pages.js";
import {
  checkAsset,
  createAsset,
  createPaper,
} from "../src/server/modules/fin/assets/papers.js";
import { chargeMachines } from "../src/server/modules/fin/centres/machines.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { balanceOf } from "../src/server/modules/fin/journals.js";
import { planReplay } from "../src/server/modules/fin/replay.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { seedAccountsPeople } from "../seeds/demo/users.js";
import { seedAssets } from "../seeds/demo/assets.js";
// Fixed assets: one record with the machine, its cost from the books, its wear by
// day and place, the tax block beside it, and what a sale leaves in both books.
const lake = "LVR-A",
  bridge = "NH44-B",
  naveen = "naveen.k",
  lakshmi = "lakshmi.v",
  suresh = "suresh.b",
  at = (time) => withFinance(moment(time)),
  today = at("2026-12-18T07:00Z"),
  march = at("2027-04-02T05:00Z"),
  s = (deps = today) => store(deps, { companyId: "CLS", userId: "system" }),
  sum = (rows, read) => rows.reduce((x, r) => x + read(r), 0);
const block = {
    name: "Plant and machinery",
    effectiveFrom: "2026-04-01",
    rateBp: 1500,
    additionalBp: 0,
    shortDays: 180,
    shortBp: 5000,
    confirmed: true,
    state: "ACTIVE",
  },
  cls = {
    name: "Machines",
    effectiveFrom: "2026-04-01",
    method: "SLM",
    lifeMonths: 120,
    residualBp: 500,
    secondShiftBp: 5000,
    assetAccount: "100003",
    wearAccount: "100009",
    costAccount: "550001",
    taxBlock: "PM",
    confirmed: true,
    state: "ACTIVE",
  };
let n = 0;
const propose = (...items) =>
  agreed(ask({ reason: "Lives and rates of the test", items }));
function masters(more = {}) {
  propose(
    { kind: "TAX_BLOCK", key: "PM", values: { ...block, ...more.block } },
    { kind: "ASSET_CLASS", key: "MACH", values: { ...cls, ...more.cls } },
    ...(more.opening
      ? [{ kind: "TAX_OPENING", key: "PM", values: { year: 2026, amountPaise: more.opening } }]
      : []),
  );
}
const paperOf = (assetId, state = "SUBMITTED") =>
  row("SELECT * FROM fin_asset_papers WHERE asset_id=? AND state=? ORDER BY created_at DESC,number DESC", assetId, state);
function act(deps, who, id, action = "approve") {
  const f = workflow(deps),
    task = f.protocol(actor(who), { docType: "FIN_ASSET", docId: id });
  return f.transition(actor(who), task.taskId, "act", { action, comment: "Checked with the papers" }, key(), sessionFor(deps, actor(who), task));
}
function approved(deps, assetId) {
  const p = paperOf(assetId);
  act(deps, lakshmi, p.id);
  act(deps, suresh, p.id);
  return row("SELECT * FROM fin_asset_papers WHERE id=?", p.id);
}
const asset = (id) => row("SELECT * FROM fin_assets WHERE id=?", id);
/** A direct bill of Accounts that is in the books, and its debit line of cost. */
function bill(paise, day = "2026-10-05", project = lake) {
  n++;
  const p = row("SELECT code,name FROM mdm_catalog WHERE page='partners' AND code='KEH'"),
    made = { company_id: "CLS", project_id: project, created_at: day + "T05:00:00Z", created_by: actor(naveen).userId, updated_at: day + "T05:00:00Z", updated_by: actor(naveen).userId },
    put = (table, r) =>
      db.prepare(`INSERT INTO ${table}(${Object.keys(r).join()}) VALUES(${Object.keys(r).map(() => "?").join()})`).run(...Object.values(r)),
    id = randomUUID();
  put("fin_ap_bills", { ...made, id, kind: "DIRECT", financial_year: "2026-27", number: "APB/T/" + n, state: "APPROVED", place: "PROJECT", expense_head: "SITE", partner_code: p.code, partner_name: p.name, invoice_no: "T" + n, invoice_key: "t" + n, invoice_date: day, received_on: day, approved_on: day, taxable_paise: paise, cgst_paise: 0, sgst_paise: 0, igst_paise: 0, total_paise: paise });
  put("fin_ap_bill_lines", { ...made, id: randomUUID(), bill_id: id, description: "Machine", quantity_milli: 1000, unit: "no", rate_paise: paise, position: 1, wbs_code: project + ".01", cost_code: "SOH-EST", taxable_paise: paise, cgst_paise: 0, sgst_paise: 0, igst_paise: 0, itc_blocked: 0, reverse_paise: 0 });
  sent("ap.expense.approved", { projectId: project, docType: "FIN_AP_DIRECT", docId: id, docNo: "APB/T/" + n, amountPaise: paise, postingDate: day });
  run();
  return row("SELECT l.* FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id WHERE j.source_id=? AND l.debit_paise=?", id, paise);
}
const machineOf = (project, tag) =>
  row("SELECT * FROM plant_machines WHERE project_id=? AND site_tag=?", project, tag);
function bought(deps, paise, more = {}) {
  const line = bill(paise, more.billOn, more.projectId),
    { id } = createAsset(
      deps,
      actor(naveen),
      {
        projectId: lake,
        name: "Concrete mixer",
        classCode: "MACH",
        usedOn: "2026-10-10",
        costs: [{ lineId: line.id, part: "PRICE", amountPaise: paise }],
        reason: "Bought for the site",
        ...more,
      },
      key(),
    );
  return { id, line };
}
const opened = (deps, more = {}) =>
  createAsset(
    deps,
    actor(naveen),
    {
      origin: "OPENING",
      projectId: lake,
      name: "Old machine",
      classCode: "MACH",
      usedOn: "2022-04-01",
      openingOn: "2026-11-01",
      costPaise: 100000000,
      openingWearPaise: 40000000,
      reason: "From the opening balances",
      ...more,
    },
    key(),
  ).id;
const confirm = (deps, month, who = lakshmi, more = {}) =>
  confirmMonth(deps, actor(who), {
    month,
    totalPaise: monthPage(deps, actor(who), { month }).totalPaise,
    ...more,
  });
const sell = (deps, id, more = {}) =>
  createPaper(
    deps,
    actor(naveen),
    id,
    {
      kind: "OUT",
      way: "SALE",
      version: asset(id).version,
      day: "2026-12-02",
      moneyPaise: 30000000,
      partner: "KEH",
      reason: "Sold to the dealer",
      ...more,
    },
    key(),
  );
/** The books are open, and the register is empty. */
const fresh = (run_, more) =>
  inside(() => {
    openBooks();
    for (const t of ["checks", "wear", "months", "places", "costs", "papers"])
      db.exec("DELETE FROM fin_asset_" + t);
    db.exec("DELETE FROM fin_assets;DELETE FROM fin_asset_classes;DELETE FROM fin_tax_blocks;DELETE FROM fin_tax_openings");
    masters(more);
    return run_();
  });

test("Days, months and shares are exact", () => {
  assert.equal(daysBetween("2026-11-20", "2026-11-30"), 11);
  assert.equal(monthsLater("2026-01-31", 1), "2026-02-28");
  assert.equal(monthsLater("2023-08-01", 108), "2032-08-01");
  assert.equal(shareOf(333, 5000), 167);
  assert.equal(shareOf(9000000000000000, 10000), 9000000000000000);
  // 5 % left after 10 years of the written down value.
  assert.equal(wdvBp({ residual_bp: 500, life_months: 120 }), 2589);
});

test("Without a life that the accountant gave nothing can be entered, and a value is marked until it is confirmed", () =>
  fresh(() => {
    refuses(() => bought(today, 1000000, { classCode: "NONE" }), 422, /class/);
    const page = taxPage(today, actor(lakshmi));
    assert.deepEqual(page.classes.map((c) => [c.code, c.confirmed]), [["MACH", true]]);
    propose({ kind: "ASSET_CLASS", key: "MACH", values: { effectiveFrom: "2027-01-01", lifeMonths: 96, confirmed: false } });
    assert.equal(taxPage(today, actor(lakshmi)).classes[0].confirmed, false);
    // The older row stays for its days.
    const { id } = bought(today, 1200000000);
    approved(today, id);
    assert.equal(assetPage(today, actor(lakshmi), id).life.months, 120);
    for (const [values, message] of [
      [{ lifeMonths: 0 }, /life/],
      [{ residualBp: 10001 }, /percentage/],
      [{ assetAccount: "560004" }, /account/],
      [{ method: "WDV", residualBp: 0 }, /end of the life/],
      [{ taxBlock: "XX" }, /tax block/],
    ])
      refuses(() => ask({ reason: "Wrong", items: [{ kind: "ASSET_CLASS", key: "MACH", values }] }), 422, message);
  }));

test("A machine bought by a bill of Accounts becomes an asset with its machine code, and the cost leaves the site", () =>
  fresh(() => {
    const m = machineOf(lake, "EQ-12"),
      freight = bill(500000, "2026-10-08"),
      { id, line } = bought(today, 120000000, { machineId: m.id }),
      p = paperOf(id);
    // Nothing counts before the approval.
    assert.equal(asset(id).state, "WAITING");
    assert.equal(balanceOf(s(), "100003"), 0);
    refuses(() => act(today, naveen, p.id), 403, /./);
    refuses(() => bought(today, 1000, { costs: [{ lineId: line.id, part: "PRICE", amountPaise: 1 }] }), 422, /Choose a cost/);
    refuses(() => bought(today, 1000, { machineId: m.id }), 422, /no asset yet/);
    approved(today, id);
    const j = row("SELECT * FROM fin_journals WHERE source_type='FIN_ASSET' AND source_id=?", p.id);
    assert.deepEqual(entry(j.id), [["100003", "Dr", 120000000], ["560004", "Cr", 120000000]]);
    assert.equal(j.posting_date, "2026-10-10");
    // The credit stands on the work and the centre of the bill.
    const credit = linesOf(j.id)[1];
    for (const k of ["wbs_code", "cost_code", "profit_centre", "project_id"]) assert.equal(credit[k], line[k], k);
    const page = assetPage(today, actor(lakshmi), id);
    assert.equal(page.machine.code, m.code);
    assert.equal(page.costPaise, 120000000);
    assert.ok(page.machinePapers.length);
    assert.equal(assetOfMachine(today, actor(lakshmi), { machineId: m.id }).asset.id, id);
    const r = assetRegister(today, actor(lakshmi)).rows.find((x) => x.id === id);
    assert.equal(r.machine.code, m.code);
    assert.ok(r.papers.state);
    // The freight that came later is a component of its own.
    const { id: part } = createAsset(today, actor(naveen), { projectId: lake, name: "Freight and erection", classCode: "MACH", parentId: id, usedOn: "2026-10-10", costs: [{ lineId: freight.id, part: "FREIGHT", amountPaise: 500000 }], reason: "Freight of the mixer" }, key());
    approved(today, part);
    assert.equal(assetPage(today, actor(lakshmi), id).components[0].costPaise, 500000);
    for (const b of assetRegister(today, actor(lakshmi)).books.filter((x) => x.account === "100003")) assert.equal(b.equal, true);
  }));

test("A line of the books is taken once, also by two papers that wait together", () =>
  fresh(() => {
    const line = bill(1000000),
      make = (amountPaise) =>
        createAsset(today, actor(naveen), { projectId: lake, name: "Vibrator set", classCode: "MACH", usedOn: "2026-10-10", costs: [{ lineId: line.id, part: "PRICE", amountPaise }], reason: "Bought for the site" }, key()).id;
    const a = make(600000);
    refuses(() => make(400001), 422, /no more than the line/);
    const b = make(400000);
    refuses(() => make(1), 422, /Choose a cost/);
    act(today, lakshmi, paperOf(b).id, "reject");
    assert.equal(asset(b).state, "DROPPED");
    // What a refused paper held is free again.
    assert.equal(assetChoices(today, actor(naveen), { projectId: lake }).sources.find((x) => x.id === line.id).openPaise, 400000);
    approved(today, a);
    assert.equal(asset(a).cost_paise, 600000);
  }));

test("A machine that is put together stands in the work in progress until it is put to use", () =>
  fresh(() => {
    const { id } = bought(today, 5000000, { building: true, usedOn: undefined });
    approved(today, id);
    assert.equal(asset(id).state, "BUILDING");
    assert.equal(balanceOf(s(), "110001"), 5000000);
    assert.equal(wearDue(s(), asset(id), "2026-12-31").length, 0);
    const line = bill(700000, "2026-11-12");
    createPaper(today, actor(naveen), id, { kind: "COST", version: asset(id).version, costs: [{ lineId: line.id, part: "ERECTION", amountPaise: 700000 }], reason: "Erection of the plant" }, key());
    refuses(() => createPaper(today, actor(naveen), id, { kind: "USE", version: asset(id).version, day: "2026-12-01", reason: "It runs since then" }, key()), 409, /waits for its approval/);
    approved(today, id);
    assert.equal(balanceOf(s(), "110001"), 5700000);
    createPaper(today, actor(naveen), id, { kind: "USE", version: asset(id).version, day: "2026-12-01", reason: "It runs since then" }, key());
    const p = approved(today, id);
    assert.deepEqual(entry(p.journal_id), [["100003", "Dr", 5700000], ["110001", "Cr", 5700000]]);
    assert.equal(balanceOf(s(), "110001"), 0);
    assert.equal(asset(id).used_on, "2026-12-01");
    assert.equal(wearDue(s(), asset(id), "2026-12-31")[0].days, 31);
  }));

test("Straight line: each month by its days, the last month leaves the value at the end", () =>
  fresh(() => {
    const { id } = bought(today, 120000000, { usedOn: "2026-10-10" });
    approved(today, id);
    const x = asset(id),
      parts = wearDue(s(), x, "2026-12-31"),
      life = daysBetween("2026-10-10", "2036-10-09");
    assert.deepEqual(parts.map((p) => p.days), [22, 30, 31]);
    for (const p of parts) assert.ok(Math.abs(p.paise - Math.round((114000000 * p.days) / life)) <= 1, String(p.paise));
    const whole = wearDue(s(), x, "2040-12-31");
    assert.equal(sum(whole, (p) => p.paise), 114000000);
    assert.equal(whole.findLast((p) => p.paise).through, "2036-10-31");
  }));

test("Written down value: the yearly rate on the value at the start of the year, never below the end value", () =>
  fresh(
    () => {
      const id = opened(today, { openingWearPaise: 0, usedOn: "2026-10-31" });
      approved(today, id);
      const whole = wearDue(s(), asset(id), "2029-03-31"),
        year = (a, b) => sum(whole.filter((p) => p.from >= a && p.through <= b), (p) => p.paise),
        first = year("2026-11-01", "2027-03-31"),
        bp = 2589;
      assert.ok(Math.abs(first - (shareOf(100000000, bp) * 151) / 365) <= 5);
      assert.ok(Math.abs(year("2027-04-01", "2028-03-31") - shareOf(100000000 - first, bp)) <= 12);
      assert.equal(sum(wearDue(s(), asset(id), "2066-03-31"), (p) => p.paise), 95000000);
    },
    { cls: { method: "WDV" } },
  ));

test("A day with two approved shifts costs more, by the share of the class", () =>
  fresh(() => {
    const m = machineOf(bridge, "EX-4"),
      id = opened(today, { projectId: bridge, machineId: m.id });
    approved(today, id);
    const plain = wearDue(s(), asset(id), "2026-11-30")[0],
      log = row("SELECT e.* FROM plant_entries e JOIN wf_instances w ON w.doc_id=e.id AND w.status='APPROVED' WHERE e.kind='logs' AND e.closing_milli>e.opening_milli LIMIT 1"),
      flow = row("SELECT * FROM wf_instances WHERE doc_id=?", log.id),
      copy = (table, r) => db.prepare(`INSERT INTO ${table}(${Object.keys(r).join()}) VALUES(${Object.keys(r).map(() => "?").join()})`).run(...Object.values(r));
    for (const shift of ["Day", "Night"]) {
      const e = randomUUID();
      copy("plant_entries", { ...log, id: e, number: "LOG-T" + shift, project_id: bridge, machine_id: m.id, day: "2026-11-12", shift });
      copy("wf_instances", { ...flow, id: randomUUID(), doc_id: e, doc_no: "LOG-T" + shift, project_id: bridge });
    }
    const two = wearDue(s(), asset(id), "2026-11-30")[0];
    assert.equal(two.shifts, 1);
    assert.equal(two.extraPaise, Math.round(Math.round(plain.paise / 2) / 30));
    assert.equal(two.paise, plain.paise + two.extraPaise);
  }));

test("The depreciation of a month lands on the project and the machine, once, with the sum that the person saw", () =>
  fresh(() => {
    const ex = machineOf(bridge, "EX-4"),
      a = opened(today, { projectId: bridge, machineId: ex.id }),
      b = opened(today);
    approved(today, a);
    approved(today, b);
    const page = monthPage(today, actor(lakshmi));
    assert.equal(page.month, "2026-11");
    assert.equal(page.rows.length, 2);
    refuses(() => confirmMonth(today, actor(naveen), { month: "2026-11", totalPaise: page.totalPaise }), 403, /./);
    refuses(() => confirmMonth(today, actor(lakshmi), { month: "2026-11", totalPaise: page.totalPaise + 1 }), 409, /figures changed/);
    refuses(() => confirmMonth(today, actor(lakshmi), { month: "2026-12", totalPaise: 1 }), 422, /not over yet/);
    const done = confirm(today, "2026-11");
    assert.equal(done.run.by, "Lakshmi V");
    assert.equal(done.totalPaise, page.totalPaise);
    const journals = all("SELECT * FROM fin_journals WHERE source_type='FIN_ASSET_MONTH'");
    assert.equal(journals.length, 2);
    for (const j of journals) {
      assert.equal(j.posting_date, "2026-11-30");
      const [dr, cr] = linesOf(j.id);
      assert.deepEqual([dr.account, cr.account, dr.project_id, cr.project_id], ["550001", "100009", j.project_id, j.project_id]);
      // The project pays the hire of its own machine, so the wear is a cost of the machine.
      assert.equal(dr.profit_centre, j.project_id === bridge ? "EQ." + ex.code : lake);
      assert.equal(dr.machine_id, j.project_id === bridge ? ex.id : null);
    }
    assert.equal(bookOn(s(), asset(a)).bookPaise, 60000000 - page.rows.find((r) => r.assetId === a).paise);
    refuses(() => confirm(today, "2026-11"), 409, /confirmed already/);
    refuses(() => confirm(today, "2026-10"), 409, /confirmed already/);
  }));

test("With the charge of own machines off the wear is a cost of the project", () =>
  fresh(() => {
    const ex = machineOf(bridge, "EX-4"),
      id = opened(today, { projectId: bridge, machineId: ex.id });
    approved(today, id);
    db.prepare("INSERT INTO fin_options(id,company_id,project_id,key,value,created_at,created_by,updated_at,updated_by) VALUES('opt-a','CLS',?,'fin.opt.internal_machine_hire','{\"on\":false}','x','x','x','x')").run(bridge);
    confirm(today, "2026-11");
    const [dr] = linesOf(row("SELECT id FROM fin_journals WHERE source_type='FIN_ASSET_MONTH'").id);
    assert.deepEqual([dr.project_id, dr.profit_centre], [bridge, bridge]);
  }));

test("A rate that the accountant did not confirm is never posted in silence", () =>
  fresh(
    () => {
      const id = opened(today);
      approved(today, id);
      assert.equal(monthPage(today, actor(lakshmi)).openRates, true);
      // One project shows its part and leads to the whole company.
      const part = monthPage(today, actor(lakshmi), { projectId: lake });
      assert.deepEqual([part.canConfirm, part.confirmsInAll], [false, true]);
      refuses(() => confirm(today, "2026-11"), 422, /accountant/);
      assert.equal(confirm(today, "2026-11", suresh, { openRates: true }).run.openRates, true);
    },
    { cls: { confirmed: false } },
  ));

test("A life that changes counts from its day, and what is in the books stays", () =>
  fresh(() => {
    const id = opened(today);
    approved(today, id);
    confirm(today, "2026-11");
    refuses(() => ask({ reason: "Too early", items: [{ kind: "ASSET_CLASS", key: "MACH", values: { effectiveFrom: "2026-11-15", lifeMonths: 96 } }] }), 409, /is in the books/);
    propose({ kind: "ASSET_CLASS", key: "MACH", values: { effectiveFrom: "2026-12-01", lifeMonths: 96 } });
    const [x] = wearDue(s(), asset(id), "2026-12-31"),
      room = bookOn(s(), asset(id)).bookPaise - 5000000,
      left = daysBetween("2026-12-01", "2030-03-31");
    assert.ok(Math.abs(x.paise - (room * 31) / left) <= 1);
  }));

test("An asset that moves costs each project for its days, and both projects stay equal", () =>
  fresh(() => {
    const id = opened(today);
    approved(today, id);
    refuses(() => createPaper(today, actor(naveen), id, { kind: "MOVE", version: asset(id).version, day: "2026-12-11", toProjectId: bridge, reason: "The bridge needs it" }, key()), 409, /depreciation of 2026-11 first/);
    confirm(today, "2026-11");
    const whole = wearDue(s(), asset(id), "2026-12-31")[0].paise;
    createPaper(today, actor(naveen), id, { kind: "MOVE", version: asset(id).version, day: "2026-12-11", toProjectId: bridge, reason: "The bridge needs it" }, key());
    approved(today, id);
    assert.equal(asset(id).project_id, bridge);
    for (const project of [lake, bridge])
      for (const j of all("SELECT DISTINCT j.id FROM fin_journals j WHERE j.source_type='FIN_ASSET'"))
        assert.equal(sum(linesOf(j.id).filter((l) => l.project_id === project), (l) => l.debit_paise - l.credit_paise), 0);
    assert.equal(balanceOf(s(), "160011"), 0);
    assert.equal(balanceOf(s(), "100003", { projectId: lake }), -100000000 + 0);
    const january = at("2027-01-02T05:00Z");
    confirm(january, "2026-12");
    const wear = all("SELECT * FROM fin_asset_wear WHERE asset_id=? AND from_on>='2026-12-01' ORDER BY from_on", id);
    assert.deepEqual(wear.map((w) => [w.project_id, w.days]), [[lake, 10], [bridge, 21]]);
    assert.ok(Math.abs(sum(wear, (w) => w.amount_paise) - whole) <= 1);
  }));

test("A sale takes the wear to the day before, shows the loss or the profit, and the record of the machine closes", () =>
  fresh(() => {
    const m = machineOf(lake, "EQ-12"),
      id = opened(today, { machineId: m.id });
    approved(today, id);
    refuses(() => sell(today, id), 409, /depreciation of 2026-11 first/);
    confirm(today, "2026-11");
    refuses(() => sell(today, id, { partner: "Nobody" }), 422, /partner master/);
    refuses(() => sell(today, id, { moneyPaise: 0 }), 422, /money/);
    refuses(() => sell(today, id, { day: "2026-11-20" }), 409, /in the books already/);
    sell(today, id, { gstCode: "GST18" });
    const january = at("2027-01-02T05:00Z");
    refuses(() => confirmMonth(january, actor(lakshmi), { month: "2026-12", totalPaise: 0 }), 409, /Decide the paper/);
    const p = approved(today, id),
      wear = row("SELECT * FROM fin_asset_wear WHERE paper_id=?", p.id);
    assert.deepEqual([wear.from_on, wear.through_on], ["2026-12-01", "2026-12-01"]);
    const book = bookOn(s(), asset(id)).bookPaise,
      lines = new Map(entry(p.journal_id).map(([a, side, v]) => [a, [side, v]]));
    assert.equal(p.book_paise, book);
    assert.deepEqual(lines.get("160013"), ["Dr", 35400000]);
    assert.deepEqual(lines.get("560024"), ["Dr", book - 30000000]);
    assert.deepEqual(lines.get("100003"), ["Cr", 100000000]);
    assert.deepEqual(lines.get("100009"), ["Dr", 100000000 - book]);
    assert.equal(p.cgst_paise + p.sgst_paise + p.igst_paise, 5400000);
    assert.equal(asset(id).state, "CLOSED");
    const closed = machineOf(lake, "EQ-12");
    assert.deepEqual([closed.on_site, closed.working], [0, 0]);
    const page = assetPage(today, actor(lakshmi), id);
    assert.equal(page.papers[0].resultPaise, 30000000 - book);
    assert.equal(page.bookPaise, 0);
    assert.equal(page.can.paper, false);
    // A profit stands on its own account.
    const other = opened(today);
    approved(today, other);
    assert.equal(monthPage(january, actor(lakshmi), { month: "2026-12" }).rows[0].from, "2026-11-01");
  }));

test("A sale above the book value shows the profit; a claim has no GST", () =>
  fresh(() => {
    const a = opened(today),
      b = opened(today, { name: "Lost machine" });
    approved(today, a);
    approved(today, b);
    confirm(today, "2026-11");
    sell(today, a, { moneyPaise: 90000000 });
    const p = approved(today, a),
      profit = entry(p.journal_id).find(([x]) => x === "410005");
    assert.deepEqual(profit, ["410005", "Cr", 90000000 - p.book_paise]);
    refuses(() => sell(today, b, { way: "LOSS", gstCode: "GST18" }), 422, /no GST/);
    sell(today, b, { way: "LOSS", moneyPaise: 0, partner: undefined, reason: "Burnt at the site, no policy" });
    const q = approved(today, b);
    assert.ok(!entry(q.journal_id).some(([x]) => x === "160013"));
    assert.equal(entry(q.journal_id).find(([x]) => x === "560024")[2], q.book_paise);
  }));

// ---------- the book of the Income-tax Act ----------
const year = (y = 2026, deps = today) => blockYear(s(deps), "PM", y);
test("The block takes the full rate from 180 days of use and its half below them", () =>
  fresh(
    () => {
      // 2 Oct 2026 to 31 Mar 2027 are 181 days, 4 Oct are 179.
      for (const [usedOn, paise, short] of [["2026-10-02", 40000000, false], ["2026-10-03", 40000000, false], ["2026-10-04", 40000000, true]]) {
        const { id } = bought(today, paise, { usedOn, billOn: "2026-09-20" });
        approved(today, id);
        const r = year().rows.find((x) => x.id === id);
        assert.equal(r.short, short, usedOn);
        assert.equal(r.depreciationPaise, short ? 3000000 : 6000000);
      }
      const b = year();
      assert.equal(b.openingPaise, 1000000000);
      assert.equal(b.additionsPaise, 120000000);
      assert.equal(b.shortPaise, 40000000);
      assert.equal(b.depreciationPaise, shareOf(1080000000, 1500) + 3000000);
      assert.equal(b.closingPaise, 1120000000 - b.depreciationPaise);
      // The next year opens with it, all at the full rate.
      assert.equal(year(2027, march).openingPaise, b.closingPaise);
      assert.equal(year(2027, march).depreciationPaise, shareOf(b.closingPaise, 1500));
    },
    { opening: 1000000000 },
  ));

test("The additional share counts where the block has it, and the half that is left comes in the next year", () =>
  fresh(
    () => {
      const { id } = bought(today, 40000000, { usedOn: "2026-11-20", billOn: "2026-11-10" });
      approved(today, id);
      assert.equal(year().additionalPaise, 4000000);
      assert.equal(year().depreciationPaise, 3000000 + 4000000);
      assert.equal(year(2027, march).additionalPaise, 4000000);
    },
    { block: { additionalBp: 2000 } },
  ));

test("A sale takes the money out of the block, a negative block shows the capital gain, an empty one the loss", () =>
  fresh(
    () => {
      const a = opened(today, { taxOpeningPaise: 20000000 }),
        b = opened(today, { name: "Second machine", taxOpeningPaise: 30000000 });
      approved(today, a);
      approved(today, b);
      confirm(today, "2026-11");
      assert.equal(year().unsplitPaise, 0);
      sell(today, a);
      approved(today, a);
      let x = year();
      assert.equal(x.moneyPaise, 30000000);
      assert.equal(x.depreciationPaise, shareOf(20000000, 1500));
      assert.equal(x.word, "OPEN");
      // The last machine goes for less than the block: a loss.
      db.exec("SAVEPOINT two");
      sell(today, b, { moneyPaise: 5000000 });
      approved(today, b);
      x = year();
      assert.deepEqual([x.word, x.lossPaise, x.gainPaise, x.depreciationPaise, x.closingPaise], ["EMPTY", 15000000, 0, 0, 0]);
      db.exec("ROLLBACK TO two;RELEASE two");
      // For more than the block: a gain, and no depreciation.
      sell(today, b, { moneyPaise: 50000000 });
      approved(today, b);
      x = year();
      assert.deepEqual([x.word, x.gainPaise, x.lossPaise, x.depreciationPaise, x.closingPaise], ["GAIN", 30000000, 0, 0, 0]);
    },
    { opening: 50000000 },
  ));

test("The register by block and by machine makes the figures of the page, and the rest of the block is named", () =>
  fresh(
    () => {
      const a = opened(today, { taxOpeningPaise: 20000000 });
      approved(today, a);
      const page = taxPage(today, actor(lakshmi)),
        [b] = page.blocks,
        blocks = registerSheet(today, actor(lakshmi), "fin-depreciation-register", { by: "block" }),
        machines = registerSheet(today, actor(lakshmi), "fin-depreciation-register", { by: "machine" });
      assert.equal(blocks.rows[0].closing, b.closingPaise);
      for (const k of ["opening", "depreciation", "closing"]) assert.equal(machines.totals[k], blocks.totals[k], k);
      assert.equal(b.rest.openingPaise, 30000000);
      assert.match(machines.notes, /tax adviser/);
      assert.equal(b.differencePaise, b.rows[0].bookPaise - b.rows[0].closingPaise);
      refuses(() => registerSheet(today, actor(lakshmi), "fin-depreciation-register", { by: "x" }), 422, /by block/);
    },
    { opening: 50000000 },
  ));

test("An opening value holds the years before it, and its rest loses its rate each year", () =>
  fresh(
    () => {
      // Used in the year before the opening value, with no part named for it.
      propose({ kind: "TAX_OPENING", key: "PM", values: { year: 2026, amountPaise: 50000000 } });
      const id = opened(today, { taxOpeningPaise: undefined, usedOn: "2025-05-01" });
      approved(today, id);
      assert.equal(year().openingPaise, 50000000);
      assert.equal(year().rows[0].known, false);
      assert.equal(blockYear(s(), "PM", 2025), null);
      const next = year(2027, march);
      assert.equal(next.openingPaise, 42500000);
      assert.equal(next.unsplitPaise, 42500000);
    },
    { block: { effectiveFrom: "2020-04-01" } },
  ));

test("A component moves with its asset, and never before its own first day", () =>
  fresh(() => {
    const id = opened(today);
    approved(today, id);
    const { id: part } = bought(today, 20000000, { name: "New engine", parentId: id, usedOn: "2026-12-10", billOn: "2026-12-05" }),
      move = (day) =>
        createPaper(today, actor(naveen), id, { kind: "MOVE", version: asset(id).version, day, toProjectId: bridge, reason: "The bridge needs it" }, key());
    confirm(today, "2026-11");
    refuses(() => move("2026-12-11"), 409, /component is not in use/);
    refuses(() => bought(today, 1000000, { projectId: bridge, parentId: id, usedOn: "2026-12-10" }), 422, /asset in use/);
    approved(today, part);
    refuses(() => move("2026-12-08"), 409, /in the books already/);
    move("2026-12-12");
    approved(today, id);
    assert.deepEqual([asset(id).project_id, asset(part).project_id], [bridge, bridge]);
    assert.equal(balanceOf(s(), "160011"), 0);
  }));

test("The accounts of a class stay while assets stand on them", () =>
  fresh(() => {
    const change = { kind: "ASSET_CLASS", key: "MACH", values: { effectiveFrom: "2026-12-01", assetAccount: "100002" } };
    opened(today);
    refuses(() => ask({ reason: "Other accounts", items: [change] }), 409, /Make a new class/);
  }));

test("A cost is found by the words of its bill", () =>
  fresh(() => {
    bill(1000000);
    const no = "APB/T/" + n,
      find = (q) => assetChoices(today, actor(naveen), { projectId: lake, q }).sources;
    assert.deepEqual(find(no.toLowerCase()).map((x) => x.sourceNo), [no]);
    assert.deepEqual(find("no such bill"), []);
  }));

test("A replay of a rule leaves the journal whose cost stands on an asset", () =>
  fresh(() => {
    const { id } = bought(today, 40000000),
      looked = () => planReplay(s(), "ap.expense.approved 2026-10-05 2026-10-05").looked,
      before = looked();
    bill(1000000);
    assert.equal(looked(), before + 1);
    act(today, lakshmi, paperOf(id).id, "reject");
    assert.equal(looked(), before + 2);
  }));

// ---------- the machine against its costs ----------
test("The return of a machine is what it earned less its wear, operator and repairs", () =>
  fresh(() => {
    const ex = machineOf(bridge, "EX-4"),
      id = opened(today, { projectId: bridge, machineId: ex.id });
    approved(today, id);
    chargeMachines(today, "CLS");
    run();
    confirm(today, "2026-11");
    const page = machineReturn(today, actor(lakshmi), { month: "2026-11" }),
      r = page.rows.find((x) => x.machine.code === ex.code),
      earned = -sum(all("SELECT l.credit_paise-l.debit_paise v FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id WHERE a.code='560013' AND l.machine_id=? AND j.posting_date BETWEEN '2026-11-01' AND '2026-11-30'", ex.id), (x) => -x.v);
    assert.equal(r.earnedPaise, earned);
    assert.ok(r.earnedPaise > 0);
    assert.equal(r.depreciationPaise, row("SELECT amount_paise v FROM fin_asset_wear WHERE asset_id=?", id).v);
    assert.equal(r.resultPaise, r.earnedPaise - r.depreciationPaise - r.operatorPaise - r.repairsPaise);
    assert.equal(r.returnBp, Math.round((r.resultPaise * 10000) / r.bookPaise));
    assert.deepEqual(page.openMonths, []);
    // October has no cost sheet: the machine stood, and nobody confirmed its wear.
    const two = machineReturn(today, actor(lakshmi), { from: "2026-10", to: "2026-11" });
    assert.deepEqual(two.openMonths, ["2026-10"]);
    assert.ok(two.rows.every((x) => Array.isArray(x.idle)));
    refuses(() => machineReturn(today, actor(lakshmi), { from: "2026-12", to: "2026-11" }), 422, /first and the last month/);
  }));

test("The person at the machine confirms it by its tag", () =>
  fresh(() => {
    const id = opened(today);
    approved(today, id);
    refuses(() => checkAsset(today, actor(naveen), id, { found: false }), 422, /where you looked/);
    checkAsset(today, actor(naveen), id, { found: true });
    refuses(() => checkAsset(today, actor("ramesh.p"), id, { found: true }), 403, /./);
    assert.equal(assetPage(today, actor(naveen), id).checks[0].by, "Naveen K");
  }));

test("The clock tells the Accounts Manager once, when a month is over", () =>
  fresh(() => {
    const id = opened(today);
    approved(today, id);
    db.exec("DELETE FROM ui_work_items WHERE id LIKE 'asset-month-%'");
    assert.equal(scheduledAssets(today), 1);
    assert.equal(scheduledAssets(today), 0);
    assert.equal(row("SELECT user_id FROM ui_work_items WHERE id='asset-month-2026-11'").user_id, actor(lakshmi).userId);
    confirm(today, "2026-11");
    assert.ok(row("SELECT completed_at FROM ui_work_items WHERE id='asset-month-2026-11'").completed_at);
  }));

test("The same request twice makes one asset, and a changed record is refused", () =>
  fresh(() => {
    const id = opened(today);
    approved(today, id);
    confirm(today, "2026-11");
    const version = asset(id).version;
    refuses(() => sell(today, id, { version: version - 1 }), 409, /Record changed/);
    refuses(() => createPaper(today, actor(naveen), id, { kind: "NEW", version, reason: "Not a paper here" }, key()), 422, /what happens/);
  }));

test("The demo has the figures of its prompt, and runs once", () =>
  inside(() => {
    const config = { mode: "test", demo: true };
    openBooks();
    seedAccountsPeople(db, { ...config, password: "Sample-CLS-Local-482" });
    assert.ok(seedAssets(db, config) > 0);
    assert.equal(seedAssets(db, config), 0);
    const r = assetRegister(today, actor(lakshmi)),
      named = (name) => r.rows.find((x) => x.name.includes(name));
    assert.equal(named("Tower crane").bookPaise, 1862000000);
    assert.equal(named("Excavator").bookPaise, 618000000);
    const pump = assetPage(today, actor(lakshmi), named("CP-0002").id).papers[0];
    assert.deepEqual([pump.moneyPaise, pump.bookPaise, pump.resultPaise], [65000000, 81240000, -16240000]);
    const [b] = r.blocks;
    assert.deepEqual([b.openingPaise, b.additionsPaise, b.shortPaise, b.moneyPaise], [18400000000, 960000000, 960000000, 65000000]);
    assert.equal(b.depreciationPaise, 2822250000);
    assert.ok(r.books.every((x) => x.equal));
    assert.equal(r.openRates, true);
    // The site accountant of Lakeview sees no asset of the bridge and no figure of the company.
    const site = assetRegister(today, actor("ramya.k"));
    assert.ok(site.rows.length && site.rows.every((x) => x.project === lake));
    assert.deepEqual([site.blocks.length, site.books.length], [0, 0]);
    refuses(() => assetPage(today, actor("ramya.k"), named("Excavator").id), 403, /Project/);
    refuses(() => taxPage(today, actor("ramya.k")), 403, /whole company/);
  }));

test("The register prints by block and by machine with nothing cut", async () => {
  for (const by of ["block", "machine"]) {
    const file = await registerFile(today, actor(lakshmi), { format: "pdf", by, view: undefined });
    assert.deepEqual(file.faults, [], by);
    assert.equal(file.bytes.subarray(0, 4).toString(), "%PDF");
  }
});

test("The routes ask for their right", async () => {
  const pm = await login("ramesh.p"),
    cfo = await login("suresh.b");
  for (const p of ["", "/machine-return", "/depreciation", "/tax", "/of-machine", "/choices", "/none"]) await pm("fin/assets" + p, "GET", undefined, 403);
  for (const p of ["", "/x/papers", "/x/checks", "/depreciation"]) await pm("fin/assets" + p, "POST", {}, 403);
  for (const p of ["", "/machine-return", "/depreciation", "/tax"]) assert.ok(await cfo("fin/assets" + p));
  await cfo("fin/assets/none", "GET", undefined, 404);
  await cfo("fin/assets", "POST", {}, 403);
});
