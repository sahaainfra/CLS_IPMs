import baseline from "../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import {
  bridge,
  inside,
  lake,
  moment,
  refuses,
  row,
} from "./helpers/receipts.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { ledger } from "../src/server/modules/bud/ledger.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { live } from "../src/server/modules/ctr/materialRecons.js";
import { statement } from "../src/server/modules/ctr/statements.js";
import {
  listSubReports,
  subReportData,
} from "../src/server/modules/ctr/subReports.js";
import { subReportFile } from "../src/server/modules/ctr/subReportFiles.js";
import { store } from "../src/server/modules/updates/store.js";
import { subReportGroups, subReports } from "../src/shared/subReports.js";
const now = withCtr(moment("2026-12-18T06:30:00Z"));
seedMaterial(now);
const lakshmi = actor("lakshmi.v"),
  period = { from: "2026-12-01", to: "2026-12-18" };
const run = (key, q = {}, who = lakshmi) =>
  subReportData(now, who, key, { ...period, ...q });
const idOf = (table, reference) =>
  row(`SELECT id FROM ${table} WHERE reference=?`, reference).id;
const papers = {
  "work-comparison": ["proc_comparisons", "CS-0024"],
  "work-order-print": ["ctr_work_orders", "WOP-0002"],
  "measurement-sheet": ["ctr_measurements", "JMS-0002"],
  "ra-bill-print": ["ctr_bills", "SRA-0002"],
};
const asked = (r) =>
  r.asks === "one"
    ? { id: idOf(...papers[r.key]) }
    : r.asks === "project"
      ? { projectId: lake }
      : {};
const downloads = () =>
  row("SELECT count(*) AS n FROM core_report_signoffs WHERE deleted_at IS NULL")
    .n;
const add = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const wordsOf = (pages) =>
  pages.pages
    .flatMap((p) => p.ops)
    .filter((o) => o.t === "text")
    .map((o) => o.s)
    .join(" ");

test("the 27 reports are in their five groups", () => {
  assert.equal(subReports.length, 27);
  assert.equal(new Set(subReports.map((r) => r.logKey)).size, 27);
  const { reports, statements, parties, orders } = listSubReports(now, lakshmi);
  assert.equal(reports.length, 27);
  assert.deepEqual([...new Set(reports.map((r) => r.group))], subReportGroups);
  assert.equal(statements, true);
  assert.deepEqual(
    parties.map((p) => p.name),
    [
      "Bhavani Constructions",
      "Godavari Bridge Erectors",
      "Krishna Piling",
      "Sri Ganga Earthworks",
    ],
  );
  assert.equal(orders.length, 5);
});
// Parts of the list, so that a report that fails names itself.
for (const group of subReportGroups)
  test(`${group}: each report makes an Excel file and a PDF without a fault, and is in the log`, async () => {
    for (const r of subReports.filter((x) => x.group === group)) {
      const q = { projectId: "all", ...period, ...asked(r) },
        before = downloads();
      const pages = await subReportFile(now, lakshmi, r.key, {
        ...q,
        format: "pdf",
        view: "pages",
      });
      assert.ok(pages.pages.length, r.key);
      assert.equal(pages.faults, 0, r.key);
      assert.equal(downloads(), before, r.key + " preview");
      const pdf = await subReportFile(now, lakshmi, r.key, {
          ...q,
          format: "pdf",
        }),
        xlsx = await subReportFile(now, lakshmi, r.key, {
          ...q,
          format: "xlsx",
        });
      assert.equal(Buffer.from(pdf.bytes).subarray(0, 4).toString(), "%PDF", r.key);
      assert.equal(xlsx.bytes.subarray(0, 2).toString(), "PK", r.key);
      assert.ok(downloads() >= before + 2, r.key + " log");
    }
  });
test("the last download shows who and when", () => {
  const { reports } = listSubReports(now, lakshmi);
  for (const r of reports) assert.equal(r.last?.name, "Lakshmi V", r.key);
});
test("the RA bill register adds up the bills of December", () => {
  const x = run("ra-bill-register");
  const [one, two] = ["SRA-0001", "SRA-0002"].map((b) =>
    x.rows.find((r) => r.bill === b),
  );
  assert.deepEqual(
    [one.gross, one.net, one.status],
    [32485000, 27336449, "Waiting with Lakshmi V"],
  );
  assert.deepEqual(
    [two.gross, two.net, two.due],
    [118020000, 114420000, "16 Jan 2027"],
  );
  assert.match(two.status, /^On hold: Bank change/);
  assert.deepEqual(
    [x.totals.gross, x.totals.gst, x.totals.deductions, x.totals.net],
    [150505000, 27090900, 35839451, 141756449],
  );
  const { g, n } = row(
    "SELECT sum(gross_paise) g,sum(net_paise) n FROM ctr_bills WHERE deleted_at IS NULL",
  );
  assert.deepEqual([x.totals.gross, x.totals.net], [g, n]);
});
test("the deductions, TDS and GST of December", () => {
  const { totals: d, rows } = run("deductions-summary");
  assert.deepEqual(
    [d.retention, d.advance, d.material, d.notes, d.tds, d.cess, d.total],
    [7525250, 15050500, 4698551, 4050000, 3010100, 1505050, 35839451],
  );
  assert.deepEqual(
    rows.map((r) => [r.firm, r.month]),
    [
      ["Bhavani Constructions", "Dec 2026"],
      ["Krishna Piling", "Dec 2026"],
    ],
  );
  const tax = run("tds-and-gst");
  assert.deepEqual(
    [
      tax.totals.base,
      tax.totals.tds,
      tax.totals.cgst,
      tax.totals.sgst,
      tax.totals.igst,
    ],
    [150505000, 3010100, 13545450, 13545450, 0],
  );
  assert.ok(tax.rows.every((r) => r.rate === "2.00 %" && r.gstRate === "18.00 %"));
  assert.match(tax.notes, /confirmed by the tax adviser/);
});
test("retention and advances as Finance holds them", () => {
  const r = run("retention-register");
  assert.equal(r.totals.held, 150947000);
  assert.equal(run("retention-register", { projectId: lake }).totals.held, 79097500);
  assert.equal(
    run("retention-register", { projectId: bridge }).totals.held,
    71849500,
  );
  const due = r.rows.find((x) => x.due);
  assert.deepEqual([due.next, due.due], [11240000, "31 Dec 2026"]);
  const a = run("advance-register");
  assert.equal(a.totals.left, 77094000);
  assert.deepEqual(
    a.rows.map((x) => [x.firm, x.left]).slice(0, 2),
    [
      ["Bhavani Constructions", 52773000],
      ["Krishna Piling", 24321000],
    ],
  );
  assert.equal(
    a.rows.find((x) => x.firm === "Krishna Piling").status,
    "Ends in 72 days",
  );
});
test("budget and subcontracts agree with the ledger of the project", () => {
  const x = run("budget-vs-subcontract", { projectId: bridge }),
    piles = x.rows.find((r) => r.wbs === "NH44-B.03.002");
  assert.deepEqual([piles.committed, piles.certified], [243210000, 118020000]);
  const g = {
      deps: now,
      actor: lakshmi,
      s: store(now, lakshmi),
      projectId: bridge,
    },
    book = ledger(g, { by: "wbs_cost_code" });
  for (const r of x.rows.filter((y) => y.wbs && y.code)) {
    const own = book.find((l) => l.code === r.wbs + " · " + r.code);
    assert.equal(
      r.committed + r.certified + r.others,
      own.committed + own.actual,
      r.wbs,
    );
    assert.equal(r.balance, own.balance, r.wbs);
  }
});
test("the account of a work order is its bills less deductions less payments", () => {
  const { rows } = run("subcontractor-account");
  for (const r of rows)
    assert.equal(r.balance, r.gross + r.gst - r.deductions, r.order);
  const pile = rows.find((r) => r.order === "WOP-0002"),
    x = statement(now, {
      actor: lakshmi,
      params: { kind: "account" },
      query: {
        projectId: bridge,
        subcontractorId: row(
          "SELECT subcontractor_id AS id FROM ctr_work_orders WHERE reference='WOP-0002'",
        ).id,
        to: "2026-12-18",
      },
    });
  assert.equal(pile.balance, x.closing);
  assert.equal(pile.retention, x.held.retention);
  assert.equal(pile.advance, x.held.advance);
  assert.equal(pile.paid, "—");
});
test("the material account is the one of the work order", () => {
  const { rows } = run("material-account", { projectId: lake }),
    own = live(now, {
      actor: lakshmi,
      params: { id: idOf("ctr_work_orders", "WOP-0001") },
    }).rows;
  assert.deepEqual(
    rows.map((r) => [r.item, r.excess, r.recovery]),
    own.map((r) => [r.name, (r.excess / 1000).toFixed(3), r.recovery]),
  );
  assert.equal(add(rows, "recovery"), 4698551);
});
test("a subcontractor or a work order narrows a report, a wrong pair is refused", () => {
  const order = row(
    "SELECT id,subcontractor_id AS firm FROM ctr_work_orders WHERE reference='WOP-0002'",
  );
  for (const key of [
    "ra-bill-register",
    "work-order-register",
    "measurement-register",
    "debit-note-register",
    "advance-register",
    "retention-register",
    "deductions-summary",
    "payments-due-and-holds",
    "compliance-and-holds",
    "labour-deployment",
  ])
    for (const q of [
      { subcontractorId: order.firm },
      { workOrderId: "WOP-0002" },
    ]) {
      const { rows } = run(key, q);
      assert.ok(rows.length, key);
      assert.ok(
        rows.every((r) => r.firm === "Krishna Piling"),
        key,
      );
    }
  refuses(
    () =>
      run("work-order-register", {
        subcontractorId: order.firm,
        workOrderId: "WOP-0001",
      }),
    422,
    /work order of this subcontractor/,
  );
});
test("one document carries the names of its approval", async () => {
  const pages = await subReportFile(now, lakshmi, "ra-bill-print", {
      id: "SRA-0002",
      format: "pdf",
      view: "pages",
    }),
    words = wordsOf(pages);
  assert.match(words, /Mounika S/);
  assert.match(words, /On hold|on hold/);
  await subReportFile(now, lakshmi, "ra-bill-print", {
    id: "SRA-0002",
    format: "xlsx",
  });
  const saved = row(
    "SELECT * FROM core_report_signoffs WHERE report_key='ctr-ra-bill-print' ORDER BY rowid DESC LIMIT 1",
  );
  assert.match(saved.approved_by_json, /Venkat S/);
  assert.match(saved.authorised_by_json, /Lakshmi V/);
});
test("PAN, bank and guarantee numbers are masked in every report", () => {
  const secret = db
    .prepare("SELECT pan FROM ctr_subcontractors WHERE pan IS NOT NULL")
    .all()
    .map((r) => r.pan)
    .filter((p) => p.length > 6);
  assert.ok(secret.length);
  for (const r of subReports.filter((x) => !x.asks || x.asks === "period")) {
    const text = JSON.stringify(run(r.key));
    for (const pan of secret) assert.ok(!text.includes(pan), r.key);
    assert.doesNotMatch(text, /\b\d{9,18}\b(?!,"|\})/, r.key);
  }
  assert.match(run("advance-register").rows[0].guarantee, /•••• \d{4}$/);
});
test("amounts and rates stay out without the right to see cost", () => {
  const right = "ctr.statement.view",
    roles = baseline[right];
  baseline[right] = roles.filter((r) => r !== "PM");
  try {
    const pm = actor("ramesh.p"),
      x = run("retention-register", { projectId: lake }, pm);
    assert.ok(x.rows.length);
    assert.ok(!x.columns.some((c) => c.type === "money"));
    assert.ok(!("held" in x.rows[0]) && !("held" in x.totals));
    refuses(() => run("ra-bill-register", {}, pm), 403, /denied/);
  } finally {
    baseline[right] = roles;
  }
});
test("a switched off option hides its report", () =>
  inside(() => {
    db.prepare(
      "INSERT INTO ctr_options(id,company_id,project_id,key,value,reason,created_at,created_by,updated_at,updated_by) VALUES('try-1','CLS',NULL,'ctr.opt.balance_confirmation','false','Not used','2026','t','2026','t')",
    ).run();
    const { reports } = listSubReports(now, lakshmi);
    assert.ok(!reports.some((r) => r.key === "balance-confirmations"));
    refuses(() => run("balance-confirmations"), 403, /denied/);
  }));
test("a person without the right and a wrong question are refused", async () => {
  const kiran = await login("kiran.j");
  await kiran("ctr/sub-reports", "GET", undefined, 403);
  for (const r of subReports) {
    refuses(() => listSubReports(now, actor("kiran.j")), 403, /denied/);
    await kiran(
      "ctr/sub-reports/" + r.key + "?format=pdf",
      "GET",
      undefined,
      403,
    );
  }
  const ramesh = await login("ramesh.p"),
    ask = (path, status) =>
      ramesh("ctr/sub-reports/" + path, "GET", undefined, status);
  assert.equal((await ramesh("ctr/sub-reports")).reports.length, 27);
  await ask("ra-bill-register?projectId=NH44-B", 403);
  await ask("ra-bill-register?from=2026-12-18&to=2026-12-01", 422);
  await ask("nothing", 404);
  await ask("ra-bill-register?format=doc", 422);
  await ask("ra-bill-print?format=pdf", 422);
  await ask("ra-bill-print?format=pdf&id=SRA-0002", 403);
  await ask("measurement-abstract?format=pdf", 422);
  await ask("work-order-register?workOrderId=WOP-0002", 404);
  const file = await ramesh("ctr/sub-reports/ra-bill-register?format=pdf");
  assert.equal(file.subarray(0, 4).toString(), "%PDF");
});
