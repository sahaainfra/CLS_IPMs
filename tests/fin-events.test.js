import assert from "node:assert/strict";
import test from "node:test";
import { actor, db, login } from "./helpers/catchup.js";
import { all, inside, refuses, row } from "./helpers/receipts.js";
import {
  agreed,
  ask,
  books,
  decide,
  entry,
  linesOf,
  logRow,
  now,
  openBooks,
  queueRow,
  run,
  sent,
} from "./helpers/books.js";
import { defineEvent } from "../src/server/platform/events/index.js";
import { repost } from "../src/server/modules/fin/engine.js";
import {
  balanceOf,
  registerPeriodLock,
  reverseJournal,
  writeJournal,
} from "../src/server/modules/fin/journals.js";
import {
  awaitedEvents,
  postingEvents,
} from "../src/server/modules/fin/posting/all.js";
import { defaultRules } from "../src/server/modules/fin/posting/defaults.js";
import {
  coverage,
  failedPostings,
  moduleMatch,
  oneJournal,
} from "../src/server/modules/fin/postingPages.js";
import { dryRun, replayRequest } from "../src/server/modules/fin/replay.js";
import { missingDefaults } from "../src/server/modules/fin/ruleDefaults.js";
import { partnerOf } from "../src/server/modules/fin/posting/parts.js";
import { rulesHealth } from "../src/server/modules/fin/health.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { listPostingRules } from "../src/server/modules/fin/service.js";
const lake = "LVR-A",
  road = "NH44-B",
  wbs = "LVR-A.04.002",
  lakshmi = "lakshmi.v",
  naveen = "naveen.k",
  cement = () =>
    row(
      "SELECT i.id FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id WHERE p.category_code='CEM'",
    ).id,
  firm = () =>
    row(
      "SELECT s.id FROM ctr_subcontractors s JOIN mdm_catalog p ON p.id=s.partner_id WHERE p.code='BHC'",
    ).id,
  why = (id) => {
    const l = logRow(id);
    return [l.result, l.reason, JSON.parse(l.facts), l.fixed_by];
  };

// ---------- the list of the prompt ----------
const listed =
  `inv.grn.posted inv.grn.order_linked ap.invoice.matched inv.issue.posted inv.transfer.dispatched inv.value_reduction.posted proc.advance.paid
 plant.hire.approved plant.internal_hire.month plant.service_bill.approved rmc.delivery.accepted rmc.month.closed ctr.post.bill_approved ctr.post.material_recovered
 ctr.post.material_on_charge ctr.post.debit_note qa.post.ncr_backcharge hse.post.penalty_recovery hse.post.ppe_recovery hse.post.safety_arrangement_recovery
 ctr.post.other_recovery ctr.post.wages_on_behalf ctr.post.price_variation ctr.post.advance_paid ctr.post.advance_recovered ctr.post.retention_released
 ctr.post.security_deposit_released site.post.labour_cost site.post.work_done_accrual qa.post.ncr_rework_cost qa.post.supplier_rejection
 qa.post.plant_concrete_rejection qa.post.testing_accrual hse.post.client_penalty hse.post.safety_bonus hse.post.incident_cost bill.invoice.issued
 bill.invoice.cancelled bill.post.client_deduction bill.post.advance_received bill.post.retention_release bill.post.sd_release bill.post.withheld_refund
 bill.post.credit_note bill.post.debit_note bill.post.escalation_certified bill.post.wip_memo site.post.hindrance_claim pay.run.approved pay.wages.approved
 pay.payment.approved pay.settlement.approved`
    .trim()
    .split(/\s+/);
test("every event of the prompt is registered, or says which act of which module it waits for", () => {
  for (const name of listed)
    assert.ok(postingEvents.has(name) || awaitedEvents.has(name), name);
  for (const [name, e] of awaitedEvents)
    assert.ok(e.module && e.act && e.label, name);
  // A rule stands for an event that exists.
  for (const r of defaultRules)
    assert.ok(
      postingEvents.has(r.event) || awaitedEvents.has(r.event),
      r.event,
    );
  // Everything that waits in the queue of the demo is registered.
  assert.deepEqual(
    all("SELECT DISTINCT event_name e FROM core_posting_queue")
      .map((r) => r.e)
      .filter((e) => !postingEvents.has(e)),
    [],
  );
});

test("without a rule nothing is guessed: the paper goes to the failed list", () =>
  inside(() => {
    const q = row(
      "SELECT * FROM core_posting_queue WHERE event_name='inv.grn.posted' LIMIT 1",
    );
    run();
    assert.equal(queueRow(q.id).state, "FAILED");
    assert.equal(queueRow(q.id).journal_id, null);
    assert.deepEqual(why(q.id).slice(0, 2), ["FAILED", "NO_RULE"]);
    assert.equal(
      all("SELECT 1 FROM fin_journals WHERE source_id=?", q.doc_id).length,
      0,
    );
  }));

test("the first rules are one change request: the Accounts Manager, then the CFO", () =>
  inside(() => {
    const before = missingDefaults(now, actor(naveen));
    assert.ok(before.rules > 40 && before.accounts > 20 && before.canPropose);
    assert.equal(missingDefaults(now, actor("suresh.b")).canPropose, false);
    const change = openBooks();
    assert.equal(change.items.length, before.rules + before.accounts);
    assert.equal(missingDefaults(now, actor(naveen)).rules, 0);
    const own = listPostingRules(now, actor(naveen)).rows.find(
      (r) => r.event === "inv.grn.posted",
    );
    assert.deepEqual(
      [
        own.effectiveFrom,
        own.version,
        own.ruleLines.map((l) => [l.side, l.account, l.name]),
      ],
      [
        "2026-04-01",
        1,
        [
          ["DR", "130001", "Materials at site and stores"],
          ["CR", "230006", "Goods received, invoice not come"],
        ],
      ],
    );
  }));

test("a code that the company uses already gives way, and the rules follow", () =>
  inside(() => {
    agreed(
      ask({
        reason: "Own account of the company",
        items: [
          {
            kind: "ACCOUNT",
            key: "560007",
            values: { name: "Watch and ward", group: "5600", state: "ACTIVE" },
          },
          {
            kind: "ACCOUNT",
            key: "560030",
            values: {
              name: "Cost of poor quality",
              group: "5600",
              state: "ACTIVE",
            },
          },
        ],
      }),
    );
    openBooks();
    const code = (name) =>
        all("SELECT code FROM fin_accounts WHERE name=?", name).map(
          (r) => r.code,
        ),
      lines = (event) =>
        JSON.parse(
          row("SELECT lines FROM fin_posting_rules WHERE event_name=?", event)
            .lines,
        );
    assert.deepEqual(code("Watch and ward"), ["560007"]);
    assert.deepEqual(code("Cost of poor quality"), ["560030"]);
    assert.deepEqual(code("Stock losses and slow-moving stock"), [
      lines("inv.adjust.posted")[0].account,
    ]);
    assert.equal(lines("qa.post.ncr_rework_cost")[0].account, "560030");
  }));

// ---------- each event and its journal ----------
const bhavani = () => ({ subcontractorId: firm(), docType: "CTR_SUB_BILL" });
const cut = (event, account) => [
  event,
  () => ({ ...bhavani(), amountPaise: 1000 }),
  [
    ["230003", "Dr", 1000],
    [account, "Cr", 1000],
  ],
];
const doc = (no) => row("SELECT id FROM pay_documents WHERE doc_no=?", no).id;
const papers = [
  [
    "inv.issue.posted",
    () => ({
      kind: "WBS",
      amountPaise: 5000,
      lines: [
        {
          itemId: cement(),
          amountPaise: 5000,
          wbsCode: wbs,
          costCode: "MAT-CEM",
        },
      ],
    }),
    [
      ["510001", "Dr", 5000],
      ["130001", "Cr", 5000],
    ],
  ],
  [
    "inv.issue.posted",
    () => ({
      docId: "plant",
      kind: "PLANT",
      amountPaise: 700,
      lines: [
        {
          itemId: cement(),
          amountPaise: 700,
          wbsCode: wbs,
          costCode: "MAT-OTH",
        },
      ],
    }),
    [
      ["560010", "Dr", 700],
      ["130001", "Cr", 700],
    ],
  ],
  [
    "inv.return.posted",
    () => ({
      kind: "WBS",
      amountPaise: 900,
      lines: [
        {
          itemId: cement(),
          amountPaise: 900,
          wbsCode: wbs,
          costCode: "MAT-CEM",
        },
      ],
    }),
    [
      ["130001", "Dr", 900],
      ["510001", "Cr", 900],
    ],
  ],
  // More stock than the book: the loss is negative and the sides change.
  [
    "inv.adjust.posted",
    () => ({
      amountPaise: -300,
      lines: [{ id: "x", itemId: cement(), amountPaise: -300 }],
    }),
    [
      ["560007", "Cr", 300],
      ["130001", "Dr", 300],
    ],
  ],
  [
    "inv.value_reduction.posted",
    () => ({
      amountPaise: 400,
      lines: [{ itemId: cement(), amountPaise: 400, wbsCode: wbs }],
    }),
    [
      ["560007", "Dr", 400],
      ["130005", "Cr", 400],
    ],
  ],
  [
    "inv.value_reduction.released",
    () => ({
      amountPaise: -150,
      lines: [{ itemId: cement(), amountPaise: -150 }],
    }),
    [
      ["560007", "Cr", 150],
      ["130005", "Dr", 150],
    ],
  ],
  [
    "inv.grn.order_linked",
    () => ({
      linkId: "none",
      amountPaise: -250,
      party: "Sai Krishna Aggregates",
    }),
    [
      ["130001", "Cr", 250],
      ["230006", "Dr", 250],
    ],
  ],
  cut("ctr.post.retention_held", "230005"),
  cut("ctr.post.security_deposit_held", "230007"),
  cut("ctr.post.advance_recovered", "160002"),
  cut("ctr.post.tds_deducted", "240010"),
  cut("ctr.post.labour_cess", "240012"),
  cut("ctr.post.wages_on_behalf", "240003"),
  cut("ctr.post.other_recovery", "560009"),
  [
    "ctr.post.material_recovered",
    () => ({
      ...bhavani(),
      amountPaise: 1200,
      atCost: 1000,
      aboveCost: 200,
      lines: [{ wbsCode: wbs, costCode: "MAT-CEM", amountPaise: 1000 }],
    }),
    [
      ["230003", "Dr", 1200],
      ["510001", "Cr", 1000],
      ["410004", "Cr", 200],
    ],
  ],
  [
    "ctr.post.retention_released",
    () => ({ ...bhavani(), docType: "CTR_RETENTION", amountPaise: 600 }),
    [
      ["230005", "Dr", 600],
      ["230003", "Cr", 600],
    ],
  ],
  [
    "ctr.post.security_deposit_released",
    () => ({ ...bhavani(), docType: "CTR_RETENTION", amountPaise: 601 }),
    [
      ["230007", "Dr", 601],
      ["230003", "Cr", 601],
    ],
  ],
  [
    "site.post.labour_cost",
    () => ({ amountPaise: 800, wbsCode: wbs, costCode: "LAB-SKL" }),
    [
      ["530002", "Dr", 800],
      ["240015", "Cr", 800],
    ],
  ],
  [
    "site.post.work_done_accrual",
    () => ({
      amountPaise: 1550000,
      wbsCode: wbs,
      costCode: "SUB-CIV",
      subcontractorId: firm(),
    }),
    [
      ["560001", "Dr", 1550000],
      ["230008", "Cr", 1550000],
    ],
  ],
  [
    "qa.post.ncr_rework_cost",
    () => ({
      amountPaise: 500000,
      wbsCode: wbs,
      costCode: "LAB-SKL",
      costHead: "LABOUR",
    }),
    [
      ["560008", "Dr", 500000],
      ["530002", "Cr", 500000],
    ],
  ],
  // Safety (ERP-115): the client of the contract takes its penalty from us.
  [
    "hse.post.client_penalty",
    () => ({ amountPaise: 2500000, wbsCode: wbs, docType: "HSE_CLIENT_PENALTY" }),
    [
      ["560015", "Dr", 2500000],
      ["140001", "Cr", 2500000],
    ],
  ],
  [
    "hse.post.incident_cost",
    () => ({ amountPaise: 1800000, wbsCode: wbs, docType: "HSE_INCIDENT" }),
    [
      ["560018", "Dr", 1800000],
      ["240013", "Cr", 1800000],
    ],
  ],
  // Gross 1,00,000 with GST 18,000; the client keeps 5,000, 10,000 and 2,000.
  [
    "bill.post.client_bill_certified",
    () => ({
      amountPaise: 10000000,
      party: "CL-LDL",
      taxSplit: {
        gst: 1800000,
        retention: 500000,
        advance: 1000000,
        tds: 200000,
        receivable: 10100000,
        difference: 0,
      },
    }),
    [
      ["140001", "Dr", 10100000],
      ["140002", "Dr", 500000],
      ["240001", "Dr", 1000000],
      ["160008", "Dr", 200000],
      ["400001", "Cr", 10000000],
      ["240018", "Cr", 1800000],
    ],
  ],
  [
    "bill.post.escalation_certified",
    () => ({
      amountPaise: 1000,
      party: "CL-LDL",
      taxSplit: { receivable: 1000 },
    }),
    [
      ["140001", "Dr", 1000],
      ["400003", "Cr", 1000],
    ],
  ],
  // ERP-135
  [
    "bill.post.client_deduction",
    () => ({ amountPaise: 1000000, party: "CL-LDL", docType: "BILL_CLIENT_DEDUCTION", taxSplit: { penalty: 1000000 } }),
    [
      ["560015", "Dr", 1000000],
      ["140001", "Cr", 1000000],
    ],
  ],
  [
    "bill.post.advance_received",
    () => ({ projectId: road, amountPaise: 5000, party: "CL-NHAI", docType: "BILL_ADVANCE" }),
    [
      ["150002", "Dr", 5000],
      ["240001", "Cr", 5000],
    ],
  ],
  [
    "bill.post.withheld_refund",
    () => ({ projectId: road, amountPaise: 88, party: "CL-NHAI", docType: "BILL_WITHHELD" }),
    [
      ["140001", "Dr", 88],
      ["140005", "Cr", 88],
    ],
  ],
  // ERP-140
  [
    "bill.post.retention_release",
    () => ({ amountPaise: 99, party: "CL-LDL", docType: "BILL_RELEASE" }),
    [
      ["140001", "Dr", 99],
      ["140002", "Cr", 99],
    ],
  ],
  [
    "bill.post.sd_release",
    () => ({ projectId: road, amountPaise: 98, party: "CL-NHAI", docType: "BILL_RELEASE" }),
    [
      ["140001", "Dr", 98],
      ["140004", "Cr", 98],
    ],
  ],
  // ERP-139: the GST that waited on the certified bill is owed with the invoice. A note of
  // another rate or of a settlement also changes what the client owes.
  [
    "bill.invoice.issued",
    () => ({ projectId: road, amountPaise: 1180, party: "CL-NHAI", docType: "BILL_TAX_INVOICE", taxSplit: { cgst: 90, sgst: 90, igst: 0, gst: 180 } }),
    [
      ["240018", "Dr", 180],
      ["240007", "Cr", 90],
      ["240008", "Cr", 90],
    ],
  ],
  [
    "bill.post.credit_note",
    () => ({ projectId: road, amountPaise: 1180, party: "CL-NHAI", docType: "BILL_TAX_INVOICE", taxSplit: { cgst: 90, sgst: 90, igst: 0, gst: 0, value: 1000, receivable: 1180 } }),
    [
      ["400001", "Dr", 1000],
      ["240007", "Dr", 90],
      ["240008", "Dr", 90],
      ["140001", "Cr", 1180],
    ],
  ],
  [
    "bill.post.debit_note",
    () => ({ projectId: road, amountPaise: 180, party: "CL-NHAI", docType: "BILL_TAX_INVOICE", taxSplit: { cgst: 0, sgst: 0, igst: 180, gst: 180, value: 0, receivable: 0 } }),
    [
      ["240018", "Dr", 180],
      ["240009", "Cr", 180],
    ],
  ],
  [
    "proj.milestone.released",
    () => ({ projectId: road, amountPaise: 77, party: "CL-NHAI" }),
    [
      ["140001", "Dr", 77],
      ["140005", "Cr", 77],
    ],
  ],
  [
    "bd.post.emd_paid",
    () => ({
      tenderId: "t",
      costCode: "SOH-TDR",
      party: "CL-NHAI",
      amountPaise: 900,
    }),
    [
      ["120002", "Dr", 900],
      ["150002", "Cr", 900],
    ],
  ],
  // 12.5 days at 850 and 2 hours at 150: the demo wage run of W1035.
  [
    "pay.wages.approved",
    () => ({ docId: doc("PAY-0007"), amountPaise: 1092500 }),
    [
      ["240015", "Dr", 1092500],
      ["240003", "Cr", 1092500],
    ],
  ],
  [
    "pay.settlement.approved",
    () => ({ docId: doc("PAY-0012"), amountPaise: 1070000 }),
    [
      ["530001", "Dr", 1120000],
      ["240002", "Cr", 1070000],
      ["160003", "Cr", 50000],
    ],
  ],
  [
    "shut.pieces.taken",
    () => ({ amountPaise: 400 }),
    [
      ["100008", "Dr", 400],
      ["130001", "Cr", 400],
    ],
  ],
  [
    "shut.transfer.dispatched",
    () => ({ amountPaise: 400, toProjectId: road }),
    [
      ["160011", "Dr", 400],
      ["100008", "Cr", 400],
      ["100008", "Dr", 400],
      ["160011", "Cr", 400],
    ],
  ],
  // The hire bill of November: what is passed of the rent, with its tax.
  [
    "shut.hire_bill.passed",
    () => ({
      docId: row("SELECT id FROM shut_hire_bills WHERE bill_no='KEH/INV/1126'").id,
      amountPaise: 4496400 + 2 * 404676,
      party: "Kurnool Equipment Hire",
      wbsCode: "LVR-A.03.004",
      costCode: "PLT-HIRE",
    }),
    [
      ["560002", "Dr", 4496400],
      ["160005", "Dr", 404676],
      ["160006", "Dr", 404676],
      ["230004", "Cr", 4496400 + 2 * 404676],
    ],
  ],
];
test("each event posts its default journal, balanced to the paisa", () =>
  inside(() => {
    openBooks();
    for (const [event, payload, expected] of papers) {
      const q = sent(event, payload());
      run();
      const now = queueRow(q.id);
      assert.equal(
        now.state,
        "PICKED",
        event + " " + JSON.stringify(logRow(q.id)),
      );
      assert.deepEqual(entry(now.journal_id), expected, event);
      assert.deepEqual(logRow(q.id).result, "POSTED");
      assert.equal(
        logRow(q.id).rule_revision,
        row(
          "SELECT 1 x FROM fin_change_items WHERE record_key=? AND kind='POSTING_RULE' AND rev_no=0",
          event,
        )
          ? 0
          : 1,
      );
    }
    // The papers of the demo, with what the module knows of each.
    const of = (no) => {
      const j = row("SELECT id FROM fin_journals WHERE source_no=?", no);
      return entry(j.id);
    };
    assert.deepEqual(of("PAY-0014"), [
      ["530001", "Dr", 4800000],
      ["240002", "Cr", 4550000],
      ["240016", "Cr", 250000],
    ]);
    assert.deepEqual(of("GRN-0001"), [
      ["130001", "Dr", 40600000],
      ["230006", "Cr", 40600000],
    ]);
    assert.deepEqual(of("MSB-0003"), [
      ["560006", "Dr", 120000],
      ["150004", "Cr", 120000],
    ]);
    assert.deepEqual(of("FEE-0032"), [
      ["560005", "Dr", 2500000],
      ["150002", "Cr", 2500000],
    ]);
    // The transfer stands in both projects, and each of them balances by itself.
    const transfer = linesOf(
      row("SELECT id FROM fin_journals WHERE source_no='STO-0001'").id,
    );
    for (const p of [lake, road])
      assert.equal(
        transfer
          .filter(
            (l) =>
              l.project_id === p && !["160007", "240009"].includes(l.account),
          )
          .reduce((n, l) => n + l.debit_paise - l.credit_paise, 0),
        0,
      );
    assert.deepEqual(
      transfer
        .filter((l) => l.figure.startsWith("igst"))
        .map((l) => [l.account, l.gstin, l.debit_paise - l.credit_paise]),
      [
        ["160007", "36AAKCC4821M1Z3", 4356000],
        ["240009", "37AAKCC4821M1Z1", -4356000],
      ],
    );
    assert.equal(balanceOf(books(), "160011"), 0);
    // Every journal balances, and every line of it says the rule that made it.
    assert.deepEqual(
      all(
        "SELECT j.number FROM fin_journals j JOIN fin_journal_lines l ON l.journal_id=j.id GROUP BY j.id HAVING sum(l.debit_paise)<>j.debit_paise OR sum(l.credit_paise)<>j.credit_paise OR count(*)<>j.line_count",
      ),
      [],
    );
  }));

test("a line carries its dimensions, by the rules of its account", () =>
  inside(() => {
    openBooks();
    run();
    const [salary] = linesOf(
      row("SELECT id FROM fin_journals WHERE source_no='PAY-0014'").id,
    );
    assert.deepEqual(
      [salary.employee_code, salary.department, salary.project_id],
      ["E1002", "Engineering", lake],
    );
    // The head office account takes no project: the line has none, the journal does.
    const fee = row(
      "SELECT id,project_id FROM fin_journals WHERE source_no='FEE-0032'",
    );
    assert.deepEqual(
      [
        fee.project_id,
        linesOf(fee.id)[0].project_id,
        linesOf(fee.id)[0].department,
      ],
      [lake, null, "Tendering"],
    );
    const [, grn] = linesOf(
      row("SELECT id FROM fin_journals WHERE source_no='GRN-0001'").id,
    );
    assert.deepEqual([grn.partner_code, grn.gstin], ["SKA", "36AAKCC4821M1Z3"]);
    // Without its WBS an issue stops, and Stores puts it right.
    const q = sent("inv.issue.posted", {
      docId: "no-wbs",
      kind: "WBS",
      amountPaise: 10,
      lines: [{ itemId: cement(), amountPaise: 10 }],
    });
    run();
    assert.deepEqual(why(q.id), [
      "FAILED",
      "DIMENSION",
      { dimension: "WBS", account: "510001" },
      "inv",
    ]);
    // A party that the master does not know stops too.
    const hire = row(
      "SELECT id FROM core_posting_queue WHERE doc_no='MHB-0001'",
    ).id;
    assert.deepEqual(why(hire), [
      "FAILED",
      "PARTNER",
      { party: "City Plant Hire", account: "230004" },
      "plant",
    ]);
  }));

test("the correction of an approved daily labour takes its journal back in the books", () =>
  inside(() => {
    openBooks();
    const labour = (docId, amountPaise) =>
        sent("site.post.labour_cost", {
          docType: "SITE_DAILY_LABOUR",
          docId,
          wbsCode: wbs,
          costCode: "LAB-SKL",
          amountPaise,
        }),
      first = labour("labour-1", 800);
    run();
    // ERP-094: the older paper goes back, and the corrected one comes with its own.
    const back = labour("labour-1", -800),
      second = labour("labour-2", 650);
    run();
    assert.deepEqual(
      [first, back, second].map((q) => why(q.id)[0]),
      ["POSTED", "POSTED", "POSTED"],
    );
    assert.deepEqual(entry(queueRow(back.id).journal_id), [
      ["530002", "Cr", 800],
      ["240015", "Dr", 800],
    ]);
    // A second event of the older paper is a fault of its module.
    const late = labour("labour-1", 10);
    run();
    assert.equal(why(late.id)[1], "POSTED");
  }));

test("two partners with one name are not told apart: the paper stops", () =>
  inside(() => {
    const { name } = row("SELECT name FROM mdm_catalog WHERE page='partners' AND code='BHC'");
    assert.equal(partnerOf(books(), name).code, "BHC");
    db.prepare("UPDATE mdm_catalog SET name=? WHERE page='partners' AND code='SKA'").run(name);
    assert.deepEqual(partnerOf(books(), name), { code: null, name });
    assert.equal(partnerOf(books(), "BHC").code, "BHC");
  }));

test("a bill of a subcontractor makes one journal with all its lines", () =>
  inside(() => {
    openBooks();
    seedMaterial({ db, config: { mode: "test", demo: true } });
    const bill = row("SELECT * FROM ctr_bills WHERE reference='SRA-0002'"),
      steps = all("SELECT * FROM core_posting_queue WHERE doc_id=?", bill.id);
    assert.ok(steps.length >= 7);
    run();
    const journals = all(
      "SELECT * FROM fin_journals WHERE source_id=?",
      bill.id,
    );
    assert.equal(journals.length, 1);
    const [j] = journals,
      lines = linesOf(j.id),
      sum = (account) =>
        lines
          .filter((l) => l.account === account)
          .reduce((n, l) => n + l.debit_paise - l.credit_paise, 0),
      amount = (event) =>
        steps.find((q) => q.event_name === "ctr.post." + event).amount_paise;
    assert.equal(sum("560001"), bill.gross_paise);
    assert.equal(sum("230005"), -amount("retention_held"));
    assert.equal(sum("160002"), -amount("advance_recovered"));
    assert.equal(sum("240010"), -amount("tds_deducted"));
    // What is left on the subcontractor is the net of the bill, to the paisa.
    assert.equal(sum("230003"), -bill.net_paise);
    assert.equal(bill.net_paise, amount("net_payable"));
    assert.deepEqual(
      new Set(
        lines.filter((l) => l.account === "560001").map((l) => l.wbs_code),
      ),
      new Set(JSON.parse(bill.bill_json).items.map((i) => i.wbs)),
    );
    assert.ok(
      all(
        "SELECT result FROM fin_posting_log WHERE queue_id IN (SELECT id FROM core_posting_queue WHERE doc_id=?)",
        bill.id,
      ).every((l) => l.result !== "FAILED"),
    );
    // It runs again, and nothing is posted twice.
    const before = row("SELECT count(*) n FROM fin_journals").n;
    run();
    assert.equal(row("SELECT count(*) n FROM fin_journals").n, before);
    // One event of a bill that is in the books already is a fault, not a second journal.
    const late = sent("ctr.post.other_recovery", {
      ...bhavani(),
      projectId: bill.project_id,
      docId: bill.id,
      docNo: bill.reference,
      amountPaise: 5,
    });
    run();
    assert.deepEqual(why(late.id).slice(0, 2), ["FAILED", "POSTED"]);
    assert.equal(
      all("SELECT 1 FROM fin_journals WHERE source_id=?", bill.id).length,
      1,
    );
    assert.equal(
      all(
        "SELECT 1 FROM core_posting_queue WHERE doc_id=? AND state='FAILED'",
        bill.id,
      ).length,
      1,
    );
    // Subcontracts and the books say the same for December, and not after a
    // journal is taken away.
    const ctr = () =>
      moduleMatch(now, actor(lakshmi), { month: "2026-12" }).rows.find(
        (r) => r.module === "ctr",
      );
    assert.deepEqual(
      [ctr().state, ctr().modulePaise, ctr().booksPaise],
      ["EQUAL", bill.gross_paise, bill.gross_paise],
    );
    reverseJournal(books(), j.id, { reason: "Taken away by a test" });
    assert.deepEqual(
      [ctr().state, ctr().differencePaise, ctr().list[0].no],
      ["DIFFERENT", bill.gross_paise, "SRA-0002"],
    );
  }));

// ---------- failed and posted again ----------
test("a loss whose rule starts later fails, and posts after its first day is put right", () =>
  inside(() => {
    openBooks({ "shut.loss.valued": "2027-01-01" });
    run();
    const failed = () =>
        failedPostings(now, actor(lakshmi)).rows.find(
          (r) => r.docNo === "SHM-0012",
        ),
      f = failed();
    assert.deepEqual(
      [f.reason, f.facts, f.amountPaise, f.party, f.fixedBy, f.day],
      [
        "NO_RULE",
        {
          event: "shut.loss.valued",
          day: "2026-12-16",
          startsOn: "2027-01-01",
        },
        740000,
        "Bhavani Constructions",
        "ACCOUNTS",
        "2026-12-16",
      ],
    );
    assert.equal(repost(now, actor(naveen), f.id).posted, false);
    assert.equal(failed().tries, 2);
    const change = ask({
      reason: "The first day was typed one year late",
      items: [
        {
          kind: "POSTING_RULE",
          key: "shut.loss.valued",
          values: { effectiveFrom: "2026-04-01" },
        },
      ],
    });
    // Until the CFO approves, the old rule counts.
    decide(lakshmi, change.id);
    assert.equal(repost(now, actor(naveen), f.id).posted, false);
    decide("suresh.b", change.id);
    const done = repost(now, actor(naveen), f.id);
    assert.equal(done.posted, true);
    assert.match(done.journal.number, /^JV\/26-27\/\d{4}$/);
    assert.deepEqual(entry(done.journal.id), [
      ["560011", "Dr", 740000],
      ["100008", "Cr", 740000],
    ]);
    assert.equal(failed(), undefined);
    refuses(
      () => repost(now, actor(naveen), f.id),
      409,
      /in the books already/,
    );
  }));

test("no paper enters a closed period", () =>
  inside(() => {
    openBooks();
    run();
    // The advances of the closed years of the demo wait for the opening figures.
    const early = row(
      "SELECT id FROM core_posting_queue WHERE doc_no='LVR-A-OPEN-1' AND event_name='proj.advance.received'",
    ).id;
    assert.deepEqual(why(early), [
      "FAILED",
      "PERIOD",
      { period: "2024-25", day: "2025-03-20" },
      "ACCOUNTS",
    ]);
    // The month close locks November. Its papers stop, those of December post.
    const free = registerPeriodLock("MONTH", (s, project, day) =>
      day.startsWith("2026-11") ? "2026-11" : null,
    );
    try {
      const [old, fresh] = ["2026-11-30", "2026-12-01"].map((postingDate) =>
        sent("shut.pieces.taken", {
          docId: postingDate,
          amountPaise: 1,
          postingDate,
        }),
      );
      run();
      assert.deepEqual(why(old.id).slice(0, 2), ["FAILED", "PERIOD"]);
      assert.equal(queueRow(fresh.id).state, "PICKED");
      const j = row(
        "SELECT id FROM fin_journals WHERE posting_date BETWEEN '2026-11-01' AND '2026-11-30' LIMIT 1",
      ).id;
      refuses(
        () => reverseJournal(books(), j, { reason: "Late" }),
        409,
        /is closed/,
      );
    } finally {
      free();
    }
  }));

test("a memo makes no journal and does not count as open", () =>
  inside(() => {
    openBooks();
    const q = sent("site.post.hindrance_claim", {
      amountPaise: 450000,
      wbsCode: wbs,
      memo: true,
    });
    run();
    assert.deepEqual(
      [queueRow(q.id).state, queueRow(q.id).journal_id, logRow(q.id).result],
      ["PICKED", null, "MEMO"],
    );
    const open = rulesHealth(now, actor(lakshmi)).rules.find(
      (r) => r.key === "POSTED_ONCE",
    );
    assert.equal(
      open.count,
      row("SELECT count(*) n FROM core_posting_queue WHERE state<>'PICKED'").n,
    );
  }));

test("a rule that leaves out a figure or does not balance posts nothing", () =>
  inside(() => {
    openBooks();
    const rule = (lines) =>
        agreed(
          ask({
            reason: "Test",
            items: [
              {
                kind: "POSTING_RULE",
                key: "bill.post.client_bill_certified",
                values: { lines, effectiveFrom: "2026-04-01" },
              },
            ],
          }),
        ),
      bill = (docId) =>
        sent("bill.post.client_bill_certified", {
          docId,
          amountPaise: 100,
          party: "CL-LDL",
          taxSplit: { receivable: 90, retention: 10 },
        }),
      dr = { side: "DR", account: "140001", figure: "receivable" },
      cr = { side: "CR", account: "400001", figure: "value" };
    rule([dr, cr]);
    const a = bill("a");
    run();
    assert.deepEqual(why(a.id).slice(0, 3), [
      "FAILED",
      "FIGURE",
      { figure: "retention", event: "bill.post.client_bill_certified" },
    ]);
    rule([dr, cr, { side: "CR", account: "140002", figure: "retention" }]);
    const b = bill("b");
    run();
    assert.deepEqual(why(b.id)[1], "BALANCE");
    assert.equal(
      all("SELECT 1 FROM fin_journals WHERE source_id IN ('a','b')").length,
      0,
    );
    // The rule itself is checked when it is asked for.
    for (const [lines, words] of [
      [[dr], /a debit and a credit/],
      [[dr, { ...cr, figure: "profit" }], /Choose the figure/],
      [[dr, { ...cr, account: "999999" }], /active account/],
      [[dr, { ...cr, by: "LUCK" }], /comes from/],
    ])
      refuses(() => rule(lines), 422, words);
  }));

// ---------- the journal ----------
test("a posted journal is never changed, not even in the database; a reversal is a journal of its own", () =>
  inside(() => {
    openBooks();
    run();
    const j = row("SELECT * FROM fin_journals WHERE source_no='GRN-0001'"),
      [line] = linesOf(j.id);
    for (const sql of [
      "UPDATE fin_journals SET debit_paise=1,credit_paise=1 WHERE id='" +
        j.id +
        "'",
      "DELETE FROM fin_journals WHERE id='" + j.id + "'",
      "UPDATE fin_journal_lines SET debit_paise=1 WHERE id='" + line.id + "'",
      "DELETE FROM fin_journal_lines WHERE id='" + line.id + "'",
      "INSERT INTO fin_journal_lines(id,company_id,created_at,created_by,updated_at,updated_by,journal_id,line_no,account_id,debit_paise,rule_side) VALUES('z','CLS','x','x','x','x','" +
        j.id +
        "',3,'" +
        line.account_id +
        "',5,'DR')",
    ])
      assert.throws(() => db.exec(sql), /never changed/, sql);
    // A journal that does not balance is refused by the service and the database.
    const s = books(),
      account = (code) =>
        row("SELECT id FROM fin_accounts WHERE code=?", code).id,
      wrong = {
        kind: "POSTING",
        projectId: lake,
        postingDate: "2026-12-10",
        module: "fin",
        sourceType: "T",
        sourceId: "t",
        sourceNo: "T",
        sourceKey: "t",
        narration: "Test",
        lines: [
          { accountId: account("130001"), debitPaise: 100 },
          { accountId: account("230006"), creditPaise: 99 },
        ],
      };
    refuses(() => writeJournal(s, wrong), 422, /equal/);
    const back = reverseJournal(s, j.id, {
      reason: "Entered for the wrong store",
    });
    assert.deepEqual(entry(back.id), [
      ["130001", "Cr", 40600000],
      ["230006", "Dr", 40600000],
    ]);
    const page = oneJournal(now, actor(lakshmi), j.id);
    assert.deepEqual(
      [page.reversedBy.number, page.debitPaise, page.lines[1].partner],
      [back.number, 40600000, "Sai Krishna Aggregates"],
    );
    refuses(
      () => reverseJournal(s, j.id, { reason: "Again" }),
      409,
      /reversed already/,
    );
    refuses(
      () => reverseJournal(s, back.id, { reason: "Again" }),
      409,
      /not reversed/,
    );
    refuses(
      () =>
        reverseJournal(
          s,
          row("SELECT id FROM fin_journals WHERE source_no='GRN-0002'").id,
          { reason: " " },
        ),
      422,
      /reason/,
    );
    // Each write has its line in the edit log.
    assert.ok(
      row(
        "SELECT 1 x FROM core_audit WHERE entity='fin_journals' AND record_id=?",
        back.id,
      ),
    );
    assert.ok(
      row(
        "SELECT 1 x FROM core_audit WHERE entity='fin_journal_lines' AND record_id=?",
        line.id,
      ),
    );
    // The numbers of the year follow each other without a gap.
    const numbers = all("SELECT number FROM fin_journals")
      .map((r) => Number(r.number.split("/").at(-1)))
      .sort((a, b) => a - b);
    assert.deepEqual(
      numbers,
      numbers.map((_, i) => i + 1),
    );
  }));

test("a replay shows first, and makes the journals again after both approvals", () =>
  inside(() => {
    openBooks();
    run();
    const q = {
        event: "shut.loss.valued",
        from: "2026-12-01",
        to: "2026-12-31",
      },
      old = row("SELECT * FROM fin_journals WHERE source_no='SHM-0012'");
    assert.equal(dryRun(now, actor(naveen), q).count, 0);
    agreed(
      ask({
        reason: "The loss of the site stands with the site overheads",
        items: [
          {
            kind: "POSTING_RULE",
            key: "shut.loss.valued",
            values: {
              effectiveFrom: "2026-04-01",
              lines: [
                { side: "DR", account: "560007", figure: "value" },
                { side: "CR", account: "100008", figure: "value" },
              ],
            },
          },
        ],
      }),
    );
    const dry = dryRun(now, actor(naveen), q);
    assert.deepEqual(
      [
        dry.looked,
        dry.count,
        dry.amountPaise,
        dry.rows[0].before[0].account,
        dry.rows[0].after[0].account,
      ],
      [1, 1, 740000, "560011", "560007"],
    );
    // The dry run wrote nothing.
    assert.equal(
      all("SELECT 1 FROM fin_journals WHERE source_no='SHM-0012'").length,
      1,
    );
    const request = () =>
        replayRequest(now, actor(naveen), {
          ...q,
          print: dry.print,
          reason: "New version of the rule",
        }),
      change = ask(request());
    assert.equal(change.state, "SUBMITTED");
    assert.equal(
      all("SELECT 1 FROM fin_journals WHERE source_no='SHM-0012'").length,
      1,
    );
    decide(lakshmi, change.id);
    assert.equal(
      all("SELECT 1 FROM fin_journals WHERE source_no='SHM-0012'").length,
      1,
    );
    decide("suresh.b", change.id);
    const [, back, again] = all(
      "SELECT * FROM fin_journals WHERE source_no='SHM-0012' ORDER BY number",
    );
    assert.deepEqual(
      [back.kind, back.reverses_id, again.kind, again.posting_no],
      ["REVERSAL", old.id, "POSTING", 2],
    );
    assert.deepEqual(entry(again.id)[0], ["560007", "Dr", 740000]);
    assert.equal(balanceOf(books(), "560011"), 0);
    assert.equal(balanceOf(books(), "560007"), 740000);
    assert.equal(
      row("SELECT journal_id j FROM core_posting_queue WHERE doc_no='SHM-0012'")
        .j,
      again.id,
    );
    assert.equal(dryRun(now, actor(naveen), q).count, 0);
    // An old dry run commits nothing.
    refuses(() => ask(request()), 409, /Nothing changes/);
  }));

// ---------- coverage, match and rights ----------
test("the coverage names each event with its rule, and an event nobody registered", () =>
  inside(() => {
    openBooks();
    run();
    const page = () => coverage(now, actor(lakshmi), { month: "2026-12" }),
      find = (e) => page().rows.find((r) => r.event === e);
    assert.equal(page().rows.length, postingEvents.size + awaitedEvents.size);
    assert.deepEqual(
      [
        find("inv.grn.posted").state,
        find("inv.grn.posted").posted,
        find("inv.grn.posted").rule.version,
      ],
      ["COVERED", 2, 1],
    );
    assert.equal(find("site.post.hindrance_claim").state, "MEMO");
    assert.equal(find("pay.contractor.approved").state, "NOT_COVERED");
    assert.deepEqual(
      [find("rmc.month.closed").state, find("rmc.month.closed").act],
      [
        "AWAITED",
        "Accounts names the accounts that the power, the staff and the machines of the plant are taken from",
      ],
    );
    defineEvent("test.money.moved", { module: "test", money: true });
    const q = sent("test.money.moved", { amountPaise: 5 });
    run();
    assert.deepEqual(
      [find("test.money.moved").state, find("test.money.moved").failed],
      ["UNKNOWN", 1],
    );
    assert.equal(page().counts.unknown, 1);
    assert.equal(why(q.id)[1], "NO_RULE");
  }));

test("the match reads the module, not the queue: a paper that was never sent shows", () =>
  inside(() => {
    openBooks();
    run();
    const month = { month: "2026-12" },
      inv = () =>
        moduleMatch(now, actor(lakshmi), month).rows.find(
          (r) => r.module === "inv",
        );
    // Detail, summary and books are the same to the paisa.
    const slips = row(
        "SELECT sum(amount_paise) n FROM inv_issue_slips WHERE state='POSTED' AND posted_on LIKE '2026-12%'",
      ).n,
      grns = row(
        "SELECT sum(amount_paise) n FROM inv_grns WHERE posted_on LIKE '2026-12%'",
      ).n,
      moved = row("SELECT sum(value_paise) n FROM inv_transfer_lines").n;
    assert.deepEqual(
      [inv().state, inv().modulePaise, inv().booksPaise],
      ["EQUAL", slips + grns + moved, slips + grns + moved],
    );
    const open = moduleMatch(now, actor(lakshmi), {
      ...month,
      module: "inv",
    }).rows.find((r) => r.module === "inv");
    assert.equal(
      open.list.reduce((n, p) => n + p.modulePaise, 0),
      inv().modulePaise,
    );
    // The slip of 30 Nov is in November, the one of 1 Dec in December.
    db.exec(
      "UPDATE inv_issue_slips SET posted_on='2026-11-30' WHERE reference='ISS-0003'",
    );
    assert.ok(
      moduleMatch(now, actor(lakshmi), { month: "2026-11" }).rows.some(
        (r) => r.module === "inv" && r.papers === 1,
      ),
    );
    db.exec(
      "UPDATE inv_issue_slips SET posted_on='2026-12-01' WHERE reference='ISS-0003'",
    );
    db.exec(
      "UPDATE inv_grns SET amount_paise=amount_paise+1 WHERE reference='GRN-0001'",
    );
    assert.deepEqual(
      [inv().state, inv().differencePaise, inv().list[0].no],
      ["DIFFERENT", 1, "GRN-0001"],
    );
  }));

test("each route asks its right, its project and hides salaries", async () => {
  const [site, manager, cfo] = await Promise.all(
    ["kiran.j", lakshmi, "suresh.b"].map((x) => login(x)),
  );
  for (const path of [
    "coverage",
    "module-match",
    "failed",
    "defaults",
    "replay",
  ])
    await site("fin/postings/" + path, "GET", undefined, 403);
  await site("fin/journals", "GET", undefined, 403);
  await site("fin/journals/none", "GET", undefined, 403);
  await site("fin/postings/run", "POST", {}, 403);
  await site("fin/postings/failed/none/repost", "POST", {}, 403);
  // The CFO reads and approves. The posting itself belongs to Accounts.
  await cfo("fin/postings/run", "POST", {}, 403);
  await cfo("fin/postings/coverage");
  await manager(
    "fin/postings/module-match?month=2026-13",
    "GET",
    undefined,
    422,
  );
  await manager("fin/postings/failed?projectId=ZZ-9", "GET", undefined, 403);
  await manager("fin/postings/failed/none/repost", "POST", {}, 404);
  await manager("fin/journals/none", "GET", undefined, 404);
  await manager(
    "fin/postings/defaults",
    "POST",
    { from: "no", reason: "x" },
    422,
  );
  await manager(
    "fin/postings/replay?event=inv.grn.posted&from=2026-12-31&to=2026-12-01",
    "GET",
    undefined,
    422,
  );
  inside(() => {
    openBooks();
    run();
    const pay = (who) =>
        moduleMatch(now, actor(who), { month: "2026-11" }).rows.find(
          (r) => r.module === "pay",
        ),
      slip = row("SELECT id FROM fin_journals WHERE source_no='PAY-0014'").id;
    assert.deepEqual(
      [pay(lakshmi).modulePaise, pay(lakshmi).booksPaise],
      [8500000, 8500000],
    );
    // Naveen K does not see salaries, so the figure does not leave the server.
    assert.deepEqual(
      [pay(naveen).hidden, pay(naveen).modulePaise, pay(naveen).state],
      [true, null, "EQUAL"],
    );
    refuses(() => oneJournal(now, actor(naveen), slip), 403, /salaries/);
    assert.equal(oneJournal(now, actor(lakshmi), slip).debitPaise, 4800000);
    // Not through the reason of a failed one, and not through a replay.
    agreed(
      ask({
        reason: "Test",
        items: [
          {
            kind: "POSTING_RULE",
            key: "pay.run.approved",
            values: {
              effectiveFrom: "2026-04-01",
              lines: [
                { side: "DR", account: "530001", figure: "gross" },
                { side: "CR", account: "240002", figure: "net" },
                { side: "DR", account: "240016", figure: "deductions" },
              ],
            },
          },
        ],
      }),
    );
    const q = sent("pay.run.approved", {
      docId: doc("PAY-0014"),
      docNo: "PAY-0014",
      amountPaise: 4550000,
    });
    run();
    assert.equal(why(q.id)[1], "BALANCE");
    const facts = (who) =>
        failedPostings(now, actor(who)).rows.find(
          (r) => r.event === "pay.run.approved",
        ),
      replay = (who) =>
        dryRun(now, actor(who), {
          event: "pay.run.approved",
          from: "2026-11-01",
          to: "2026-11-30",
        });
    assert.equal(facts(lakshmi).facts.debitPaise, 5050000);
    assert.deepEqual(
      [facts(naveen).amountPaise, facts(naveen).facts],
      [null, { event: "pay.run.approved" }],
    );
    assert.equal(replay(lakshmi).held[0].facts.debitPaise, 5050000);
    assert.equal(replay(naveen).held[0].facts.debitPaise, undefined);
  });
});
