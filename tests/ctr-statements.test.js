import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import { messages, server } from "./helpers/auth.js";
import {
  bridge,
  inside,
  key,
  lake,
  moment,
  refuses,
  row,
} from "./helpers/receipts.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { budgetComparison } from "../src/server/modules/ctr/budgetComparison.js";
import {
  letterNeeds,
  listLetters,
  makeLetter,
  scheduledLetters,
} from "../src/server/modules/ctr/balanceLetters.js";
import { dashboard } from "../src/server/modules/ctr/dashboard.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import { quarterOf } from "../src/server/modules/ctr/statementRows.js";
import {
  statement,
  statementSheet,
} from "../src/server/modules/ctr/statements.js";
import { statementKinds } from "../src/shared/subStatements.js";
const at = (time) => withCtr(moment(time)),
  now = at("2026-12-18T06:30:00Z");
seedMaterial(now);
const firm = (name) =>
    row(
      "SELECT r.id FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id WHERE p.name=?",
      name,
    ).id,
  krishna = firm("Krishna Piling"),
  bhavani = firm("Bhavani Constructions");
const read = (kind, query = {}, who = "lakshmi.v", deps = now) =>
  statement(deps, { actor: actor(who), params: { kind }, query });
const people = new Map();
// One sign-in for each person of these tests.
const signed = (who) => {
  if (!people.has(who)) people.set(who, login(who));
  return people.get(who);
};
const add = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const pile = { projectId: bridge, subcontractorId: krishna };

test("the account runs from the opening to the closing and equals the dashboard", () => {
  const x = read("account", { ...pile, from: "2026-12-01", to: "2026-12-18" }),
    [opening, note, bill, closing] = x.rows;
  assert.equal(x.rows.length, 4);
  assert.equal(
    opening.description,
    "Before the ERP: certified ₹1,09,41,700.00 to RA 11; payments from Finance's opening balance",
  );
  assert.deepEqual(
    [opening.balance, opening.balanceWord],
    [null, "Not posted yet"],
  );
  assert.deepEqual(
    [note.document, note.taken, note.debit],
    ["SDN-0001", "SRA-0002", undefined],
  );
  assert.deepEqual(
    [bill.day, bill.document, bill.debit, bill.credit, bill.balance],
    ["2026-12-17", "SRA-0002", 24843600, 139263600, 114420000],
  );
  assert.match(
    bill.description,
    /^RA 12: gross ₹11,80,200\.00 \+ GST ₹2,12,436\.00; less retention ₹59,010\.00, advance ₹1,18,020\.00, debit note ₹36,000\.00, TDS ₹23,604\.00, labour cess ₹11,802\.00$/,
  );
  assert.equal(closing.balance, 114420000);
  assert.match(closing.hold, /bank change/i);
  assert.deepEqual(
    [x.held.retention, x.held.advance, x.held.guaranteeTo],
    [60609500, 24321000, "2027-02-28"],
  );
  const { balances } = dashboard(now, actor("lakshmi.v"), krishna, {
    projectId: bridge,
  }).rows[0];
  assert.equal(x.closing, balances.payable);
  assert.equal(x.held.retention, balances.retention);
  assert.equal(x.held.advance, balances.left);
  // PAN and bank numbers never leave whole.
  assert.match(x.subcontractor.pan, /^•••• .{4}$/);
});
test("what was before the period stands in the opening balance", () => {
  const x = read("account", {
    ...pile,
    from: "2026-12-18",
    to: "2026-12-18",
  });
  assert.equal(x.rows[0].balance, 114420000);
  assert.equal(x.rows.length, 2);
  assert.equal(x.closing, 114420000);
  assert.equal(
    read("account", { ...pile, from: "2026-12-01", to: "2026-12-16" }).closing,
    0,
  );
});
test("an advance does not change what is payable, a release adds to it, a payment takes from it", () =>
  inside(() => {
    const id = (sql) => db.prepare(sql).run();
    const order = row(
      "SELECT id FROM ctr_work_orders WHERE reference='WOP-0002'",
    ).id;
    const base =
      "company_id,project_id,created_at,created_by,updated_at,updated_by,";
    const values = `'CLS','${bridge}','2026','t','2026','t',`;
    id(
      `INSERT INTO ctr_advances(id,${base}reference,work_order_id,kind,amount_paise,state,approved_on) VALUES('try-a',${values}'SAD-0900','${order}','MATERIAL',5000000,'APPROVED','2026-12-18')`,
    );
    id(
      `INSERT INTO ctr_retention_releases(id,${base}reference,work_order_id,kind,amount_paise,state,approved_on) VALUES('try-r',${values}'RTR-0900','${order}','RETENTION',1000000,'APPROVED','2026-12-18')`,
    );
    id("UPDATE ctr_bills SET paid_paise=14420000 WHERE reference='SRA-0002'");
    const x = read("account", { ...pile, to: "2027-01-31" }, "lakshmi.v");
    assert.equal(x.closing, 114420000 + 1000000 - 14420000);
    assert.equal(x.held.advance, 24321000 + 5000000);
    assert.equal(x.held.retention, 60609500 - 1000000);
    const paid = read("billwise", { projectId: bridge }).rows[0];
    assert.deepEqual([paid.paid, paid.balance], [14420000, 100000000]);
  }));
test("every bill of the period with its own net, and Not posted yet until Finance posts", () => {
  const x = read("billwise", { from: "2026-12-01", to: "2026-12-18" });
  assert.deepEqual(
    x.rows.map((r) => [r.bill, r.net, r.status, r.paid, r.paidWord]),
    [
      ["SRA-0001", 27336449, "Waiting for approval", null, "Not posted yet"],
      ["SRA-0002", 114420000, "On hold", null, "Not posted yet"],
    ].sort(
      (a, b) =>
        (a[0] === "SRA-0002" ? -1 : 1) *
        (x.rows[0].bill === "SRA-0002" ? 1 : -1),
    ),
  );
  assert.deepEqual([x.totals.gross, x.totals.net], [150505000, 141756449]);
  for (const r of x.rows) {
    const bill = row(
      "SELECT gross_paise,net_paise FROM ctr_bills WHERE reference=?",
      r.bill,
    );
    assert.deepEqual([r.gross, r.net], [bill.gross_paise, bill.net_paise]);
    assert.equal(
      r.gross +
        r.gst -
        r.retention -
        r.advance -
        r.material -
        r.notes -
        r.tds -
        r.cess -
        r.other,
      r.net,
    );
  }
});
test("the work order equals the budget comparison, and tells the change that waits", () => {
  const x = read("workorder", { ...pile, workOrderId: "WOP-0002" }),
    service = budgetComparison(now, actor("lakshmi.v"), {
      projectId: bridge,
      by: "line",
      subcontractorId: krishna,
    }),
    [budget] = x.budget;
  assert.deepEqual(
    [x.totals.ordered, x.totals.billed, x.totals.balance, x.totals.usedBp],
    [1455400000, 1212190000, 243210000, 8329],
  );
  assert.deepEqual(
    [budget.total.budget, budget.total.left, budget.total.usedBp],
    [
      service.totals.budgetPaise,
      service.totals.leftPaise,
      service.totals.usedBp,
    ],
  );
  assert.deepEqual(x.waiting, [
    { order: "WOP-0002", revision: 1, paise: 86400000 },
  ]);
  assert.deepEqual(budget.waiting, {
    left: 78200000,
    usedBp: 9517,
    word: "CLOSE",
  });
});
test("retention, advances, recoveries, TDS and GST add up to their papers", () => {
  const adjusted = (code) =>
    row(
      "SELECT sum(a.amount_paise) n FROM ctr_bill_adjustments a JOIN ctr_bills b ON b.id=a.bill_id WHERE a.code=? AND a.deleted_at IS NULL AND b.state IN ('SUBMITTED','APPROVED')",
      code,
    ).n;
  assert.equal(read("retention", pile).totals.balance, 60609500);
  assert.equal(read("advance", pile).totals.balance, 24321000);
  assert.equal(read("advance", pile).guarantees[0].validTo, "2027-02-28");
  const back = read("recoveries");
  assert.deepEqual(
    back.rows.map((r) => [r.document, r.amount, r.bill]).sort(),
    [
      ["SDN-0001", 3600000, "SRA-0002"],
      ["SDN-0002", 450000, "SRA-0001"],
      ["SMR-0001", 4698551, "SRA-0001"],
    ],
  );
  assert.equal(back.totals.amount, adjusted("DEBIT") + adjusted("MATERIAL"));
  const tds = read("tds");
  assert.deepEqual(
    [tds.totals.base, tds.totals.tds, tds.rows[0].deposited, tds.adviser],
    [150505000, 3010100, "Not posted yet", true],
  );
  assert.equal(tds.totals.tds, adjusted("TDS"));
  assert.deepEqual(tds.quarters, [
    { name: "Q3 2026-27", base: 150505000, paise: 3010100 },
  ]);
  const gst = read("gst");
  assert.equal(gst.totals.ours, adjusted("CGST") + adjusted("SGST"));
  assert.equal(gst.totals.difference, 0);
  assert.deepEqual(gst.rows.map((r) => r.invoice).sort(), [
    "BC/RA-18/26-27",
    "KP/112/2026-27",
  ]);
});
test("the material account lists every slip and what the bills took back", () => {
  const x = read("material", { projectId: lake, subcontractorId: bhavani }),
    steel = x.rows.find((r) => r.kind === "ITEM" && r.unit === "MT"),
    slips = x.rows.filter((r) => r.kind === "ISSUE" && r.unit === "MT");
  assert.equal(add(slips, "issued"), steel.issued);
  assert.equal(steel.excess, 638);
  assert.equal(x.recovered[0].paise, 4698551);
  assert.ok(slips.every((r) => r.link.startsWith("/inv/issues")));
});
test("quarters follow the financial year", () => {
  assert.equal(quarterOf("2026-12-18"), "Q3 2026-27");
  assert.equal(quarterOf("2027-01-01"), "Q4 2026-27");
  assert.equal(quarterOf("2027-04-01"), "Q1 2027-28");
});
test("who may not read money is refused, and budget figures need their own right", () => {
  for (const [kind] of statementKinds) {
    refuses(() => read(kind, {}, "kiran.j"), 403, /./);
    refuses(() => read(kind, { projectId: bridge }, "pavan.r"), 403, /./);
  }
  refuses(() => read("account", { subcontractorId: "none" }), 404, /./);
  refuses(() => read("ledger"), 404, /./);
  refuses(
    () => read("account", { from: "2026-12-18", to: "2026-12-01" }),
    422,
    /./,
  );
});
test("each statement as a paper of the report kit, in the download log", async () => {
  const fin = await signed("lakshmi.v");
  for (const [kind] of statementKinds) {
    const query = new URLSearchParams({
      ...(kind === "material"
        ? { projectId: lake, subcontractorId: bhavani }
        : pile),
      from: "2026-12-01",
      to: "2026-12-18",
    });
    const pdf = await fin("ctr/statements/" + kind + "?format=pdf&" + query);
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF", kind);
    const book = await fin("ctr/statements/" + kind + "?format=xlsx&" + query);
    assert.equal(book.subarray(0, 2).toString(), "PK", kind);
  }
  assert.equal(
    row(
      "SELECT count(*) n FROM core_report_signoffs WHERE report_key='ctr-statement'",
    ).n,
    2 * statementKinds.length,
  );
  const paper = statementSheet(now, actor("lakshmi.v"), {
    ...pile,
    kind: "account",
  });
  assert.match(paper.notes, /retention ₹6,06,095\.00/);
  assert.ok(!JSON.stringify(paper).includes("DEMOB0008A"));
});
const post = (path, body) =>
  fetch(
    "http://127.0.0.1:" +
      server.address().port +
      "/api/v1/ctr/balance-answers" +
      path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  ).then(async (r) => ({ status: r.status, ...(await r.json()) }));
test("Finance sends the balance, and the subcontractor answers by link and code", async () => {
  const fin = await signed("lakshmi.v"),
    qs = await signed("mounika.s"),
    same = key();
  // The Quantity Surveyor makes a letter, and only Finance sends it.
  const letter = await qs(
    "ctr/balance-confirmations",
    "POST",
    { ...pile, asOf: "2026-12-18" },
    201,
    same,
  );
  assert.equal(
    (
      await qs(
        "ctr/balance-confirmations",
        "POST",
        { ...pile, asOf: "2026-12-18" },
        201,
        same,
      )
    ).id,
    letter.id,
  );
  assert.deepEqual(
    [letter.balance, letter.retention, letter.advance, letter.state],
    [114420000, 60609500, 24321000, "MADE"],
  );
  await qs(
    "ctr/balance-confirmations",
    "POST",
    { ...pile, asOf: "2026-12-18" },
    409,
  );
  await qs("ctr/balance-confirmations/" + letter.id + "/send", "POST", {}, 403);
  const sendKey = key(),
    before = messages.length,
    sent = await fin(
      "ctr/balance-confirmations/" + letter.id + "/send",
      "POST",
      {},
      200,
      sendKey,
    );
  await fin(
    "ctr/balance-confirmations/" + letter.id + "/send",
    "POST",
    {},
    200,
    sendKey,
  );
  assert.equal(messages.length, before + 1);
  const mail = messages.at(-1),
    link = mail.link.split("#statement?")[1];
  assert.equal(mail.kind, "balance-confirmation");
  assert.deepEqual([sent.state, sent.contact], ["SENT", "M Lalitha"]);
  // The link never stands in the database or in an answer.
  assert.ok(!JSON.stringify(sent).includes(link));
  assert.ok(
    !JSON.stringify({
      ...row("SELECT * FROM ctr_balance_confirmations WHERE id=?", letter.id),
    }).includes(link),
  );
  assert.equal((await post("/open", { token: "0".repeat(64) })).status, 404);
  assert.equal((await post("/open", {})).status, 404);
  const { data: open } = await post("/open", { token: link });
  assert.equal(open.balance, 114420000);
  assert.ok(!/bank change/i.test(JSON.stringify(open)));
  assert.ok(!JSON.stringify(open).includes("DEMOB0008A"));
  const no = {
    token: link,
    agreed: false,
    paise: 120000000,
    words: "GST of RA 11 is not in it",
  };
  assert.equal((await post("/answer", { ...no, code: "123456" })).status, 422);
  assert.equal((await post("/code", { token: link })).status, 200);
  const { code } = messages.at(-1);
  assert.equal(messages.at(-1).kind, "balance-confirmation-code");
  assert.equal((await post("/code", { token: link })).status, 429);
  assert.equal(
    (
      await post("/answer", {
        ...no,
        code: code === "111111" ? "222222" : "111111",
      })
    ).status,
    422,
  );
  assert.equal(
    (await post("/answer", { ...no, code, paise: null })).status,
    422,
  );
  const { data: said } = await post("/answer", { ...no, code });
  assert.equal(said.state, "NOT_AGREED");
  // The history of the letter tells who sent it and who answered, and no code.
  const told = await fin(
    "core/audit/record?size=100&entityType=ctr_balance_confirmations&entityId=" +
      letter.id,
  );
  const story = JSON.stringify(told);
  assert.match(story, /not agreed/);
  assert.match(story, /Lakshmi V/);
  assert.doesNotMatch(story, /link_check|code_check|link_until|figures_json/);
  assert.ok(!story.includes(link) && !story.includes(code));
  assert.equal((await post("/answer", { ...no, code })).status, 409);
  const after = await fin("ctr/balance-confirmations/" + letter.id);
  assert.deepEqual(
    [
      after.state,
      after.answer,
      after.difference,
      after.words,
      after.note.state,
    ],
    ["NOT_AGREED", 120000000, 5580000, no.words, "OPEN"],
  );
  // The note waits with Finance and the Quantity Surveyor until one closes it.
  for (const who of ["lakshmi.v", "mounika.s"])
    assert.ok(
      letterNeeds(now, actor(who), bridge).some((n) =>
        n.title.endsWith("The balance does not agree"),
      ),
      who,
    );
  await qs(
    "ctr/balance-confirmations/" + letter.id + "/close",
    "POST",
    {},
    422,
  );
  const closed = await qs(
    "ctr/balance-confirmations/" + letter.id + "/close",
    "POST",
    { words: "RA 11 was paid before the ERP" },
  );
  assert.equal(closed.note.state, "CLOSED");
  const pdf = await fin("ctr/balance-confirmations/" + letter.id + "/print");
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
});
test("Agreed tells Accounts, and a new link ends the old one", async () => {
  const fin = await signed("lakshmi.v"),
    letter = await fin(
      "ctr/balance-confirmations",
      "POST",
      { ...pile, asOf: "2026-12-17" },
      201,
    ),
    send = () =>
      fin("ctr/balance-confirmations/" + letter.id + "/send", "POST", {});
  await send();
  const first = messages.at(-1).link.split("#statement?")[1];
  await fin(
    "ctr/balance-confirmations/" + letter.id + "/send",
    "POST",
    {},
    429,
  );
  db.prepare(
    "UPDATE ctr_balance_confirmations SET sent_at='2026-01-01T00:00:00Z' WHERE id=?",
  ).run(letter.id);
  await send();
  const link = messages.at(-1).link.split("#statement?")[1];
  assert.equal((await post("/open", { token: first })).status, 404);
  await post("/code", { token: link });
  const { data } = await post("/answer", {
    token: link,
    agreed: true,
    code: messages.at(-1).code,
  });
  assert.deepEqual([data.state, data.answer], ["AGREED", 114420000]);
  const event = JSON.parse(
    row(
      "SELECT payload FROM wf_outbox WHERE event='ctr.balance.confirmed' ORDER BY created_at DESC",
    ).payload,
  );
  assert.deepEqual([event.docNo, event.projectId], [letter.reference, bridge]);
  // A link works for 30 days.
  db.prepare(
    "UPDATE ctr_balance_confirmations SET link_until='2026-01-01T00:00:00Z' WHERE id=?",
  ).run(letter.id);
  assert.equal((await post("/open", { token: link })).status, 404);
});
test("the run of a quarter makes one letter for each subcontractor who works", () =>
  inside(() => {
    const count = () =>
      row("SELECT count(*) n FROM ctr_balance_confirmations WHERE source='RUN'")
        .n;
    assert.equal(scheduledLetters(at("2026-12-18T06:30:00Z")), 0);
    const list = listLetters(now, { actor: actor("lakshmi.v") });
    assert.deepEqual(
      list.runs.map((r) => [r.project, r.every, r.due]),
      [
        [lake, "Every quarter", "2026-12-31"],
        [bridge, "Every quarter", "2026-12-31"],
      ].filter(([p]) => list.projects.some((x) => x.code === p)),
    );
    const switchTo = (k, value, project) =>
      db
        .prepare(
          "INSERT INTO ctr_options(id,company_id,project_id,created_at,created_by,updated_at,updated_by,key,value,reason) VALUES(?,'CLS',?,'2026','t','2026','t',?,?,'test')",
        )
        .run(k + project, project, k, value);
    // One project is switched off, the other follows the quarter.
    switchTo("ctr.opt.balance_confirmation", "false", lake);
    assert.equal(scheduledLetters(at("2026-12-31T06:30:00Z")), 1);
    assert.equal(count(), 1);
    assert.equal(scheduledLetters(at("2027-01-02T06:30:00Z")), 0);
    const { as_of, period_from, state } = row(
      "SELECT * FROM ctr_balance_confirmations WHERE source='RUN'",
    );
    assert.deepEqual(
      [as_of, period_from, state],
      ["2026-12-31", "2026-10-01", "MADE"],
    );
    refuses(
      () =>
        makeLetter(
          now,
          {
            actor: actor("lakshmi.v"),
            body: { projectId: lake, subcontractorId: bhavani },
          },
          key(),
        ),
      409,
      /switched off/,
    );
    // Every month instead.
    switchTo("ctr.balconf.quarterly", "0", bridge);
    assert.equal(scheduledLetters(at("2027-01-31T06:30:00Z")), 1);
  }));
