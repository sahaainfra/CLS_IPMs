import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { all, inside, key, moment, refuses, row } from "./helpers/receipts.js";
import { books, entry, linesOf, logRow, openBooks, queueRow, run, sent } from "./helpers/books.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { repost } from "../src/server/modules/fin/engine.js";
import { registerPeriodLock, reverseJournal } from "../src/server/modules/fin/journals.js";
import { chargeMachines } from "../src/server/modules/fin/centres/machines.js";
import {
  chargeConcrete,
  dieselChecks,
  machineBooks,
  payrollBooks,
  plantBooks,
  scheduledPayrollPlant,
  sendShares,
} from "../src/server/modules/fin/payrollPlant.js";
import { senderOf } from "../src/server/modules/fin/sender.js";
import { deployedOn } from "../src/server/modules/pay/deployment.js";
import { writeEntry } from "../src/server/modules/plant/entries.js";
import { previewRent } from "../src/server/modules/plant/rent.js";
import { needsWork, nameWork } from "../src/server/modules/plant/works.js";
import { withPlant } from "../src/server/modules/plant/index.js";
import { shareOut } from "../src/shared/shareOut.js";
// Payroll, machinery and the concrete plant: what each paper puts into the books,
// by project and work, and the page that compares it with the papers.
const deps = withPlant(withFinance(withBudget(moment("2026-12-18T05:10Z")))),
  january = withFinance(withBudget(moment("2027-01-02T05:10Z"))),
  lake = "LVR-A",
  bridge = "NH44-B",
  cfo = () => actor("suresh.b"),
  november = { month: "2026-11" },
  december = { month: "2026-12" };
let n = 0;
/** A row of the demo again, with some fields of its own. */
function copy(table, where, fields) {
  const old = row(`SELECT * FROM ${table} WHERE ${where} LIMIT 1`);
  assert.ok(old, table + " " + where);
  const r = { ...old, id: randomUUID(), ...fields };
  db.prepare(
    `INSERT INTO ${table}(${Object.keys(r).join()}) VALUES(${Object.keys(r).map(() => "?").join()})`,
  ).run(...Object.values(r));
  return r;
}
const journals = (id) =>
  all("SELECT * FROM fin_journals WHERE source_id=? ORDER BY number", id);
const sum = (rows, read) => rows.reduce((x, r) => x + read(r), 0);
// The books of every project are equal by themselves.
function equalByProject(journalId) {
  for (const [project, list] of Map.groupBy(linesOf(journalId), (l) => l.project_id))
    assert.equal(sum(list, (l) => l.debit_paise - l.credit_paise), 0, project);
}
/** An approved paper of Payroll with its event. */
function pay(kind, project, gross, details = {}, day = "2026-11-30") {
  n++;
  const deductions = details.deductionsPaise ?? 0,
    d = copy("pay_documents", "kind='runs' AND state='APPROVED'", {
      doc_no: "PAY-T" + n,
      kind,
      project_id: project,
      effective_on: day,
      details: JSON.stringify(details),
      amount_paise: gross - deductions,
      source_id: null,
    });
  const q = sent({ runs: "pay.run.approved", "wage-runs": "pay.wages.approved" }[kind], {
    projectId: project,
    docType: "PAY_" + kind.toUpperCase().replace("-", "_"),
    docId: d.id,
    docNo: d.doc_no,
    amountPaise: d.amount_paise,
    postingDate: day,
  });
  return { d, q };
}
const project = (page, id) => page.rows.find((r) => r.id === id),
  kindOf = (r, kind) => r.kinds.find((k) => k.kind === kind);

test("a whole is shared to the paisa, whatever the weights", () => {
  assert.deepEqual(shareOut(100, [1, 1, 1]), [33, 34, 33]);
  assert.deepEqual(shareOut(-100, [1, 1, 1]), [-33, -34, -33]);
  assert.deepEqual(shareOut(7, [0, 0]), [7, 0]);
  assert.equal(
    sum(shareOut(9007199254740991, [3, 999999999999, 7]), (x) => x),
    9007199254740991,
  );
});

// ---------- payroll ----------
test("a salary goes to the projects by the days of the person there, and each project stays equal", () =>
  inside(() => {
    openBooks();
    run();
    // The register of November: E1001 of Lakeview, 60 % there and 40 % on the bridge.
    const { d, q } = pay("runs", lake, 4800001, { employee: "E1001", deductionsPaise: 250000 });
    run();
    const id = queueRow(q.id).journal_id,
      lines = linesOf(id);
    assert.deepEqual(
      lines.filter((l) => l.account === "530001").map((l) => [l.project_id, l.debit_paise]),
      [[lake, 2880001], [bridge, 1920000]],
    );
    assert.deepEqual(
      lines.filter((l) => l.account === "160011").map((l) => [l.project_id, l.debit_paise - l.credit_paise]),
      [[lake, 1920000], [bridge, -1920000]],
    );
    equalByProject(id);
    const page = payrollBooks(deps, cfo(), november),
      own = project(page, lake),
      other = project(page, bridge);
    // Detail, line of the page and the books are one figure.
    const list = payrollBooks(deps, cfo(), { ...november, projectId: lake, kind: "SALARY" }).papers;
    assert.equal(sum(list.rows, (r) => r.paise), list.paise);
    assert.equal(list.paise, kindOf(own, "SALARY").approvedPaise);
    assert.equal(list.paise, kindOf(own, "SALARY").booksPaise);
    assert.equal(kindOf(own, "SALARY").word, "EQUAL");
    assert.ok(list.rows.find((r) => r.id === d.id).journal);
    assert.equal(other.fromOthersPaise, 1920000);
    // A correction: the journal is taken back, and the page says what is missing.
    reverseJournal(books(), id, { reason: "Wrong days" });
    const after = project(payrollBooks(deps, cfo(), november), lake);
    assert.equal(kindOf(after, "SALARY").word, "DIFFERENT");
    assert.equal(kindOf(after, "SALARY").approvedPaise - kindOf(after, "SALARY").booksPaise, 4800001);
    // The day before and the day after the month are not of it.
    pay("runs", lake, 100, { employee: "E1002" }, "2026-10-31");
    pay("runs", lake, 100, { employee: "E1002" }, "2026-12-01");
    assert.equal(
      kindOf(project(payrollBooks(deps, cfo(), november), lake), "SALARY").approvedPaise,
      list.paise,
    );
  }));

test("without a register the days present count, and nobody guesses that two people are one", () =>
  inside(() => {
    const s = books(),
      on = (code, project, day) =>
        copy("hr_attendance", "present=1", { person_code: code, project_id: project, work_day: day, present: 1 }),
      of = (code) => deployedOn(s, { code, projectId: lake, period: "2027-02" });
    assert.deepEqual(of("E1002"), [{ projectId: lake, weight: 1 }]);
    const { name } = row("SELECT name FROM hr_people WHERE id='CLS:LVR-A:E1002'");
    copy("hr_people", "id='CLS:LVR-A:E1002'", { id: "CLS:NH44-B:E1002", project_id: bridge });
    for (const day of ["01", "02", "03"]) on("E1002", lake, "2027-02-" + day);
    on("E1002", bridge, "2027-02-04");
    on("E1002", bridge, "2027-03-01");
    assert.deepEqual(
      of("E1002").map((r) => [r.projectId, r.weight]),
      [[lake, 3], [bridge, 1]],
    );
    // The same code with another name is another person.
    db.prepare("UPDATE hr_people SET name=? WHERE id='CLS:NH44-B:E1002'").run(name + " B");
    assert.deepEqual(of("E1002"), [{ projectId: lake, weight: 1 }]);
  }));

test("the wage run settles the daily labour: the labour is a cost once", () =>
  inside(() => {
    openBooks();
    run();
    sent("site.post.labour_cost", {
      projectId: bridge,
      amountPaise: 1700000,
      postingDate: "2026-11-20",
      wbsCode: "NH44-B.01",
      costCode: "LAB-OWN",
    });
    const cost = () =>
      row("SELECT coalesce(sum(l.debit_paise-l.credit_paise),0) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id AND a.kind='EXPENSE' JOIN fin_journals j ON j.id=l.journal_id WHERE j.module IN ('pay','site') AND l.project_id=?", bridge).n;
    const before = cost(),
      labour = () => project(payrollBooks(deps, cfo(), november), bridge).labour;
    run();
    assert.equal(cost() - before, 1700000);
    assert.deepEqual([labour().monthPaise, labour().openPaise, labour().word], [1700000, 1700000, "OPEN"]);
    const { q } = pay("wage-runs", bridge, 1700000, { worker: "W2019", deductionsPaise: 20000 });
    run();
    assert.deepEqual(entry(queueRow(q.id).journal_id), [
      ["240015", "Dr", 1700000],
      ["240003", "Cr", 1680000],
      ["240016", "Cr", 20000],
    ]);
    // No second cost.
    assert.equal(cost() - before, 1700000);
    assert.equal(labour().word, "SETTLED");
    pay("wage-runs", bridge, 5, { worker: "W2019" });
    run();
    assert.equal(labour().word, "ABOVE");
  }));

test("the employer share of an approved register enters once, by project, when its month has ended", () =>
  inside(() => {
    openBooks();
    run();
    const made = sendShares(deps, "CLS"),
      registers = all("SELECT r.id,r.period FROM pay_runs r JOIN wf_instances w ON w.doc_id=r.id AND w.doc_type=r.kind AND w.status='APPROVED'");
    assert.equal(made, registers.filter((r) => r.period < "2026-12").length);
    assert.equal(sendShares(deps, "CLS"), 0);
    run();
    const share = row("SELECT * FROM fin_payroll_shares WHERE number='SAL/LVR-A/2026-11'"),
      lines = row("SELECT sum(employer_pf) pf,sum(employer_esi) esi,sum(employer_other) other FROM pay_lines WHERE run_id=?", share.run_id),
      [j] = journals(share.id);
    assert.deepEqual([share.pf_paise, share.esi_paise, share.other_paise], [lines.pf, lines.esi, lines.other]);
    assert.equal(j.posting_date, "2026-11-30");
    equalByProject(j.id);
    const of = (code, side) =>
      sum(linesOf(j.id).filter((l) => l.account === code), (l) => l[side]);
    assert.equal(of("530003", "debit_paise"), share.amount_paise);
    assert.deepEqual(
      ["240004", "240005", "240013"].map((c) => of(c, "credit_paise")),
      [lines.pf, lines.esi, lines.other],
    );
    // 40 % of E1001 is the bridge's.
    assert.ok(linesOf(j.id).some((l) => l.account === "530003" && l.project_id === bridge));
    assert.equal(kindOf(project(payrollBooks(deps, cfo(), november), lake), "SHARE").word, "EQUAL");
    // December still runs: its register waits, and comes on 1 January.
    assert.equal(kindOf(project(payrollBooks(deps, cfo(), december), lake), "SHARE").word, "WAITS");
    assert.equal(sendShares(january, "CLS"), 4);
  }));

const option = (key, value) =>
  db
    .prepare("INSERT INTO fin_options(id,company_id,created_at,created_by,updated_at,updated_by,key,value) VALUES(?,?,?,?,?,?,?,?)")
    .run(randomUUID(), "CLS", "2026-12-01", "t", "2026-12-01", "t", key, JSON.stringify(value));
test("gratuity, leave and bonus are set aside by the option, and by the actuary only the bonus", () => {
  const november = (value) =>
    inside(() => {
      openBooks();
      option("fin.pay.provisions", value);
      sendShares(deps, "CLS");
      run();
      const share = row("SELECT * FROM fin_payroll_shares WHERE number='SAL/NH44-B/2026-11'"),
        gross = all("SELECT gross FROM pay_lines WHERE run_id=?", share.run_id),
        part = (bp) => sum(gross, (l) => Math.round((l.gross * bp) / 10000)),
        [j] = journals(share.id),
        at = (code) => sum(linesOf(j.id).filter((l) => l.account === code), (l) => l.debit_paise + l.credit_paise);
      const page = project(payrollBooks(deps, cfo(), { month: "2026-11" }), bridge);
      return {
        said: [share.gratuity_paise, share.leave_paise, share.bonus_paise],
        part,
        books: ["530005", "240019", "240020", "240021"].map(at),
        provision: kindOf(page, "PROVISION"),
      };
    });
  const simple = november({ provision: "SIMPLE", gratuityBp: 481, leaveBp: 400, bonusBp: 833 }),
    want = [481, 400, 833].map(simple.part);
  assert.deepEqual(simple.said, want);
  assert.deepEqual(simple.books, [sum(want, (x) => x), ...want]);
  assert.equal(simple.provision.word, "EQUAL");
  const actuary = november({ provision: "ACTUARIAL", gratuityBp: 481, leaveBp: 400, bonusBp: 833 });
  assert.deepEqual(actuary.said, [0, 0, want[2]]);
});

// ---------- machines ----------
test("an own machine is charged its hours by the rate, to the works of its shifts", () =>
  inside(() => {
    openBooks();
    run();
    const m = row("SELECT * FROM plant_machines WHERE code='EXC-00004'"),
      shift = (day, hours, wbs) => {
        const e = copy("plant_entries", "kind='logs' AND project_id='NH44-B'", {
          number: "LOG-P" + ++n,
          machine_id: m.id,
          day,
          opening_milli: 0,
          closing_milli: hours,
          available_milli: 24000,
        });
        copy("wf_instances", "doc_type='PLANT_LOG' AND status='APPROVED'", { doc_id: e.id, doc_no: e.number, project_id: bridge });
        copy("plant_shift_details", "1=1", { id: e.id, working_milli: hours, wbs_code: wbs, diesel_milli: 0, idle_diesel_milli: 0, slip: null });
      };
    db.prepare("UPDATE plant_actions SET hours_milli=186000 WHERE kind='owning-cost' AND machine_id=? AND day LIKE '2026-11%'").run(m.id);
    shift("2026-11-03", 12000, "NH44-B.01");
    shift("2026-11-04", 12000, "NH44-B.02");
    shift("2026-11-05", 7000, null);
    // The first day of the next month is not of this one.
    shift("2026-12-01", 9000, "NH44-B.02");
    chargeMachines(deps, "CLS");
    run();
    const line = machineBooks(deps, cfo(), november).own.find((r) => r.code === "EXC-00004");
    // 186 hours at ₹1,920.00, the rate of October.
    assert.equal(line.quantityMilli, 186000);
    assert.equal(line.revenuePaise, 186 * 192000);
    assert.equal(sum(line.works, (w) => w.paise), line.revenuePaise);
    assert.deepEqual(
      line.works.map((w) => w.wbs),
      ["NH44-B.01", "NH44-B.02", null],
    );
    assert.equal(line.works[0].paise, Math.round((186 * 192000 * 12) / 31));
    assert.equal(line.resultPaise, line.revenuePaise - line.costPaise);
    assert.equal(line.word, line.resultPaise < 0 ? "BELOW" : "COVERS");
  }));

const bills = { projectId: bridge, ...december },
  maker = () => actor("srinu.m");
// December of the piling rig: two certified shifts, one on the works of the demo.
const shiftsOfRig = () =>
  all("SELECT d.id FROM plant_shift_details d JOIN plant_entries e ON e.id=d.id WHERE e.machine_id='CLS:NH44-B:machine:PR-2' AND e.day LIKE '2026-12%' ORDER BY e.day");
const nameShift = (id, wbs) =>
  db.prepare("UPDATE plant_shift_details SET wbs_code=? WHERE id=?").run(wbs, id);
function approvedBill(id) {
  const flow = copy("wf_instances", "doc_type='PLANT_ACTION' AND status='APPROVED'", { doc_id: id, doc_no: "T", project_id: bridge });
  return flow.id;
}
const draft = (more = {}) => {
  const [q] = previewRent(deps, maker(), bills).rows;
  return {
    q,
    bill: writeEntry(deps, maker(), "hire-bill", { ...bills, agreementId: q.agreementId, ...more }, "create", key()),
  };
};
const hireSent = (id) => {
  const a = row("SELECT * FROM plant_actions WHERE id=?", id);
  return sent("plant.hire.approved", {
    projectId: a.project_id,
    docType: "PLANT_ACTION",
    docId: a.id,
    docNo: a.number,
    amountPaise: a.amount_paise,
    postingDate: a.through_on,
  });
};
test("a hire bill is booked once, to the works where the machine worked", () =>
  inside(() => {
    openBooks();
    run();
    const [first, second] = shiftsOfRig();
    nameShift(first.id, "NH44-B.01");
    nameShift(second.id, "NH44-B.02");
    const { q, bill } = draft();
    assert.equal(q.unplaced, false);
    approvedBill(bill.id);
    const sentRow = hireSent(bill.id);
    run();
    const j = queueRow(sentRow.id).journal_id,
      cost = linesOf(j).filter((l) => l.account === "560002");
    assert.deepEqual(cost.map((l) => [l.wbs_code, l.cost_code]), [["NH44-B.01", "PLT-HIRE"], ["NH44-B.02", "PLT-HIRE"]]);
    // By the rate of each day: ₹9,800.00 and ₹10,200.00.
    assert.deepEqual(cost.map((l) => l.debit_paise), shareOut(q.totalPaise, [980000, 1020000]));
    assert.equal(sum(linesOf(j).filter((l) => l.account === "230004"), (l) => l.credit_paise), q.totalPaise);
    const line = machineBooks(deps, cfo(), { ...december, projectId: bridge }).hired.find((h) => h.id === bill.id);
    assert.equal(line.booksPaise, q.totalPaise);
    assert.equal(line.works.length, 2);
    assert.equal(line.owner, "Kurnool Equipment Hire");
    assert.ok(line.journal);
  }));

test("a hire bill without a work is not sent, and an older one is named and posted again", () =>
  inside(() => {
    openBooks();
    run();
    for (const s of shiftsOfRig()) nameShift(s.id, null);
    const { q, bill } = draft();
    assert.equal(q.unplaced, true);
    const body = () => ({ ...bills, id: bill.id, version: row("SELECT version v FROM plant_actions WHERE id=?", bill.id).v });
    refuses(
      () => writeEntry(deps, maker(), "hire-bill", body(), "submit", key()),
      422,
      /Name the work/,
    );
    refuses(
      () => writeEntry(deps, maker(), "hire-bill", { ...body(), agreementId: q.agreementId, wbsCode: "LVR-A.01" }, "edit", key()),
      422,
      /this project/,
    );
    // One that was approved before the rule: the engine stops it and says why.
    approvedBill(bill.id);
    const paper = hireSent(bill.id);
    run();
    assert.equal(queueRow(paper.id).state, "FAILED");
    assert.deepEqual(
      [logRow(paper.id).reason, JSON.parse(logRow(paper.id).facts).dimension, logRow(paper.id).fixed_by],
      ["DIMENSION", "WBS", "plant"],
    );
    const named = { version: body().version, wbsCode: "NH44-B.01" };
    for (const who of ["ganesh.p", "venkat.s", "suresh.b"])
      refuses(() => nameWork(deps, actor(who), bill.id, named), 403, /denied/);
    refuses(() => nameWork(deps, maker(), bill.id, { ...named, version: 99 }), 409, /changed/);
    refuses(() => nameWork(deps, maker(), bill.id, { version: named.version }), 422, /Choose a work/);
    nameWork(deps, maker(), bill.id, named);
    assert.equal(repost(deps, actor("naveen.k"), logRow(paper.id).id).posted, true);
    assert.equal(queueRow(paper.id).state, "PICKED");
    const [cost] = linesOf(queueRow(paper.id).journal_id).filter((l) => l.account === "560002");
    assert.deepEqual([cost.wbs_code, cost.debit_paise], ["NH44-B.01", q.totalPaise]);
    // The books hold it now: the work stands.
    refuses(() => nameWork(deps, maker(), bill.id, { ...named, version: body().version }), 409, /already/);
    assert.equal(needsWork(books(), row("SELECT * FROM plant_actions WHERE id=?", bill.id)), false);
  }));

/** A slip of diesel of Stores for a machine. */
function slip(machineId, day, litres, value, wbs = "NH44-B.01") {
  const d = copy("inv_issue_slips", "kind='MACHINE' AND state='POSTED' AND project_id='NH44-B'", {
    reference: "ISS-T" + ++n,
    machine_id: machineId,
    day,
    posted_on: day,
    amount_paise: value,
  });
  return copy("inv_issues", "slip_id IS NOT NULL AND slip_id IN (SELECT id FROM inv_issue_slips WHERE kind='MACHINE')", {
    slip_id: d.id,
    day,
    quantity_milli: litres,
    returned_milli: 0,
    value_paise: value,
    wbs_code: wbs,
    event_id: randomUUID(),
  });
}
test("diesel of our store is taken back from the owner only where the terms say that he gives it", () =>
  inside(() => {
    openBooks();
    run();
    for (const s of shiftsOfRig()) nameShift(s.id, "NH44-B.01");
    const rig = "CLS:NH44-B:machine:PR-2",
      before = previewRent(deps, maker(), bills).rows[0].totalPaise;
    slip(rig, "2026-12-10", 50000, 447000);
    slip(rig, "2026-11-30", 50000, 447000);
    assert.equal(previewRent(deps, maker(), bills).rows[0].totalPaise, before);
    db.prepare("UPDATE plant_hire_terms SET fuel_included=1 WHERE id IN (SELECT id FROM plant_actions WHERE machine_id=?)").run(rig);
    const { q, bill } = draft();
    assert.deepEqual([q.dieselPaise, q.totalPaise], [447000, before - 447000]);
    approvedBill(bill.id);
    const paper = hireSent(bill.id);
    // A slip that comes after the approval never changes what the bill fixed.
    slip(rig, "2026-12-11", 10000, 90000, "NH44-B.02");
    run();
    const at = (code) =>
      sum(linesOf(queueRow(paper.id).journal_id).filter((l) => l.account === code), (l) => l.debit_paise - l.credit_paise);
    assert.deepEqual([at("560002"), at("560003"), at("230004")], [before, -447000, -(before - 447000)]);
  }));

test("diesel of the store against the machine log: 3 % is within, above it is shown", () =>
  inside(() => {
    const s = books(),
      m = row("SELECT * FROM plant_machines WHERE code='EXC-00004'"),
      check = () =>
        dieselChecks(s, [{ code: bridge }], { from: "2026-10-01", to: "2026-10-31" }).find((d) => d.id === m.id),
      log = (litres) => {
        const e = copy("plant_entries", "kind='logs' AND project_id='NH44-B'", { number: "LOG-D" + ++n, machine_id: m.id, day: "2026-10-31" });
        copy("wf_instances", "doc_type='PLANT_LOG' AND status='APPROVED'", { doc_id: e.id, doc_no: e.number, project_id: bridge });
        copy("plant_shift_details", "1=1", { id: e.id, diesel_milli: litres, idle_diesel_milli: 0 });
        return e.id;
      };
    assert.equal(check(), undefined);
    const given = slip(m.id, "2026-10-01", 1000000, 8940000);
    assert.equal(check().word, "NOT_LOGGED");
    const id = log(970000),
      now = (litres) => db.prepare("UPDATE plant_shift_details SET diesel_milli=? WHERE id=?").run(litres, id);
    assert.deepEqual([check().shareBp, check().word], [300, "WITHIN"]);
    now(969999);
    assert.equal(check().word, "DIFFERS");
    now(1030001);
    assert.equal(check().word, "DIFFERS");
    now(1000000);
    assert.equal(check().word, "EQUAL");
    // What came back to the store was not used.
    db.prepare("UPDATE inv_issues SET returned_milli=500000 WHERE id=?").run(given.id);
    assert.equal(check().word, "DIFFERS");
    option("fin.plant.diesel_diff_pct", { toleranceBp: 10000 });
    assert.equal(check().word, "WITHIN");
  }));

// ---------- the concrete plant ----------
const pourOfPier = "CLS:NH44-B:rmc_pours:PC-P7";
// The pour card of pier P7 names its work.
const nameWorkOfPour = (wbs = "NH44-B.01") =>
  copy("rmc_pours", "id='" + pourOfPier + "'", { id: "pour-" + ++n, number: "RMC-T" + n, source_code: "T" + n, source_work_item_id: copy("site_work_items", "1=1", { reference: "SW-T" + n, project_id: bridge, wbs_code: wbs }).id }).id;
const load = (pour, at, milli, more = {}) =>
  copy("rmc_tickets", "state='RECEIVED' AND accepted_milli>0 AND project_id='NH44-B'", {
    number: "DC-T" + ++n,
    source_code: "DC-T" + n,
    pour_id: pour,
    day: at.slice(0, 10),
    received_at: at,
    quantity_milli: milli,
    accepted_milli: milli,
    deleted_at: null,
    ...more,
  });
// The loads of the demo are of pier P7. These tests have their own.
const noLoads = () =>
  db.prepare("UPDATE rmc_tickets SET deleted_at='2026-12-01' WHERE state='RECEIVED'").run();
test("each received load is charged once to its work, at the cost of 1 m³ of the last closed month", () =>
  inside(() => {
    openBooks();
    run();
    noLoads();
    const page = () => plantBooks(deps, cfo(), december).rows.find((r) => r.project === bridge),
      free = load("no-such-pour", "2026-12-10T05:00:00.000Z", 1000, { pour_id: null }),
      pour = nameWorkOfPour(),
      good = load(pour, "2026-12-10T05:00:00.000Z", 3333),
      // 23:59 and 00:01 in India, on both sides of the month.
      late = load(pour, "2026-11-30T18:29:00.000Z", 1000),
      early = load(pour, "2026-11-30T18:31:00.000Z", 1000),
      other = load(pour, "2026-12-11T05:00:00.000Z", 1000, { grade: "M99" });
    assert.equal(chargeConcrete(deps, "CLS"), 2);
    assert.equal(chargeConcrete(deps, "CLS"), 0);
    const charge = (t) => row("SELECT * FROM fin_concrete_charges WHERE ticket_id=?", t.id);
    assert.equal(charge(free), undefined);
    // October of the plant is not closed, so the load of 30 November waits.
    assert.equal(charge(late), undefined);
    assert.equal(charge(early).day, "2026-12-01");
    assert.equal(charge(other), undefined);
    assert.deepEqual(
      [charge(good).rate_month, charge(good).rate_paise, charge(good).amount_paise],
      ["2026-11", 512000, 1706496],
    );
    run();
    const [j] = journals(charge(good).id);
    assert.deepEqual(entry(j.id), [["510001", "Dr", 1706496], ["560019", "Cr", 1706496]]);
    assert.deepEqual(
      linesOf(j.id).map((l) => [l.wbs_code, l.cost_code, l.profit_centre])[0],
      ["NH44-B.01", "MAT-RMC", bridge],
    );
    const p = page();
    assert.equal(p.chargedPaise, 1706496 + 512000);
    assert.equal(p.booksPaise, p.chargedPaise);
    assert.equal(p.booksWord, "EQUAL");
    assert.equal(p.poolPaise, sum(p.pool, (x) => x.paise));
    assert.equal(p.variancePaise, p.poolPaise - p.chargedPaise);
    assert.equal(p.word, "OPEN");
    assert.deepEqual(
      Object.fromEntries(p.waiting.map((w) => [w.reason, w.loads])),
      { WORK: 1, RATE: 1 },
    );
    assert.equal(p.deliveredMilli, 3333 + 1000 + 1000 + 1000);
  }));

test("a closed period takes no share and no load, and the page says so", () =>
  inside(() => {
    openBooks();
    run();
    noLoads();
    load(nameWorkOfPour(), "2026-12-10T05:00:00.000Z", 1000);
    const open = registerPeriodLock("TEST", (_s, p, day) =>
      p === bridge && day >= "2026-11-01" ? "Nov 2026" : null,
    );
    try {
      assert.equal(chargeConcrete(deps, "CLS"), 0);
      sendShares(deps, "CLS");
      assert.equal(row("SELECT count(*) n FROM fin_payroll_shares WHERE project_id=? AND month='2026-11'", bridge).n, 0);
      assert.ok(row("SELECT count(*) n FROM fin_payroll_shares WHERE project_id=? AND month='2026-11'", lake).n);
      const plant = plantBooks(deps, cfo(), december).rows.find((r) => r.project === bridge);
      assert.deepEqual(plant.waiting.map((w) => w.reason), ["PERIOD"]);
      assert.equal(kindOf(project(payrollBooks(deps, cfo(), november), bridge), "SHARE").word, "MISSING");
    } finally {
      open();
    }
    assert.equal(chargeConcrete(deps, "CLS"), 1);
  }));

test("a pour of two works shares its concrete, and the variance is the pool less the charges", () =>
  inside(() => {
    openBooks();
    run();
    noLoads();
    const pour = nameWorkOfPour();
    // The elements themselves are not of this test.
    db.exec("PRAGMA defer_foreign_keys=ON");
    for (const [wbs, milli] of [["NH44-B.01", 2000], ["NH44-B.02", 1000]])
      db.prepare(
        "INSERT INTO rmc_request_elements(id,company_id,project_id,created_at,created_by,updated_at,updated_by,pour_id,position,source_key,element_id,element_code,wbs_code,quantity_line_id,revision_id,quantity_milli) VALUES(?1,'CLS',?2,'t','t','t','t',?3,?5,?4,?4,?4,?4,?4,?4,?5)",
      ).run(randomUUID(), bridge, pour, wbs, milli);
    // A load of November at the cost of October, when October is closed.
    const nov = row("SELECT * FROM rmc_cost_periods WHERE project_id=? AND month='2026-11'", bridge),
      snapshot = JSON.parse(nov.snapshot);
    for (const r of snapshot.rows) r.ratePaise = 500001;
    copy("rmc_cost_periods", "id='" + nov.id + "'", { month: "2026-10", snapshot: JSON.stringify(snapshot) });
    const t = load(pour, "2026-11-12T05:00:00.000Z", 1000);
    assert.equal(chargeConcrete(deps, "CLS"), 1);
    const c = row("SELECT * FROM fin_concrete_charges WHERE ticket_id=?", t.id);
    assert.deepEqual(JSON.parse(c.works_json), [
      { wbs: "NH44-B.01", paise: 333334 },
      { wbs: "NH44-B.02", paise: 166667 },
    ]);
    run();
    const [j] = journals(c.id);
    assert.equal(linesOf(j.id).filter((l) => l.account === "510001").length, 2);
    const p = plantBooks(deps, cfo(), november).rows.find((r) => r.project === bridge);
    assert.deepEqual(
      [p.poolPaise, p.chargedPaise, p.variancePaise, p.word, p.closed],
      [614400000, 500001, 614400000 - 500001, "UNDER", true],
    );
    assert.equal(p.grades[0].chargedPaise, 500001);
    assert.equal(p.grades[0].costPaise, 512000);
  }));

// ---------- who sees what ----------
test("salaries show only with the salary right, the plant staff too, and each route refuses who has no right", async () => {
  const paths = ["payroll", "machines", "batching-plant"].map((p) => "fin/payroll-plant/" + p),
    lead = await login("suresh.b"),
    site = await login("harish.m");
  for (const path of paths) {
    await lead(path + "?month=2026-11");
    await site(path, "GET", undefined, 403);
    await lead(path + "?month=2026-13", "GET", undefined, 422);
    await lead(path + "?projectId=NONE", "GET", undefined, 403);
  }
  inside(() => {
    openBooks();
    scheduledPayrollPlant(deps);
    run();
    const full = cfo(),
      // The accountant reads the books and has no salary right.
      person = actor("naveen.k");
    const page = payrollBooks(deps, person, november),
      text = JSON.stringify(page);
    for (const r of page.rows) {
      assert.equal(r.salary, false);
      assert.equal(r.word, project(payrollBooks(deps, full, november), r.id).word);
    }
    assert.doesNotMatch(text, /"(approved|books|cost|fromOthers|month|open)Paise":-?\d/);
    refuses(() => payrollBooks(deps, person, { ...november, projectId: lake, kind: "SALARY" }), 403, /Salary/);
    const plant = plantBooks(deps, person, november).rows[0];
    assert.ok(!plant.pool.some((x) => x.part === "staff"));
    assert.equal(plant.poolPaise, sum(plant.pool, (x) => x.paise));
    assert.equal(plant.poolPaise, plantBooks(deps, full, november).rows[0].poolPaise);
  });
});

test("a paper whose approver has left is sent by the Project Manager", () =>
  inside(() => {
    const s = books();
    assert.equal(senderOf(s, "CLS:venkat.s", bridge).userId, "CLS:venkat.s");
    const other = senderOf(s, "nobody", bridge);
    assert.ok(other.userId);
    assert.notEqual(other.userId, "nobody");
  }));
