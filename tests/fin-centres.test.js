import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { all, inside, key, moment, refuses, row } from "./helpers/receipts.js";
import {
  books,
  entry,
  linesOf,
  logRow,
  openBooks,
  run,
  sent,
  system,
} from "./helpers/books.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import {
  costCentres,
  centreStatement,
  profitCentres,
} from "../src/server/modules/fin/centres/statement.js";
import {
  chargeMachines,
  costSheets,
} from "../src/server/modules/fin/centres/machines.js";
import { overheadRuns } from "../src/server/modules/fin/centres/overheads.js";
import {
  changeTransfer,
  clearing,
  createTransfer,
  listTransfers,
  transferChoices,
} from "../src/server/modules/fin/centres/transfers.js";
import { balanceOf } from "../src/server/modules/fin/journals.js";
import { runMonth } from "../src/server/modules/bud/overheads.js";
import { sharesOf } from "../src/server/modules/bud/views.js";
import {
  budgetScope,
  ledgerConfig,
  newDoc,
  submit,
  withBudget,
} from "../src/server/modules/bud/service.js";
import { workflow } from "../src/server/platform/workflow/service.js";
// The centres of the books: a project with its works, the own machines, the
// concrete plant and the head office. Figures are read from the journal and
// compared with it to the paisa.
const deps = withFinance(withBudget(moment("2026-12-18T05:10Z"))),
  lake = "LVR-A",
  bridge = "NH44-B",
  november = { from: "2026-11-01", to: "2026-11-30" };
const journals = (id) =>
  all(
    "SELECT id,number,posting_date day,project_id project FROM fin_journals WHERE source_id=? ORDER BY number",
    id,
  );
const taskOf = (who, docType, docId) =>
  workflow(deps).protocol(actor(who), { docType, docId }).taskId;
const act = (who, docType, docId, action = "approve") =>
  workflow(deps).transition(
    actor(who),
    taskOf(who, docType, docId),
    "act",
    { action, comment: "Checked the paper" },
    key(),
  );
// ---------- head office cost ----------
const g = () => budgetScope(deps, actor("kavitha.n"), lake);
function sharingRule(values) {
  const d = ledgerConfig(g(), "ALLOCATION", {
    reason: "How the head office cost is shared",
    ...values,
  });
  submit(g(), d, key());
  for (const who of ["ramesh.p", "lakshmi.v", "mahesh.r"])
    act(who, "BUD_POLICY", d.id);
  return d;
}
const inForce = () =>
  row(
    "SELECT * FROM bud_documents WHERE kind='ALLOCATION' AND state='APPROVED' ORDER BY updated_at DESC,rowid DESC LIMIT 1",
  );
function shareRun(amount, month = "2026-11", rule = inForce()) {
  const scope = budgetScope(deps, actor("kavitha.n"), "all", "bud.alloc.run"),
    at = runMonth(g(), rule, month),
    d = newDoc(
      g(),
      "RUN",
      { month: at, shares: sharesOf(scope, amount, JSON.parse(rule.payload), at) },
      amount,
      "Head office cost of the month",
      { parent: rule.id },
    );
  submit(g(), d, key());
  return d;
}
const approveRun = (d) => {
  for (const who of ["ramesh.p", "lakshmi.v", "mahesh.r", "suresh.b"])
    act(who, "BUD_POLICY", d.id);
};
test("the run of the prompt: ₹1,24,60,000.00 by the rule of the CFO, 63.00 % and 37.00 %, posted to the paisa", () =>
  inside(() => {
    openBooks();
    run();
    const d = sharingRule({
      method: "FIXED",
      weights: { [lake]: 6300, [bridge]: 3700 },
    });
    // Until the CFO has approved the rule, no run can use it.
    refuses(() => runMonth(g(), d, "2026-11"), 409, /newer sharing rule/);
    act("suresh.b", "BUD_POLICY", d.id);
    const paper = shareRun(1246000000);
    for (const who of ["ramesh.p", "lakshmi.v", "mahesh.r"])
      act(who, "BUD_POLICY", paper.id);
    assert.equal(
      all("SELECT 1 FROM core_posting_queue WHERE doc_id=?", paper.id).length,
      0,
    );
    act("suresh.b", "BUD_POLICY", paper.id);
    run();
    const made = journals(paper.id);
    assert.deepEqual(
      made.map((j) => [j.project, j.day, entry(j.id)]),
      [
        [lake, "2026-11-30", [["560021", "Dr", 784980000], ["560022", "Cr", 784980000]]],
        [bridge, "2026-11-30", [["560021", "Dr", 461020000], ["560022", "Cr", 461020000]]],
      ],
    );
    // The cost is in the project, and comes off the head office.
    assert.deepEqual(
      linesOf(made[0].id).map((l) => [l.project_id, l.profit_centre]),
      [[lake, lake], [null, "HO"]],
    );
    const page = overheadRuns(deps, actor("suresh.b")),
      shown = page.rows.find((r) => r.id === paper.id);
    assert.equal(shown.totalPaise, 1246000000);
    assert.equal(shown.month, "2026-11");
    assert.equal(shown.method, "FIXED");
    assert.deepEqual([shown.approval.name, shown.approval.role], ["Suresh B", "CFO"]);
    assert.deepEqual(
      shown.shares.map((x) => [x.project, x.paise, x.shareBp, x.journal]),
      [
        [lake, 784980000, 6300, made[0].number],
        [bridge, 461020000, 3700, made[1].number],
      ],
    );
    // The Project Manager sees one line of the own project and no whole.
    const mine = overheadRuns(deps, actor("ramesh.p")).rows.find(
      (r) => r.id === paper.id,
    );
    assert.equal(mine.totalPaise, null);
    assert.deepEqual(
      mine.shares.map((x) => [x.project, x.paise, x.shareBp]),
      [[lake, 784980000, null]],
    );
    const st = centreStatement(deps, actor("ramesh.p"), lake, november);
    assert.equal(st.sharePaise, 784980000);
    assert.equal(st.resultPaise, st.revenuePaise - st.costPaise - 784980000);
    const office = profitCentres(deps, actor("suresh.b"), november).office;
    assert.equal(office.sharePaise, -1246000000);
    // The same month is shared once.
    refuses(() => shareRun(100000), 409, /shared already/);
    refuses(() => shareRun(100000, "2026-12"), 422, /ended/);
  }));

test("the basis: contract value, turnover of the books, direct cost and months of work", () =>
  inside(() => {
    openBooks();
    run();
    const parts = (method, month) =>
      sharesOf(
        budgetScope(deps, actor("kavitha.n"), "all", "bud.alloc.run"),
        10000,
        { method },
        month,
      ).map((x) => x.amount);
    // ₹1,480 crore and ₹860 crore.
    assert.deepEqual(parts("REVENUE", "2026-11"), [6325, 3675]);
    // One month has one share for each project that works in it.
    assert.deepEqual(parts("MONTHS", "2026-11"), [5000, 5000]);
    db.prepare("UPDATE proj_projects SET start_date='2026-12-01' WHERE code=?").run(
      bridge,
    );
    assert.deepEqual(parts("MONTHS", "2026-11"), [10000, 0]);
    // Turnover: the certified work in the books from April to the month.
    const turnover = [lake, bridge].map(
        (code) =>
          row(
            "SELECT coalesce(sum(l.credit_paise-l.debit_paise),0) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE a.kind='INCOME' AND l.project_id=?",
            code,
          ).n,
      ),
      whole = turnover[0] + turnover[1];
    assert.ok(turnover[0] > 0 && turnover[1] > 0);
    const [first] = parts("TURNOVER", "2026-12");
    assert.equal(first, Math.round((turnover[0] * 10000) / whole));
    refuses(() => parts("TURNOVER", "2026-04"), 422, /positive basis/);
  }));

test("with the option off the books take no share", () =>
  inside(() => {
    openBooks();
    run();
    db.prepare(
      "INSERT INTO fin_options(id,company_id,project_id,created_at,created_by,updated_at,updated_by,key,value) VALUES('off','CLS',?,'t','t','t','t','fin.opt.cost_centre_ho','{\"on\":false}')",
    ).run(bridge);
    const d = shareRun(100000000);
    approveRun(d);
    assert.deepEqual(
      all("SELECT project_id FROM core_posting_queue WHERE doc_id=?", d.id).map(
        (r) => r.project_id,
      ),
      [lake],
    );
  }));

// ---------- where a line belongs ----------
test("a cost of a project without its work or its cost code is refused", () =>
  inside(() => {
    openBooks();
    const issue = (more) =>
      sent("rmc.delivery.accepted", {
        docId: randomUUID(),
        amountPaise: 500000,
        ...more,
      });
    const bare = issue({}),
      half = issue({ wbsCode: "LVR-A.03.001" }),
      whole = issue({ wbsCode: "LVR-A.03.001", costCode: "MAT-OTH" });
    run();
    assert.deepEqual(
      [bare, half].map((q) => {
        const { reason, facts } = logRow(q.id);
        return [reason, JSON.parse(facts).dimension];
      }),
      [
        ["DIMENSION", "WBS"],
        ["DIMENSION", "COST_CODE"],
      ],
    );
    const [works, plant] = linesOf(logRow(whole.id).journal_id);
    assert.equal(works.profit_centre, lake);
    assert.equal(works.cost_centre, lake);
    // The concrete is charged to the works, and the plant earned it.
    assert.equal(plant.profit_centre, "RMC." + lake);
  }));

test("a line of the head office carries no project, and every cost has one centre", () =>
  inside(() => {
    openBooks();
    run();
    const lines = all(
      "SELECT l.*,a.code,a.kind FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id",
    );
    for (const l of lines)
      assert.equal(
        !!l.profit_centre,
        ["INCOME", "EXPENSE"].includes(l.kind),
        l.code,
      );
    for (const l of lines.filter((x) => x.code === "560005")) {
      assert.equal(l.project_id, null);
      assert.equal(l.profit_centre, "HO");
      assert.equal(l.cost_centre, "HO." + l.department);
    }
  }));

// ---------- the statement ----------
const booked = (code, sign, kind, { from, to }) =>
  row(
    `SELECT coalesce(sum(l.debit_paise-l.credit_paise),0) n FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id WHERE l.profit_centre=? AND a.kind=? AND j.posting_date BETWEEN ? AND ?`,
    code,
    kind,
    from,
    to,
  ).n * sign;
test("the statement equals the books to the paisa, and the budget beside it is that of Step 12", () =>
  inside(() => {
    openBooks();
    run();
    const year = { from: "2026-04-01", to: "2026-12-31" };
    for (const code of [lake, bridge]) {
      const st = centreStatement(deps, actor("suresh.b"), code, year);
      assert.equal(st.revenuePaise, booked(code, -1, "INCOME", year));
      assert.equal(st.costPaise + st.sharePaise, booked(code, 1, "EXPENSE", year));
      assert.equal(
        st.costs.reduce((n, r) => n + r.paise, 0),
        st.costPaise,
      );
      assert.equal(
        st.revenue.reduce((n, r) => n + r.paise, 0),
        st.revenuePaise,
      );
      assert.equal(st.marginBp, Math.round((st.resultPaise * 10000) / st.revenuePaise));
      // The profit centres show the same figures.
      const line = profitCentres(deps, actor("suresh.b"), year).projects.find(
        (r) => r.id === code,
      );
      for (const k of ["revenuePaise", "costPaise", "sharePaise", "resultPaise"])
        assert.equal(line[k], st[k]);
    }
    const st = centreStatement(deps, actor("suresh.b"), lake, year),
      material = st.costs.find((r) => r.code === "MAT-OTH");
    assert.equal(material.budgetPaise, 64800000000);
    assert.equal(
      material.balancePaise,
      material.budgetPaise - material.committedPaise - material.actualPaise,
    );
    assert.equal(
      material.variancePaise,
      material.budgetPaise - material.actualPaise,
    );
    // The project budgets its share of the head office.
    assert.equal(st.shareBudgetPaise, 1440000000);
    assert.ok(!st.costs.some((r) => r.code === "HOH-ADMIN"));
    // A day more or less moves a paper from one month to the other, never both.
    const parts = ["2026-04-01/2026-11-30", "2026-12-01/2026-12-31"].map((x) => {
      const [from, to] = x.split("/");
      return centreStatement(deps, actor("suresh.b"), lake, { from, to }).resultPaise;
    });
    assert.equal(parts[0] + parts[1], st.resultPaise);
  }));

test("salaries stay in the total and are no line of their own for a person without the right", () =>
  inside(() => {
    openBooks();
    run();
    const cfo = centreStatement(deps, actor("suresh.b"), lake, november),
      // The Project Controls Manager has no right to salaries.
      control = centreStatement(deps, actor("sravani.t"), lake, november);
    assert.equal(cfo.costPaise, control.costPaise);
    assert.match(JSON.stringify(cfo), /Salaries/);
    const pay = all(
      "SELECT 1 FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id WHERE j.module='pay' AND l.profit_centre=?",
      lake,
    );
    assert.ok(pay.length);
    assert.doesNotMatch(JSON.stringify(control), /Salaries|530001/);
  }));

test("the tree adds up: works to the project, cost codes to the work", () =>
  inside(() => {
    openBooks();
    run();
    const page = costCentres(deps, actor("suresh.b"), { month: "2026-12" });
    assert.deepEqual(
      page.rows.map((r) => r.id),
      [lake, bridge],
    );
    for (const p of page.rows) {
      for (const k of ["monthPaise", "budgetPaise", "usedPaise", "variancePaise"])
        assert.equal(
          p.works.reduce((n, w) => n + w[k], 0),
          p[k],
          p.id + " " + k,
        );
      assert.equal(
        p.monthPaise,
        booked(p.id, 1, "EXPENSE", { from: "2026-12-01", to: "2026-12-31" }),
      );
      assert.ok(p.monthBudgetPaise > 0);
      for (const w of p.works.filter((x) => x.code))
        assert.equal(
          w.codes.reduce((n, c) => n + c.monthPaise, 0),
          w.monthPaise,
        );
    }
    const names = page.office.map((r) => r.name);
    assert.ok(names.includes("Accounts") && names.includes("Tendering"));
    // Two crore forty lakh a year, an even twelfth a month, April to December.
    const accounts = page.office.find((r) => r.name === "Accounts");
    assert.equal(accounts.monthBudgetPaise, 200000000);
    assert.equal(accounts.budgetPaise, 1800000000);
    // The Project Manager sees the own project, and no head office.
    const own = costCentres(deps, actor("ramesh.p"), {});
    assert.deepEqual(
      own.rows.map((r) => r.id),
      [lake],
    );
    assert.equal(own.office, null);
  }));

// ---------- own machines ----------
const excavator = () =>
  row("SELECT * FROM plant_machines WHERE code='EXC-00004'");
test("an own machine earns its hours at the rate of the month before, once", () =>
  inside(() => {
    openBooks();
    run();
    // 186 hours of the excavator on NH-44 in November, as in the prompt.
    const m = excavator(),
      sheet = costSheets(books(), { machineId: m.id }).find(
        (r) => r.month === "2026-11",
      );
    db.prepare("UPDATE plant_actions SET hours_milli=186000 WHERE id=?").run(sheet.id);
    assert.ok(chargeMachines(deps, "CLS") > 0);
    assert.equal(chargeMachines(deps, "CLS"), 0);
    run();
    const charge = row(
      "SELECT * FROM fin_machine_charges WHERE machine_id=? AND month='2026-11'",
      m.id,
    );
    // October: ₹1,20,000 + ₹40,000 + ₹32,000 for 100 hours, without diesel.
    assert.deepEqual(
      [charge.quantity_milli, charge.rate_paise, charge.amount_paise],
      [186000, 192000, 35712000],
    );
    const [j] = journals(charge.id);
    assert.equal(j.day, "2026-11-30");
    assert.deepEqual(entry(j.id), [
      ["560012", "Dr", 35712000],
      ["560013", "Cr", 35712000],
    ]);
    assert.deepEqual(
      linesOf(j.id).map((l) => l.profit_centre),
      [bridge, "EQ.EXC-00004"],
    );
    const line = profitCentres(deps, actor("suresh.b"), november).machines.find(
      (r) => r.code === "EXC-00004",
    );
    // Its own cost of November: ₹1,20,000 + ₹40,000 + ₹36,000.
    assert.deepEqual(
      [line.quantityMilli, line.revenuePaise, line.costPaise, line.resultPaise],
      [186000, 35712000, 19600000, 16112000],
    );
    const st = centreStatement(deps, actor("venkat.s"), "EQ.EXC-00004", november);
    assert.equal(st.resultPaise, 16112000);
    assert.deepEqual(
      st.months.map((r) => [r.number, r.chargedPaise, r.costPaise]),
      [[sheet.number, 35712000, 19600000]],
    );
    // The first month has no rate before it: it waits and nobody guesses.
    assert.equal(
      row("SELECT count(*) n FROM fin_machine_charges WHERE month='2026-09'").n,
      0,
    );
    // The month that still runs is not charged.
    assert.equal(
      row("SELECT count(*) n FROM fin_machine_charges WHERE month>='2026-12'").n,
      0,
    );
    // Over the year only the charged months count, with their cost: October
    // earned by the rate of September, and September itself waits.
    const year = profitCentres(deps, actor("suresh.b"), {
      from: "2026-04-01",
      to: "2026-12-18",
    }).machines.find((r) => r.code === "EXC-00004");
    assert.deepEqual(
      [year.revenuePaise, year.costPaise, year.open],
      [18800000 + 35712000, 19200000 + 19600000, 2],
    );
    // The project carries the charge as the cost of its own machinery.
    const cost = centreStatement(deps, actor("suresh.b"), bridge, november).costs;
    assert.ok(cost.find((r) => r.code === "PLT-OWN").paise >= 35712000);
  }));

test("a repair of an own machine is a cost of the machine, and of the project with the option off", () =>
  inside(() => {
    openBooks();
    run();
    const [l] = all(
      "SELECT l.* FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE a.code='560006' AND l.machine_id IS NOT NULL",
    );
    const m = row("SELECT * FROM plant_machines WHERE id=?", l.machine_id);
    assert.equal(l.profit_centre, m.hired ? l.project_id : "EQ." + m.code);
  }));

// ---------- between the projects ----------
const body = (more = {}) => ({
  projectId: lake,
  toProjectId: bridge,
  kind: "STAFF",
  month: "2026-11",
  person: "Two site engineers",
  wbsCode: "LVR-A.01",
  toWbsCode: "NH44-B.04.001",
  costCode: "SOH-STAFF",
  amountPaise: 9000000,
  reason: "Worked on the bridge for the month",
  ...more,
});
const move = (more, who = "naveen.k", id = key()) =>
  createTransfer(deps, actor(who), body(more), id);
test("staff shared for a month: one journal, both projects, and the clearing comes to zero", () =>
  inside(() => {
    openBooks();
    run();
    const t = move();
    assert.match(t.number, /^IPT\/26-27\/0001$/);
    act("lakshmi.v", "FIN_CENTRE_TRANSFER", t.id);
    assert.equal(journals(t.id).length, 0);
    act("suresh.b", "FIN_CENTRE_TRANSFER", t.id);
    run();
    const [j] = journals(t.id);
    assert.equal(j.day, "2026-11-30");
    assert.deepEqual(
      linesOf(j.id).map((l) => [
        l.account,
        l.project_id,
        l.wbs_code,
        l.debit_paise - l.credit_paise,
        l.profit_centre,
      ]),
      [
        ["160011", lake, "LVR-A.01", 9000000, null],
        ["560023", lake, "LVR-A.01", -9000000, lake],
        ["560023", bridge, "NH44-B.04.001", 9000000, bridge],
        ["160011", bridge, "NH44-B.04.001", -9000000, null],
      ],
    );
    for (const day of ["2026-11-30", "2026-12-31"])
      assert.deepEqual(clearing(books(), day), {
        day,
        account: "160011",
        paise: 0,
        clear: true,
      });
    // Each project has its side.
    assert.equal(balanceOf(books(), "160011", { to: "2026-11-30", projectId: lake }), 9000000);
    const page = listTransfers(deps, actor("suresh.b"), { month: "2026-11" });
    assert.equal(page.clearing.clear, true);
    assert.equal(page.rows.find((r) => r.id === t.id).journal, j.number);
    // Both Project Managers see it. Neither sees the clearing of the company.
    for (const who of ["ramesh.p", "venkat.s"]) {
      const own = listTransfers(deps, actor(who), {});
      assert.equal(own.clearing, null);
      assert.ok(own.rows.some((r) => r.id === t.id));
      assert.equal(own.canCreate, false);
    }
  }));

test("half a transfer leaves the clearing open, and the page says so", () =>
  inside(() => {
    openBooks();
    run();
    assert.equal(clearing(books(), "2026-12-31").clear, true);
    const [j] = all(
      "SELECT l.id FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE a.code='160011' AND l.credit_paise>0 LIMIT 1",
    );
    db.exec("DROP TRIGGER fin_journal_lines_no_delete");
    db.prepare("DELETE FROM fin_journal_lines WHERE id=?").run(j.id);
    const left = clearing(books(), "2026-12-31");
    assert.equal(left.clear, false);
    assert.ok(left.paise > 0);
  }));

test("a transfer is checked, belongs to both projects and is never approved by its maker", () =>
  inside(() => {
    openBooks();
    refuses(() => move({ toProjectId: lake }), 422, /two different/);
    refuses(() => move({ amountPaise: 0 }), 422, /amount/);
    refuses(() => move({ amountPaise: 10.5 }), 422, /amount/);
    refuses(() => move({ month: "2027-01" }), 422, /month/);
    refuses(() => move({ costCode: "HOH-ADMIN" }), 422, /cost code/);
    refuses(() => move({ wbsCode: "NH44-B.04.001" }), 422, /approved budget/);
    refuses(() => move({ toWbsCode: "" }), 422, /work on both/);
    refuses(() => move({ kind: "MACHINE", person: undefined }), 422, /machine/);
    refuses(() => move({ kind: "OTHER" }), 422, /moved/);
    refuses(() => move({ reason: "short" }), 422, /10 letters/);
    refuses(() => move({}, "ramesh.p"), 403, /denied/);
    refuses(() => transferChoices(deps, actor("ramesh.p")), 403, /denied/);
    // The Accounts Manager's own paper goes to the CFO alone.
    const own = move({}, "lakshmi.v");
    refuses(() => act("lakshmi.v", "FIN_CENTRE_TRANSFER", own.id), 403, /maker/i);
    act("suresh.b", "FIN_CENTRE_TRANSFER", own.id);
    assert.equal(
      row("SELECT state FROM fin_centre_transfers WHERE id=?", own.id).state,
      "APPROVED",
    );
    // Sent back, corrected and sent again.
    const t = move();
    act("lakshmi.v", "FIN_CENTRE_TRANSFER", t.id, "return");
    const now = row("SELECT * FROM fin_centre_transfers WHERE id=?", t.id);
    assert.equal(now.state, "RETURNED");
    refuses(
      () => changeTransfer(deps, actor("naveen.k"), t.id, body({ version: 1 }), key()),
      409,
      /changed/,
    );
    changeTransfer(
      deps,
      actor("naveen.k"),
      t.id,
      body({ version: now.version, amountPaise: 8000000 }),
      key(),
    );
    act("lakshmi.v", "FIN_CENTRE_TRANSFER", t.id);
    act("suresh.b", "FIN_CENTRE_TRANSFER", t.id);
    assert.equal(
      row("SELECT amount_paise n FROM core_posting_queue WHERE doc_id=?", t.id).n,
      8000000,
    );
    // The machine of one of the two projects.
    const m = move({
      kind: "MACHINE",
      machineId: excavator().id,
      person: undefined,
      costCode: "PLT-OWN",
    });
    assert.equal(m.what, "Excavator EX-4");
  }));

// ---------- who sees what ----------
test("the routes answer by right and by project", async () => {
  const cfo = await login("suresh.b"),
    pm = await login("ramesh.p"),
    engineer = await login("kiran.j"),
    naveen = await login("naveen.k");
  for (const path of [
    "fin/cost-centres",
    "fin/profit-centres",
    "fin/centres/LVR-A/statement",
    "fin/overheads/runs",
    "fin/centre-transfers",
  ]) {
    await cfo(path);
    await pm(path);
    await engineer(path, "GET", undefined, 403);
  }
  assert.equal((await cfo("fin/cost-centres?projectId=NH44-B")).rows.length, 1);
  for (const path of [
    "fin/cost-centres?projectId=NH44-B",
    "fin/profit-centres?projectId=NH44-B",
    "fin/centres/NH44-B/statement",
    "fin/centres/RMC.NH44-B/statement",
    "fin/centres/EQ.EXC-00004/statement",
    "fin/centres/HO/statement",
    "fin/centres/HO.Accounts/statement",
    "fin/overheads/runs?projectId=NH44-B",
    "fin/centre-transfers?projectId=NH44-B",
    "fin/centre-transfers/choices",
  ])
    await pm(path, "GET", undefined, 403);
  await cfo("fin/centres/HO/statement");
  await cfo("fin/centres/HO.Accounts/statement?from=2026-04-01&to=2026-12-31");
  await cfo("fin/centres/NOPE/statement", "GET", undefined, 404);
  await cfo("fin/centres/EQ.NOPE/statement", "GET", undefined, 404);
  await cfo("fin/profit-centres?from=2026-12-31&to=2026-12-01", "GET", undefined, 422);
  await cfo("fin/cost-centres?month=2026-13", "GET", undefined, 422);
  await pm("fin/centre-transfers", "POST", body(), 403);
  // A request that comes twice makes one paper.
  const id = randomUUID(),
    first = await naveen("fin/centre-transfers", "POST", body(), 201, id),
    again = await naveen("fin/centre-transfers", "POST", body(), 201, id);
  assert.equal(first.id, again.id);
  assert.equal(
    row("SELECT count(*) n FROM fin_centre_transfers WHERE id=?", first.id).n,
    1,
  );
});
