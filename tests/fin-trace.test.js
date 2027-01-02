import assert from "node:assert/strict";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import {
  all,
  awaited,
  inside,
  itemRow,
  moment,
  order,
  refuses,
  row,
  submit,
  decide as approveAs,
  vendorId,
} from "./helpers/receipts.js";
import { books, now, openBooks, run } from "./helpers/books.js";
import { subcontractRows } from "./helpers/subcontractRows.js";
import { oneOrder } from "../src/server/modules/proc/orders.js";
import { reverseJournal } from "../src/server/modules/fin/journals.js";
import {
  completeLinks,
  documentOf,
} from "../src/server/modules/fin/documents.js";
import {
  docBar,
  stateOf,
  stepsOf,
  trace,
} from "../src/server/modules/fin/trace.js";
import { drill } from "../src/server/modules/fin/drill.js";
import { auditTrail } from "../src/server/modules/fin/auditTrail.js";
import { postingEvents } from "../src/server/modules/fin/posting/all.js";
import { accountOptions } from "../src/shared/finOptions.js";
import { deviceOf, verifyAudit } from "../src/server/platform/audit/index.js";
const signedIn = new Map(),
  as = async (who) => {
    if (!signedIn.has(who)) signedIn.set(who, await login(who));
    return signedIn.get(who);
  };
const lakshmi = () => actor("lakshmi.v"),
  director = () => actor("ravi.s"),
  idOf = (table, reference) =>
    row(`SELECT id FROM ${table} WHERE reference=?`, reference).id,
  step = (x, name) => x.steps.find((r) => r.step === name),
  of = (type, id, who = lakshmi()) => trace(now, who, type, id);

test("an order shows its receipts, their journals and what is open to the paisa", () =>
  inside(() => {
    openBooks();
    run();
    const id = idOf("proc_orders", "PO-0398"),
      x = of("PROC_ORDER", id),
      received = row(
        "SELECT sum(amount_paise) n FROM inv_grns WHERE order_id=? AND state='POSTED'",
        id,
      ).n;
    assert.equal(x.chain, "PURCHASE");
    assert.equal(x.paper.party, "Sai Krishna Aggregates");
    assert.deepEqual(
      [x.paper.no, x.paper.amountPaise, x.paper.approvedBy.name],
      ["PO-0398", 162400000, "Lakshmi V"],
    );
    assert.deepEqual(
      x.steps.map((s) => s.step),
      ["ORDER", "RECEIPT", "ACCOUNTS_BILL", "PAYMENT", "BANK"],
    );
    assert.deepEqual(
      step(x, "RECEIPT").papers.map((p) => [p.no, p.state, p.amountPaise]),
      [
        ["GRN-0001", "DONE", 40600000],
        ["GRN-0002", "DONE", 40049000],
        ["GRN-0003", "DRAFT", 0],
      ],
    );
    assert.equal(received, 80649000);
    // Not received yet, and received without an invoice.
    assert.deepEqual(x.open, [
      { step: "RECEIPT", openPaise: 162400000 - received, due: null },
      { step: "ACCOUNTS_BILL", openPaise: received, due: null },
    ]);
    assert.equal(step(x, "BANK").state, "NOT_YET");
    // The journals are those of the receipts, each equal on both sides.
    assert.equal(x.journals.length, 2);
    for (const j of x.journals) {
      const sum = (k) => j.lines.reduce((n, l) => n + l[k], 0);
      assert.equal(sum("debitPaise"), j.debitPaise);
      assert.equal(sum("creditPaise"), j.debitPaise);
      assert.ok(j.lines.every((l) => l.account && l.project === "LVR-A"));
    }
    // The document opens its journal, and the journal opens the same document.
    const grn = of("INV_GRN", idOf("inv_grns", "GRN-0002")),
      journal = grn.journals[0];
    assert.equal(grn.paper.posted.state, "POSTED");
    assert.equal(grn.paper.posted.journals[0].id, journal.id);
    assert.equal(journal.debitPaise, 40049000);
    assert.deepEqual(
      [step(grn, "ORDER").papers[0].no, step(grn, "RECEIPT").papers.length],
      ["PO-0398", 1],
    );
    const back = of("FIN_JOURNAL", journal.id);
    assert.deepEqual(
      [back.paper.id, back.journalId],
      [grn.paper.id, journal.id],
    );
    // The line on a page of Stores.
    const bar = docBar(now, lakshmi(), "INV_GRN", grn.paper.id);
    assert.equal(bar.posted.journals[0].number, journal.number);
    assert.deepEqual(
      [bar.previous.map((p) => p.no), bar.next, bar.open[0].openPaise],
      [["PO-0398"], [], 40049000],
    );
  }));

test("the chain of an order reaches the bank, and a hidden paper gives nothing away", () => {
  const paper = (key, step, amount, more = {}) => ({
      key,
      step,
      amount,
      state: "DONE",
      visible: true,
      priced: true,
      settled: 0,
      due: null,
      ...more,
    }),
    steps = ["ORDER", "RECEIPT", "INVOICE", "ACCOUNTS_BILL", "PAYMENT", "BANK"],
    of = (papers, links, at = 0) =>
      stepsOf({ steps, papers, links, at, built: new Set(steps) }).map((s) => [
        s.state,
        s.openPaise,
      ]),
    link = (from, to, amount, whole = false) => ({ from, to, amount, whole }),
    // The case of the prompt: a receipt of 10,00,000, its invoice of 9,80,000 and
    // a payment of 9,60,400 with TDS of 19,600.
    chain = [
      paper("po", "ORDER", 100000000),
      paper("grn", "RECEIPT", 100000000),
      paper("inv", "INVOICE", 98000000),
      paper("bill", "ACCOUNTS_BILL", 98000000),
      paper("pay", "PAYMENT", 96040000),
      paper("bank", "BANK", 96040000),
    ],
    links = [
      link("po", "grn", 100000000),
      link("grn", "inv", 98000000, true),
      link("inv", "bill", 98000000),
      link("bill", "pay", 96040000 + 1960000),
      link("pay", "bank", 96040000),
    ];
  assert.ok(
    of(chain, links).every(([state, open]) => state === "DONE" && !open),
  );
  // One paisa less is one paisa open, at its own step.
  const less = links.map((l) =>
    l.to === "pay" ? { ...l, amount: l.amount - 1 } : l,
  );
  assert.deepEqual(of(chain, less)[4], ["OPEN", 1]);
  // A payment that waits for its approval has paid nothing.
  const waits = chain.map((p) =>
    p.key === "pay" ? { ...p, state: "WAITING", due: null } : p,
  );
  waits[3].due = "2026-12-26";
  assert.deepEqual(of(waits, links)[4], ["OPEN", 98000000]);
  assert.deepEqual(of(waits.slice(0, 5), links.slice(0, 4))[5], [
    "NOT_YET",
    null,
  ]);
  // Without the right to one paper, what it takes is not told.
  const hidden = chain.map((p) =>
    p.key === "inv" ? { ...p, visible: false } : p,
  );
  assert.deepEqual(of(hidden, links).slice(2, 4), [
    ["HIDDEN", null],
    ["DONE", null],
  ]);
  const unpriced = chain.map((p) =>
    p.key === "bill" ? { ...p, priced: false } : p,
  );
  assert.deepEqual(of(unpriced, less)[4], ["DONE", null]);
});

test("a client bill shows its certificate, its receipts and the day the money is due", () => {
  const x = of("BILL_CLIENT_BILL", idOf("bill_bills", "LVR-A/RA-17"));
  assert.deepEqual(
    x.steps.map((s) => s.step),
    ["MEASURE", "BILL", "CERTIFICATE", "TAX_INVOICE", "COLLECTION", "BANK"],
  );
  assert.deepEqual(x.open, [
    { step: "COLLECTION", openPaise: 4086000000, due: "2026-12-29" },
  ]);
  // The tax invoice stands between them and takes nothing of what is open (ERP-139).
  assert.deepEqual([step(x, "TAX_INVOICE").state, step(x, "TAX_INVOICE").papers.map((p) => p.no)], ["DONE", ["TI/26-27/0041"]]);
  const short = of("BILL_CLIENT_BILL", idOf("bill_bills", "NH44-B/SPS-13")),
    { amount_paise: got, short_paise: missing } = row(
      "SELECT * FROM bill_receipt_allocations WHERE bill_id=?",
      short.paper.id,
    );
  assert.equal(short.open[0].openPaise, missing);
  assert.equal(step(short, "COLLECTION").papers[0].amountPaise, got);
  // Paid in full: nothing open, from both ends.
  const paid = of("BILL_RECEIPT", idOf("bill_receipts", "RCPT-0002"));
  assert.deepEqual(paid.open, []);
  assert.equal(step(paid, "BILL").papers[0].no, "LVR-A/ESC-03");
  // An older bill that the client paid has no papers to come.
  const old = of("BILL_CLIENT_BILL", idOf("bill_bills", "LVR-A/RA-16"));
  assert.deepEqual([old.open, step(old, "CERTIFICATE").state], [[], "NONE"]);
});

test("a work order, its measurement, its bill and a debit note, with the lines of one bill as one link", () =>
  inside(() => {
    const { s, placed, itemsOf, newOrder, measured, billed } =
        subcontractRows(db),
      like = placed(
        row("SELECT reference FROM ctr_work_orders WHERE project_id='LVR-A'")
          .reference,
      ),
      order = newOrder(
        like,
        "WO-T160",
        [
          {
            wbs_code: "LVR-A.01",
            amount_paise: 100000,
          },
        ],
        { state: "ISSUED", accepted_at: "2026-12-11T05:00:00Z" },
      ),
      [item] = itemsOf(order),
      line = (n) => ({
        work_order_item_id: item.id,
        quantity_milli: 100,
        amount_paise: n,
      }),
      jms = measured(order, "JMS-T160", [
        { ...line(60000), position: 1, description: "Work of the test" },
      ]),
      bill = billed(
        order,
        "SRA-T-0160",
        [line(25000), line(15000)].map((l) => ({
          ...l,
          rate_paise: 100,
          measurement_id: jms,
        })),
        { net_paise: 36000, due_on: "2026-12-30" },
      ),
      x = trace(now, director(), "CTR_WO", order.id);
    assert.deepEqual(
      x.steps.slice(0, 5).map((r) => [r.step, r.state, r.openPaise]),
      [
        ["ORDER", "DONE", null],
        ["MEASURE", "OPEN", 40000],
        ["BILL", "OPEN", 20000],
        ["ACCOUNTS_BILL", "NOT_YET", null],
        // Since the payment runs (ERP-166) the net of the bill waits there.
        ["PAYMENT", "OPEN", 36000],
      ],
    );
    assert.equal(step(x, "PAYMENT").due, "2026-12-30");
    assert.equal(
      trace(now, director(), "CTR_SUB_BILL", bill).steps[0].papers[0].no,
      "WO-T160",
    );
    // An NCR, its debit note, and the bill that took it.
    // NCR-0019 of the demo has its own note already (ERP-107): this is another one.
    db.prepare("UPDATE ctr_debit_notes SET state='CANCELLED' WHERE source_type='NCR'").run();
    const ncr = row(
        "SELECT * FROM qa_ncrs WHERE project_id=?",
        order.project_id,
      ),
      note = s.save("ctr_debit_notes", {
        project_id: order.project_id,
        reference: "DN-T160",
        work_order_id: order.id,
        kind: "QUALITY",
        day: "2026-12-12",
        words: "Work of the test",
        amount_paise: 5000,
        state: "APPROVED",
        source_type: "NCR",
        source_id: ncr.id,
      }),
      cut = s.save("ctr_bill_adjustments", {
        project_id: order.project_id,
        bill_id: bill,
        position: 1,
        code: "DEBIT",
        name: "Debit note",
        kind: "DEDUCT",
        amount_paise: 5000,
        source_type: "DN-T160",
        source_id: note,
      }),
      dn = trace(now, director(), "CTR_DEBIT_NOTE", note);
    assert.deepEqual(
      dn.steps.map((r) => [r.step, r.papers[0]?.no]),
      [
        ["REASON", ncr.reference],
        ["DEBIT_NOTE", "DN-T160"],
        ["BILL", "SRA-T-0160"],
      ],
    );
    assert.deepEqual(dn.open, []);
    // The row of the bill is taken back: its link goes with it.
    s.save(
      "ctr_bill_adjustments",
      { deleted_at: "2026-12-18T05:00:00Z" },
      s.find("ctr_bill_adjustments", cut),
    );
    const after = trace(now, director(), "CTR_DEBIT_NOTE", note);
    assert.deepEqual(
      [after.open[0].step, after.open[0].openPaise],
      ["BILL", 5000],
    );
  }));

test("an issue slip of free material reaches its reconciliation and the bill", () =>
  inside(() => {
    const { s, placed, billed } = subcontractRows(db),
      order = placed(
        row("SELECT reference FROM ctr_work_orders WHERE project_id='LVR-A'")
          .reference,
      ),
      issue = row(
        "SELECT i.id,i.slip_id,h.reference FROM inv_issues i JOIN inv_issue_slips h ON h.id=i.slip_id WHERE i.project_id='LVR-A' LIMIT 1",
      ),
      bill = billed(order, "SRA-T-0161", []),
      account = s.save("ctr_material_accounts", {
        project_id: "LVR-A",
        reference: "SMR-T160",
        work_order_id: order.id,
        period_from: "2026-12-01",
        period_to: "2026-12-15",
        recovery_paise: 700,
        state: "APPROVED",
      });
    s.save("ctr_material_claims", {
      project_id: "LVR-A",
      work_order_id: order.id,
      issue_line_id: issue.id,
      source_id: account,
      source_ref: "SMR-T160",
      kind: "SMR",
    });
    const open = trace(now, director(), "INV_ISSUE", issue.slip_id);
    assert.deepEqual(
      open.open.map((x) => [x.step, x.openPaise]),
      [["BILL", 700]],
    );
    s.save(
      "ctr_material_accounts",
      { bill_id: bill },
      s.find("ctr_material_accounts", account),
    );
    const x = trace(now, director(), "INV_ISSUE", issue.slip_id);
    assert.deepEqual(
      x.steps.map((r) => [r.step, r.papers[0]?.no]),
      [
        ["ISSUE", issue.reference],
        ["RECOVERY", "SMR-T160"],
        ["BILL", "SRA-T-0161"],
      ],
    );
    assert.deepEqual(x.open, []);
  }));

test("a receipt before its order is linked when the order is, with both days", () =>
  inside(() => {
    const evening = moment("2026-12-18T14:10Z"),
      deps = { ...now, ...evening },
      grn = awaited(evening),
      line = grn.lines[0];
    assert.deepEqual(
      step(trace(deps, director(), "INV_GRN", grn.id), "ORDER").papers,
      [],
    );
    const made = order(evening, "sunil.t", {
      projectId: "LVR-A",
      vendorId: vendorId("SKA"),
      paymentTermId: row(
        "SELECT payment_term_id t FROM proc_orders WHERE reference='PO-0398'",
      ).t,
      reason: "Material came before the PO",
      forReceipts: [line.id],
      lines: [
        {
          wbsCode: "LVR-A.01",
          itemCode: itemRow("M-sand").code,
          quantityMilli: 100000,
          ratePaise: 115000,
          schedule: [{ dueOn: "2026-12-31", quantityMilli: 100000 }],
        },
      ],
    });
    submit(evening, "sunil.t", made.id);
    for (const who of ["rajesh.b", "ramesh.p", "lakshmi.v"]) {
      const o = oneOrder(evening, actor(who), made.id);
      if (o.state === "SUBMITTED") approveAs(evening, who, o.route, o.id);
    }
    const x = trace(deps, director(), "PROC_ORDER", made.id),
      [receipt] = step(x, "RECEIPT").papers;
    assert.deepEqual([receipt.id, receipt.note], [grn.id, "LATE_ORDER"]);
    assert.ok(receipt.day <= x.paper.day);
  }));

test("a failed paper, a memo and a paper that waits each say so", () =>
  inside(() => {
    openBooks({ "shut.loss.valued": "2027-01-01" });
    run();
    const loss = row(
        "SELECT doc_id id FROM core_posting_queue WHERE event_name='shut.loss.valued'",
      ).id,
      bar = docBar(now, director(), "SHUT_LOSS", loss);
    assert.deepEqual(
      [bar.posted.state, bar.posted.reason, bar.posted.facts.startsOn],
      ["FAILED", "NO_RULE", "2027-01-01"],
    );
    const memo = row(
      "SELECT q.doc_id id,q.doc_type type FROM core_posting_queue q JOIN fin_posting_log g ON g.queue_id=q.id WHERE g.result='MEMO' LIMIT 1",
    );
    assert.equal(
      docBar(now, director(), memo.type, memo.id).posted.state,
      "MEMO",
    );
    // After a reversal the paper is in the books no more, and both journals stay.
    const grn = idOf("inv_grns", "GRN-0001"),
      { journals } = of("INV_GRN", grn);
    reverseJournal(books(), journals[0].id, { reason: "A test" });
    const after = of("INV_GRN", grn);
    assert.equal(after.paper.posted.state, "NONE");
    assert.equal(after.journals.length, 2);
    assert.ok(after.journals.some((j) => j.reversedBy));
  }));

test("every paper that an event can post, and every one of the demo, has its page here", () =>
  inside(() => {
    for (const { type } of all(
      "SELECT DISTINCT doc_type type FROM core_posting_queue",
    ))
      assert.ok(documentOf(type), type);
    openBooks();
    run();
    for (const { t, id } of all(
      "SELECT DISTINCT source_type t,source_id id FROM fin_journals",
    ))
      assert.ok(of(t, id, director()).journals.length, t);
    assert.ok(postingEvents.size > 40);
    // Each table and each column of the readers is there.
    for (const { from_type: f, to_type: t } of all(
      "SELECT DISTINCT from_type,to_type FROM fin_doc_links",
    ))
      assert.ok(documentOf(f) && documentOf(t), f + " " + t);
  }));

test("links that are missing are written once, and a fault in a link never stops a save", () =>
  inside(() => {
    const { save, find } = books(),
      grn = idOf("inv_grns", "GRN-0003");
    db.exec(
      "SAVEPOINT broken; CREATE TRIGGER broken BEFORE INSERT ON fin_doc_links BEGIN SELECT RAISE(ABORT,'broken'); END; DELETE FROM fin_doc_links",
    );
    save("inv_grns", { vehicle_no: "TS 09 0001" }, find("inv_grns", grn));
    assert.equal(find("inv_grns", grn).vehicle_no, "TS 09 0001");
    db.exec("ROLLBACK TO broken; RELEASE broken");
    assert.equal(completeLinks(now), 0);
    const { n } = row("SELECT count(*) n FROM fin_doc_links");
    db.exec("DELETE FROM fin_doc_links");
    assert.equal(completeLinks(now), n);
    assert.equal(completeLinks(now), 0);
  }));

test("a chain never shows a paper that the person may not open", () =>
  inside(() => {
    const po = idOf("proc_orders", "PO-0398");
    // The CFO reads the books and has no right to an order or a receipt.
    refuses(() => of("PROC_ORDER", po, actor("suresh.b")), 403, /not open/);
    // The Accountant reads neither. A bill of the client is his to read.
    refuses(
      () => of("INV_GRN", idOf("inv_grns", "GRN-0002"), actor("naveen.k")),
      403,
      /./,
    );
    // The measurements of a client bill are not for the Accounts Manager: the
    // step says so, without a number, an amount or a count of money.
    const { bill, no } = row(
        "SELECT l.to_id bill,m.reference no FROM fin_doc_links l JOIN bill_mb_entries m ON m.id=l.from_id WHERE l.to_type='BILL_CLIENT_BILL' LIMIT 1",
      ),
      x = of("BILL_CLIENT_BILL", bill);
    assert.equal(step(x, "MEASURE").state, "HIDDEN");
    for (const p of step(x, "MEASURE").papers)
      assert.deepEqual(p, { hidden: true, step: "MEASURE" });
    assert.equal(JSON.stringify(x).includes(no), false);
    assert.equal(
      JSON.stringify(docBar(now, lakshmi(), "BILL_CLIENT_BILL", bill)).includes(
        no,
      ),
      false,
    );
    assert.ok(
      JSON.stringify(of("BILL_CLIENT_BILL", bill, director())).includes(no),
    );
    // The other project stays closed.
    const lake = {
      ...director(),
      roles: [{ code: "DIR", projectId: "LVR-A" }],
    };
    refuses(
      () => of("BILL_CLIENT_BILL", idOf("bill_bills", "NH44-B/SPS-13"), lake),
      403,
      /not open/,
    );
    assert.ok(of("PROC_ORDER", po, lake).steps.length);
    refuses(() => of("PROC_ORDER", po, actor("ramesh.p")), 403, /./);
    refuses(() => of("NOTHING", po), 404, /not known/);
    refuses(() => of("PROC_ORDER", "none"), 404, /not found/);
  }));

test("a figure of the trial balance drills to lines with the same sum, at the edge of a month too", () =>
  inside(() => {
    openBooks();
    run();
    const at = (more) => drill(now, lakshmi(), { to: "2027-03-31", ...more }),
      trial = all(
        "SELECT a.code,sum(l.debit_paise) debit,sum(l.credit_paise) credit,count(*) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id GROUP BY 1",
      );
    assert.ok(trial.length > 5);
    let net = 0;
    for (const t of trial) {
      const x = at({ account: t.code, all: "true" });
      assert.deepEqual(
        [x.debitPaise, x.creditPaise, x.count, x.lines.length],
        [t.debit, t.credit, t.n, t.n],
      );
      assert.equal(
        x.lines.reduce((n, l) => n + l.debitPaise - l.creditPaise, 0),
        x.netPaise,
      );
      net += x.netPaise;
    }
    assert.equal(net, 0);
    // A group is the sum of its accounts, and two months are the whole.
    const group = at({ account: "5" }),
      below = trial.filter((t) => t.code.startsWith("5"));
    assert.equal(
      group.netPaise,
      below.reduce((n, t) => n + t.debit - t.credit, 0),
    );
    const days = (from, to) => at({ account: "5", from, to }).netPaise;
    assert.equal(
      days("2026-04-01", "2026-12-12") + days("2026-12-13", "2027-03-31"),
      group.netPaise,
    );
    const [edge] = at({ account: "5" }).lines,
      day = days(edge.day, edge.day);
    assert.equal(
      day,
      all(
        "SELECT sum(l.debit_paise-l.credit_paise) n FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id WHERE a.code LIKE '5%' AND j.posting_date=?",
        edge.day,
      )[0].n,
    );
    // Each line has its paper, and the paper its journal.
    const line = at({ account: "5", dims: '{"project":"LVR-A"}' }).lines.find(
      (l) => l.paper?.type === "INV_ISSUE",
    );
    assert.ok(
      of(line.paper.type, line.paper.id).journals.some(
        (j) => j.id === line.journal.id,
      ),
    );
    // A reversal counts on both sides, so the figure goes to nothing.
    const grn = of("INV_GRN", idOf("inv_grns", "GRN-0001")).journals[0],
      books0 = at({ dims: JSON.stringify({ journal: grn.id }) });
    assert.equal(books0.netPaise, 0);
    const account = grn.lines[0].account,
      before = at({ account }).netPaise;
    reverseJournal(books(), grn.id, { reason: "A test" });
    assert.equal(
      at({ account }).netPaise,
      before - grn.lines[0].debitPaise + grn.lines[0].creditPaise,
    );
    refuses(() => at({}), 422, /account/);
    refuses(() => at({ account: "999" }), 404, /./);
    refuses(() => at({ account: "5", dims: '{"id":"1"}' }), 422, /./);
    refuses(() => at({ account: "5", dims: "x" }), 422, /./);
    refuses(
      () => at({ account: "5", from: "2027-01-02", to: "2027-01-01" }),
      422,
      /./,
    );
    refuses(() => drill(now, actor("ramesh.p"), { account: "5" }), 403, /./);
  }));

test("salary lines hide their sums from a person without the salary right, and one project stays in itself", () =>
  inside(() => {
    openBooks();
    run();
    const pay = row(
        "SELECT a.code,l.project_id p FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id JOIN fin_journals j ON j.id=l.journal_id WHERE j.module='pay' AND l.debit_paise>0",
      ),
      x = drill(now, actor("naveen.k"), { account: pay.code });
    assert.deepEqual(
      [x.hidden, x.debitPaise, x.creditPaise, x.netPaise],
      [true, null, null, null],
    );
    assert.ok(x.lines.some((l) => l.debitPaise === null && !l.paper));
    const own = {
        ...actor("naveen.k"),
        roles: [{ code: "ACC", projectId: "LVR-A" }],
      },
      lake = drill(now, own, { account: "5" });
    assert.ok(
      lake.lines.length && lake.lines.every((l) => l.project === "LVR-A"),
    );
    refuses(
      () => drill(now, own, { account: "5", dims: '{"project":"NH44-B"}' }),
      403,
      /Project/,
    );
    // The log is of the whole company.
    refuses(() => auditTrail(now, own, {}), 403, /./);
  }));

test("the edit log has the old and the new bank account of a partner, by whom and from where", async () => {
  const s = books(),
    bank = row("SELECT * FROM mdm_partner_banks WHERE deleted_at IS NULL"),
    seal = "sealed-" + bank.id;
  s.save(
    "mdm_partner_banks",
    { number_last4: "7788", ifsc: "SBIN0DEMO02", number_sealed: seal },
    s.find("mdm_partner_banks", bank.id),
  );
  const { rows, on } = auditTrail(now, lakshmi(), {
      object: "partners",
      id: bank.id,
    }),
    change = (field) => rows[0].changes.find((c) => c.field === field);
  assert.equal(on, true);
  assert.deepEqual(
    [change("number_last4").old, change("number_last4").new],
    [bank.number_last4, "7788"],
  );
  assert.equal(rows[0].no, bank.partner_code);
  assert.equal(JSON.stringify(rows).includes(seal), false);
  // A change over the web keeps the address and the device.
  const api = await as("lakshmi.v");
  await api("iam/me/language", "PUT", { language: "en" });
  const last = row(
    "SELECT ip,device,channel FROM core_audit WHERE ip IS NOT NULL ORDER BY rowid DESC LIMIT 1",
  );
  assert.match(last.ip, /127\.0\.0\.1/);
  assert.equal(last.channel, "WEB");
  assert.ok(last.device);
  assert.equal(
    deviceOf(
      "Mozilla/5.0 (Linux; Android 15; Pixel) AppleWebKit/537 Chrome/140 Mobile Safari/537",
    ),
    "Chrome, Android",
  );
  assert.equal(deviceOf(undefined), null);
});

test("nobody switches the edit log off or changes it, and a try on a journal stays in it", async () => {
  // No option, no flag and no route has it.
  assert.equal(
    accountOptions.some((o) => /audit.?(log|trail)|edit.?log/i.test(o.key)),
    false,
  );
  for (const sql of [
    "UPDATE core_audit SET after_json='{}'",
    "DELETE FROM core_audit",
    "UPDATE core_audit_chain SET action='x'",
    "DELETE FROM core_audit_chain",
  ])
    assert.throws(() => db.exec(sql), /never changed/);
  openBooks();
  run();
  const journal = row("SELECT id,number FROM fin_journals LIMIT 1"),
    api = await as("lakshmi.v"),
    lines = () => row("SELECT count(*) n FROM fin_journal_lines").n,
    before = lines();
  for (const method of ["DELETE", "PUT", "PATCH"])
    await api("fin/journals/" + journal.id, method, {}, 409);
  assert.equal(lines(), before);
  const trail = await api("fin/audit-trail?object=journals&id=" + journal.id);
  assert.deepEqual(
    trail.rows.slice(0, 3).map((r) => r.action),
    ["change refused", "change refused", "delete refused"],
  );
  assert.equal(trail.rows.at(-1).action, "create");
  assert.ok(trail.rows[0].ip && trail.rows[0].who === "Lakshmi V");
  for (const method of ["POST", "PUT", "DELETE"])
    await api("fin/audit-trail", method, {}, 404);
  // The masters and the periods are in the same log.
  for (const object of ["accounts", "rules", "taxes", "banks", "periods"])
    assert.ok(
      (await api("fin/audit-trail?object=" + object)).rows.length,
      object,
    );
  const day = (from, to) =>
    api("fin/audit-trail?object=journals&from=" + from + "&to=" + to);
  assert.equal((await day("2020-01-01", "2020-01-31")).rows.length, 0);
  await api("fin/audit-trail?object=x", "GET", undefined, 422);
  await api("fin/audit-trail?from=2026-13-01", "GET", undefined, 422);
  assert.equal(verifyAudit(db, "CLS"), true);
});

test("the four routes answer from the server, and refuse a person without the right", async () => {
  const po = idOf("proc_orders", "PO-0398"),
    head = await as("lakshmi.v"),
    other = await as("ramesh.p"),
    paths = [
      "fin/trace/PROC_ORDER/" + po,
      "fin/doc-bar/PROC_ORDER/" + po,
      "fin/drill?account=5",
      "fin/audit-trail",
    ];
  for (const path of paths) {
    assert.ok(await head(path));
    await other(path, "GET", undefined, 403);
  }
  await head("fin/trace/PROC_ORDER/none", "GET", undefined, 404);
});

test("one word for the state of a paper", () => {
  assert.equal(
    stateOf({}, { state: "ISSUED", accepted_at: "2026-12-11T05:00:00Z" }),
    "DONE",
  );
  assert.equal(stateOf({}, { state: "SUBMITTED" }, "SUBMITTED"), "WAITING");
  assert.equal(stateOf({}, { state: "CANCELLED" }, "APPROVED"), "STOPPED");
  assert.equal(stateOf({}, { state: "RETURNED" }), "DRAFT");
  assert.equal(stateOf({}, {}, "APPROVED"), "DONE");
  assert.equal(stateOf({}, {}), "DONE");
});
