import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Secret, TOTP } from "otpauth";
import { actor, db, login } from "./helpers/catchup.js";
import {
  all,
  inside,
  itemRow,
  key,
  moment,
  photo,
  postIt,
  receive,
  refuses,
  row,
  storeId,
} from "./helpers/receipts.js";
import { entry, openBooks, run as postAll } from "./helpers/books.js";
import { digest } from "../src/server/platform/auth/crypto.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { files } from "../src/server/modules/core/files/service.js";
import { createBill, readBillPage, submitBill } from "../src/server/modules/fin/ap.js";
import { registerGstStatement } from "../src/server/modules/fin/apTax.js";
import { withShut } from "../src/server/modules/shut/index.js";
import { sendBill } from "../src/server/modules/shut/hireBills.js";
import { createChange } from "../src/server/modules/fin/changes.js";
import {
  askException,
  cancelCash,
  cashReport,
  enterCash,
  guardCash,
  listCash,
  payByBank,
  readCash,
} from "../src/server/modules/fin/cashLimit.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { balanceOf } from "../src/server/modules/fin/journals.js";
import { sealNumber } from "../src/server/modules/fin/kinds.js";
import { bandsOf, limitOn } from "../src/server/modules/fin/payLimits.js";
import { markCritical, toPay } from "../src/server/modules/fin/payments.js";
import {
  addChequeBook,
  addLine,
  bankFile,
  changeLine,
  clearLine,
  discardRun,
  dropLine,
  propose,
  readRun,
  registerCashForecast,
  releaseRun,
  returnLine,
  submitRun,
} from "../src/server/modules/fin/paymentRuns.js";
import { moduleMatch } from "../src/server/modules/fin/postingPages.js";
import { saveBank } from "../src/server/modules/mdm/partnerMaster.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { changeType } from "../src/shared/finance.js";
import { billEntity } from "../src/shared/payables.js";
import { blockedWords, exceptionType, runType } from "../src/shared/payments.js";
import { hireType } from "../src/shared/shuttering.js";
const lake = "LVR-A",
  road = "NH44-B",
  naveen = "naveen.k",
  lakshmi = "lakshmi.v",
  suresh = "suresh.b",
  ravi = "ravi.s",
  day = "2026-12-18",
  deps = withFinance(moment(day + "T06:00Z")),
  s = store(deps, { companyId: "CLS", userId: "system" }),
  session = "a session of the test";
let n = 0;
const picture = readFileSync(new URL("../seeds/demo/challan.png", import.meta.url));
// ---------- steps ----------
// An approval with the code that the person gave in this session.
function act(who, docType, docId, action = "approve", code = true) {
  const f = workflow(deps),
    a = actor(who),
    { taskId, review } = f.protocol(a, { docType, docId });
  if (code && review?.stepUp && action === "approve")
    store(deps, a).save("wf_factor_checks", {
      task_id: taskId,
      session_ref: digest(session),
      passed: 1,
    });
  return f.transition(a, taskId, "act", { action, comment: "Checked the paper" }, key(), session);
}
const limits = {
  CASH_PAYMENT: 1000000,
  CASH_TRANSPORT: 3500000,
  CASH_RECEIPT: 20000000,
  BAND_CFO: 100000000,
  BAND_DIR: 1000000000,
};
function setLimits(values = limits, from = "2026-04-01") {
  const c = createChange(
    deps,
    actor(naveen),
    {
      reason: "The limits of the test",
      items: [
        ...Object.entries(values).map(([code, amountPaise]) => ({
          kind: "PAY_LIMIT",
          key: code,
          values: { amountPaise, effectiveFrom: from, state: "ACTIVE" },
        })),
        ...(row("SELECT 1 FROM fin_cash_cases")
          ? []
          : [{ kind: "CASH_CASE", key: "BANK_CLOSED", values: { name: "The banks were closed", state: "ACTIVE" } }]),
      ],
    },
    key(),
  );
  act(lakshmi, changeType, c.id);
  act(suresh, changeType, c.id);
}
function bank(code, { changedOn = "2026-11-05", last4 = "118" + ++n, number = "00000" + last4 } = {}) {
  const a = actor(lakshmi);
  return atomic(db, () =>
    saveBank(
      { s: store(deps, a), deps, actor: a },
      code,
      {
        action: "ADD",
        primary: true,
        holder: "Payee " + code,
        ifsc: "HDFC0DEMO01",
        bank: "HDFC Bank",
        branch: "Main",
        type: "CURRENT",
        sealed: sealNumber(deps, number),
        last4: number.slice(-4),
        check: { state: "NAME_MATCHES", name: "Payee " + code, by: a.userId, on: changedOn },
      },
      { reference: "T" + n, day: changedOn, projectId: lake, source: "TEST" },
    ),
  );
}
const msme = (code) =>
  db
    .prepare(
      "UPDATE mdm_catalog SET details=json_set(details,'$.statutory',json_patch(coalesce(json_extract(details,'$.statutory'),'{\"gstins\":[]}'),'{\"msme\":{\"no\":\"UDYAM-TS-00-0000001\",\"category\":\"SMALL\"}}')) WHERE page='partners' AND code=?",
    )
    .run(code);
// An approved bill of the head office of an exact amount, by the services.
function bill(supplier, amountPaise, more = {}) {
  const b = createBill(
      deps,
      actor(naveen),
      {
        projectId: lake,
        kind: "DIRECT",
        supplier,
        invoiceNo: "P/" + ++n,
        invoiceDate: "2026-11-11",
        receivedOn: "2026-11-11",
        dueOn: day,
        expenseHead: "SITE",
        place: "HO",
        department: "Accounts",
        tdsCode: "",
        lines: [{ description: "Work of the test", costCode: "HOH-ADMIN", amountPaise, ...more.line }],
        totalPaise: amountPaise,
        ...more.bill,
      },
      key(),
    ),
    service = files(deps),
    f = service.generatedSitePhoto(actor(naveen), { projectId: lake, name: "invoice.png", purpose: "OTHER" }, picture, key());
  service.attach(
    actor(naveen),
    { entityType: billEntity, entityId: b.id, fileId: f.id, kind: "PROOF", caption: "Bill", purpose: "OTHER" },
    key(),
  );
  submitBill(deps, actor(naveen), b.id, key());
  if (more.approve !== false) for (const who of [ravi, lakshmi, suresh]) act(who, b.docType, b.id);
  return readBillPage(deps, actor(naveen), b.id);
}
const quiet = () =>
  db.exec("UPDATE fin_ap_bills SET state='WITHDRAWN' WHERE state IN ('SUBMITTED','APPROVED')");
const main = () => row("SELECT id FROM fin_bank_accounts WHERE is_main=1").id;
const proposeIt = (more = {}, who = naveen) =>
  propose(
    deps,
    actor(who),
    { payOn: day, limitPaise: 2500000000, projectId: "all", bankAccountId: main(), ...more },
    key(),
  );
const send = (id, who = naveen) => submitRun(deps, actor(who), id, key());
const see = (id, who = naveen) => readRun(deps, actor(who), id);
const release = (id, who) => releaseRun(deps, actor(who), id);
const names = (list) => list.map((l) => l.partnerCode);
const lineRow = (id) => row("SELECT * FROM fin_pay_lines WHERE id=?", id);
const scene = (run) =>
  inside(() => {
    quiet();
    setLimits();
    return run();
  });
const balance = (code, partner) =>
  balanceOf(s, code, { to: "2026-12-31", ...(partner && { partner }) });
// ---------- the proposal ----------
// Kurnool Equipment Hire with 220 hours billed and 212 logged, and the cement
// that came after: the run of the prompt to the paisa.
function story() {
  for (const code of ["SKA", "BHC", "DTT", "RSS", "SVT"]) bank(code);
  bank("KEH");
  for (const code of ["SKA", "BHC", "GCA"]) msme(code);
  markCritical(deps, actor(naveen), {
    projectId: lake,
    partnerCode: "DTT",
    reason: "Steel for slab 14",
    endsOn: "2026-12-31",
  });
  bill("SKA", 186240000);
  bill("BHC", 27336400, { bill: { receivedOn: "2026-11-25", invoiceDate: "2026-11-25", dueOn: "2027-01-05" } });
  bill("DTT", 3000000000);
  for (const amount of [210000000, 233000000, 200000000]) bill("RSS", amount);
  bill("SVT", 12600000);
  bill("PILING", 384650000);
  bill("KEH", 61600000, { approve: false });
}
test("the run of the prompt: MSME, Critical, by due date, ₹2,36,91,764.00, and the held ones outside the total", () =>
  scene(() => {
    story();
    db.prepare("UPDATE fin_ap_bills SET hold_reason='Hours differ by 8',held_by=?,held_on=? WHERE partner_code='KEH' AND state='SUBMITTED'").run(actor(lakshmi).userId, day);
    const r = proposeIt({ payOn: "2026-12-19", limitPaise: 10000000000 }),
      steel = r.lines.find((l) => l.partnerCode === "DTT"),
      now = changeLine(deps, actor(naveen), r.id, steel.id, { amountPaise: 1500000000, about: "Part, steel for slab 14" });
    assert.deepEqual(
      now.lines.map((l) => [l.priority, l.partnerCode, l.paidPaise]),
      [
        ["MSME", "SKA", 186240000],
        ["MSME", "BHC", 27336400],
        ["CRITICAL", "DTT", 1500000000],
        ["DUE", "RSS", 210000000],
        ["DUE", "RSS", 233000000],
        ["DUE", "RSS", 200000000],
        ["DUE", "SVT", 12600000],
      ],
    );
    assert.equal(now.totalPaise, 2369176400);
    assert.equal(
      now.totalPaise,
      now.lines.reduce((t, l) => t + l.paidPaise, 0),
    );
    assert.deepEqual(
      now.held.map((h) => [h.partnerName, h.key, h.amountPaise]).sort(),
      [
        ["Krishna Piling", "BANK", 384650000],
        ["Kurnool Equipment Hire", "DISPUTE", 61600000],
      ],
    );
    assert.equal(now.held.find((h) => h.key === "DISPUTE").words, "Hours differ by 8");
    // The cement came in after the proposal, and is added from the queue.
    const cement = bill("GCA", 421850000),
      late = see(r.id).late;
    assert.deepEqual(names(late), ["GCA"]);
    db.prepare("UPDATE fin_pay_runs SET limit_paise=2500000000 WHERE id=?").run(r.id);
    refuses(
      () => addLine(deps, actor(naveen), r.id, { source: "FIN_AP_BILL", sourceId: cement.id }),
      409,
      /Above the cash limit/,
    );
  }));
test("a line above the cash limit is left for the next run, and a smaller one behind it still goes", () =>
  scene(() => {
    for (const code of ["RSS", "SVT", "DTT"]) bank(code);
    bill("RSS", 50000000, { bill: { dueOn: "2026-12-10" } });
    bill("DTT", 80000000, { bill: { dueOn: "2026-12-12" } });
    bill("SVT", 12600000, { bill: { dueOn: "2026-12-15" } });
    const r = proposeIt({ limitPaise: 70000000 });
    assert.deepEqual(names(r.lines), ["RSS", "SVT"]);
    assert.deepEqual(r.left.map((l) => [l.partnerName, l.key]), [["Deccan TMT Traders", "LIMIT"]]);
    assert.equal(r.withinLimit, true);
    // The next run takes it, and not the two that wait in the first.
    const next = proposeIt();
    assert.deepEqual(names(next.lines), ["DTT"]);
  }));
test("what is not due yet waits, a bill of a marked supplier goes before, and the forecast can give the limit", () =>
  scene(() => {
    for (const code of ["RSS", "DTT"]) bank(code);
    bill("RSS", 5000000);
    bill("DTT", 6000000, { bill: { dueOn: "2027-01-20" } });
    const first = proposeIt();
    assert.deepEqual(first.left.map((l) => l.key), ["LATER"]);
    discardRun(deps, actor(naveen), first.id);
    refuses(() => proposeIt({ limitPaise: undefined }), 422, /cash limit of the day/);
    const end = registerCashForecast(() => 9000000);
    try {
      markCritical(deps, actor(naveen), { projectId: lake, partnerCode: "DTT", reason: "The crane stands without it", endsOn: "2026-12-20" });
      const r = proposeIt({ limitPaise: undefined });
      assert.deepEqual([r.limitPaise, r.limitFrom, names(r.lines)], [9000000, "FORECAST", ["DTT"]]);
      assert.equal(r.lines[0].priority, "CRITICAL");
    } finally {
      end();
    }
  }));
test("a later step registers the statutory dues, and they come before everything", async () => {
  const { registerPayable } = await import("../src/server/modules/fin/payments.js"),
    paper = {
      id: "gst-nov", no: "GSTR-3B Nov", about: "GST of November", project: lake,
      partner: { code: "SVT", name: "GST challan" }, totalPaise: 7000000, grossPaise: 7000000, taxPaise: 0, otherPaise: 0,
      day, receivedOn: day, dueOn: "2026-12-20", keptPaise: 0, holds: [], link: null,
    },
    end = registerPayable("FIN_STATUTORY", { label: "Statutory due", priority: "STATUTORY", list: () => [paper], one: () => paper });
  try {
    scene(() => {
      bank("SVT");
      bank("SKA");
      msme("SKA");
      bill("SKA", 9000000);
      assert.deepEqual(
        proposeIt().lines.map((l) => l.priority),
        ["STATUTORY", "MSME"],
      );
    });
  } finally {
    end();
  }
});
// ---------- the bank account of the payee ----------
test("a bank account that changed in the cooling days blocks the line, at the proposal and at the release", () =>
  scene(() => {
    bank("RSS", { changedOn: "2026-12-14" });
    bank("SVT");
    bill("RSS", 5000000);
    bill("SVT", 6000000);
    const r = proposeIt();
    assert.deepEqual(names(r.lines), ["SVT"]);
    assert.deepEqual(r.held.map((h) => [h.key, h.words]), [["BANK", "New bank account, no payment before the cooling days end"]]);
    send(r.id);
    act(lakshmi, runType, r.id);
    bank("SVT", { changedOn: "2026-12-17" });
    refuses(() => release(r.id, suresh), 409, /cooling days/);
    assert.equal(see(r.id).problems.length, 1);
    assert.equal(see(r.id).state, "APPROVED");
  }));
test("an account that nobody checked, and a payee without one, are held and never typed here", () =>
  scene(() => {
    bill("RSS", 5000000);
    refuses(() => proposeIt(), 409, /Nothing can be paid/);
    const q = toPay(deps, actor(naveen));
    assert.deepEqual(q.rows.map((r) => r.holds.map((h) => h.key)), [["ACCOUNT"]]);
    assert.equal(q.totals.readyPaise, 0);
  }));
// ---------- never twice ----------
test("a bill is never paid twice: one open proposal, part by part, and no more than what is left", () =>
  scene(() => {
    bank("RSS");
    const b = bill("RSS", 50000000),
      first = proposeIt();
    refuses(() => proposeIt(), 409, /Nothing can be paid/);
    refuses(
      () => changeLine(deps, actor(naveen), first.id, first.lines[0].id, { amountPaise: 50000001 }),
      422,
      /more than what is left/,
    );
    changeLine(deps, actor(naveen), first.id, first.lines[0].id, { amountPaise: 20000000 });
    // The rest waits until the first part is paid.
    refuses(() => proposeIt(), 409, /Nothing can be paid/);
    // The database refuses a second open line of the same paper by itself.
    const copy = { ...lineRow(first.lines[0].id), id: randomUUID(), position: 9 };
    assert.throws(
      () => db.prepare(`INSERT INTO fin_pay_lines(${Object.keys(copy).join()}) VALUES(${Object.keys(copy).map(() => "?").join()})`).run(...Object.values(copy)),
      /UNIQUE/,
    );
    send(first.id);
    act(lakshmi, runType, first.id);
    release(first.id, suresh);
    const second = proposeIt();
    assert.deepEqual(second.lines.map((l) => [l.sourceId, l.paidPaise]), [[b.id, 30000000]]);
  }));

// ---------- the approval protocol ----------
test("the bands: the Accounts Manager up to ₹10 lakh, the CFO above it, a Director above ₹1 crore", () =>
  scene(() => {
    for (const [paise, cfo, director] of [
      [100000000, false, false],
      [100000001, true, false],
      [1000000000, true, false],
      [1000000001, true, true],
    ])
      assert.deepEqual(bandsOf(s, paise, day), { cfo, director }, String(paise));
    bank("RSS");
    bill("RSS", 1000000100);
    const r = proposeIt();
    send(r.id);
    assert.equal(see(r.id).state, "SUBMITTED");
    for (const [who, state] of [[lakshmi, "SUBMITTED"], [suresh, "SUBMITTED"], [ravi, "APPROVED"]]) {
      act(who, runType, r.id);
      assert.equal(see(r.id).state, state);
    }
  }));
test("the bands are dated, and a band that is missing in the master leaves nobody out", () =>
  inside(() => {
    quiet();
    assert.deepEqual(bandsOf(s, 100, day), { cfo: true, director: true });
    setLimits();
    setLimits({ BAND_CFO: 50000000 }, "2027-01-01");
    assert.equal(limitOn(s, "BAND_CFO", day), 100000000);
    assert.equal(limitOn(s, "BAND_CFO", "2027-01-01"), 50000000);
    refuses(() => setLimits({ BAND_CFO: 60000000 }, "2026-06-01"), 422, /must start on or after/);
  }));
test("the maker never approves: a run of the Accounts Manager goes to the CFO, whatever its amount", () =>
  scene(() => {
    bank("RSS");
    bill("RSS", 5000000);
    const r = proposeIt({}, lakshmi);
    send(r.id, lakshmi);
    refuses(() => act(lakshmi, runType, r.id), 403, /maker/i);
    act(suresh, runType, r.id);
    assert.equal(see(r.id).state, "APPROVED");
    // The CFO approved it and Lakshmi V made it: neither of them releases.
    for (const who of [lakshmi, suresh]) refuses(() => release(r.id, who), 403, /third person/);
  }));
test("no approval goes without the one-time code, on any route", () =>
  scene(() => {
    bank("RSS");
    bill("RSS", 5000000);
    const r = proposeIt();
    send(r.id);
    refuses(() => act(lakshmi, runType, r.id, "approve", false), 403, /authenticator code/);
    assert.equal(see(r.id).state, "SUBMITTED");
    act(lakshmi, runType, r.id);
    assert.equal(see(r.id).state, "APPROVED");
  }));
test("what came up since holds the approval, and a run that was sent back is corrected and sent again", () =>
  scene(() => {
    bank("RSS");
    bank("SVT");
    bill("RSS", 5000000);
    bill("SVT", 120000000);
    const r = proposeIt();
    send(r.id);
    refuses(() => changeLine(deps, actor(naveen), r.id, r.lines[0].id, { amountPaise: 1 }), 409, /with the approvers/);
    bank("SVT", { changedOn: "2026-12-16" });
    refuses(() => act(lakshmi, runType, r.id), 409, /cooling days/);
    act(lakshmi, runType, r.id, "return");
    const back = see(r.id),
      line = back.lines.find((l) => l.partnerCode === "SVT");
    assert.equal(back.state, "RETURNED");
    dropLine(deps, actor(naveen), r.id, line.id, {});
    send(r.id);
    // The smaller run needs no CFO any more: the engine reads the new amount.
    act(lakshmi, runType, r.id);
    assert.deepEqual([see(r.id).state, see(r.id).totalPaise], ["APPROVED", 5000000]);
  }));
test("a refused run gives its papers free", () =>
  scene(() => {
    bank("RSS");
    bill("RSS", 5000000);
    const r = proposeIt();
    send(r.id);
    act(lakshmi, runType, r.id, "reject");
    assert.equal(see(r.id).state, "REJECTED");
    assert.equal(proposeIt().lines.length, 1);
  }));
// ---------- the release and the books ----------
const approved = (amount = 5000000, more = {}) => {
  bank("RSS");
  const b = bill("RSS", amount),
    r = proposeIt(more);
  send(r.id);
  act(lakshmi, runType, r.id);
  if (amount > 100000000) act(suresh, runType, r.id);
  return { b, r };
};
test("a third person releases, the bank file holds the full number, and every page the last four", () =>
  scene(() => {
    const { r, b } = approved();
    for (const who of [naveen, lakshmi]) refuses(() => release(r.id, who), 403, /third person|denied/);
    refuses(() => bankFile(deps, actor(suresh), r.id), 409, /not released/);
    const paid = release(r.id, suresh);
    assert.deepEqual([paid.state, paid.releasedBy, paid.releasedOn], ["RELEASED", "Suresh B", day]);
    refuses(() => release(r.id, suresh), 409, /released already/);
    const number = db.prepare("SELECT number_last4 FROM mdm_partner_banks WHERE partner_code='RSS' AND is_primary=1").get().number_last4,
      f = bankFile(deps, actor(suresh), r.id),
      rows = f.text.trim().split("\r\n");
    assert.equal(rows.length, 2);
    assert.match(rows[1], new RegExp('"00000118\\d*' + number.slice(-1) + '"'));
    assert.match(rows[1], /"50000.00"/);
    assert.ok(!JSON.stringify(see(r.id)).includes("00000118"), "no page has the number");
    refuses(() => bankFile(deps, actor(naveen), r.id), 403, /denied/);
    // Each reading of the number stands in the audit trail.
    assert.ok(
      all("SELECT * FROM core_audit WHERE entity='mdm_partner_banks'").some((x) => JSON.stringify(x).includes("Bank file " + r.number)),
    );
    // The bill says what became of it.
    assert.equal(readBillPage(deps, actor(naveen), b.id).state, "PAID");
  }));
test("the release enters the books once: the supplier is settled and our bank goes down, to the paisa", () =>
  inside(() => {
    openBooks();
    quiet();
    setLimits();
    const { r } = approved(7654321);
    postAll();
    const before = [balance("230001", "RSS"), balance("150002")];
    release(r.id, suresh);
    assert.equal(postAll().failed, 0);
    assert.equal(postAll().posted, 0);
    const line = see(r.id).lines[0],
      j = row("SELECT * FROM fin_journals WHERE source_type='FIN_PAYMENT_LINE' AND source_id=?", line.id);
    assert.deepEqual(entry(j.id).slice().sort(), [
      ["150002", "Cr", 7654321],
      ["230001", "Dr", 7654321],
    ]);
    const after = [balance("230001", "RSS"), balance("150002")];
    assert.deepEqual([Math.abs(after[0] - before[0]), Math.abs(after[1] - before[1])], [7654321, 7654321]);
    // The match of the month: the module against the books.
    const check = moduleMatch(deps, actor(lakshmi), { month: "2026-12" });
    assert.ok(!JSON.stringify(check).includes('"PRP/26-27/' + line.id));
    // A bill of the head office is not in the ledger of the project.
    assert.equal(row("SELECT 1 x FROM fin_payments WHERE reference=?", r.number + "-1"), undefined);
  }));
test("an approved hire bill of Shuttering is paid less its TDS, once, and settles the hirer", () =>
  inside(() => {
    openBooks();
    quiet();
    setLimits();
    bank("KEH");
    const hire = withShut(deps),
      { id } = row("SELECT id FROM shut_hire_bills WHERE bill_no='KEH/INV/1126'"),
      mine = () => toPay(deps, actor(naveen)).rows.find((r) => r.id === id),
      pass = (who) => {
        const f = workflow(hire),
          { taskId } = f.protocol(actor(who), { docType: hireType, docId: id });
        f.transition(actor(who), taskId, "act", { action: "approve", comment: "" }, key());
      };
    // A draft of Stores is no debt yet, and a bill that waits is shown with its hold.
    assert.equal(mine(), undefined);
    sendBill(hire, { actor: actor("naresh.p"), params: { id } }, key());
    assert.deepEqual(mine().holds.map((h) => h.key), ["APPROVAL"]);
    for (const who of ["ramesh.p", "lakshmi.v"]) pass(who);
    const b = row("SELECT * FROM shut_hire_bills WHERE id=?", id),
      net = b.total_paise - b.tds_paise;
    assert.ok(b.tds_paise > 0);
    assert.deepEqual(
      [mine().leftPaise, mine().taxPaise, mine().partnerCode, mine().dueOn, mine().holds],
      [net, b.tds_paise, "KEH", b.approved_on, []],
    );
    postAll();
    const owedBefore = balance("230004", "KEH"),
      r = proposeIt();
    assert.deepEqual(r.lines.map((l) => [l.source, l.settledPaise]), [[hireType, net]]);
    send(r.id);
    act(lakshmi, runType, r.id);
    release(r.id, suresh);
    assert.equal(postAll().failed, 0);
    const line = see(r.id).lines[0],
      j = row("SELECT * FROM fin_journals WHERE source_type='FIN_PAYMENT_LINE' AND source_id=?", line.id);
    assert.deepEqual(entry(j.id).slice().sort(), [
      ["150002", "Cr", net],
      ["230004", "Dr", net],
    ]);
    assert.equal(Math.abs(balance("230004", "KEH") - owedBefore), net);
    assert.equal(mine(), undefined);
    // The bank returns it: the bill is owed again.
    returnLine(deps, actor(lakshmi), line.id, { reason: "The account is closed", day });
    assert.equal(mine().leftPaise, net);
  }));
test("the bank sends the money back: reversed with its reason, owed again, and paid by the next run", () =>
  inside(() => {
    openBooks();
    quiet();
    setLimits();
    const { r, b } = approved();
    release(r.id, suresh);
    postAll();
    const bankNow = balance("150002"),
      line = see(r.id).lines[0];
    refuses(() => returnLine(deps, actor(suresh), line.id, { reason: "no" }), 422, /10 letters/);
    refuses(() => returnLine(deps, actor(naveen), line.id, { reason: "The account is closed" }), 403, /denied/);
    const back = returnLine(deps, actor(suresh), line.id, { reason: "The account of the payee is closed" });
    assert.equal(back.lines[0].state, "RETURNED");
    postAll();
    assert.equal(Math.abs(balance("150002") - bankNow), 5000000);
    assert.deepEqual(toPay(deps, actor(naveen)).rows.map((x) => [x.id, x.leftPaise]), [[b.id, 5000000]]);
    assert.equal(proposeIt().lines[0].paidPaise, 5000000);
  }));
test("the UTR comes once, and never stands on two payments", () =>
  scene(() => {
    const { r } = approved();
    const id = release(r.id, suresh).lines[0].id;
    refuses(() => clearLine(deps, actor(naveen), id, { reference: "x" }), 422, /UTR/);
    refuses(() => clearLine(deps, actor(naveen), id, { reference: "UTR000001", day: "2026-12-17" }), 422, /date/);
    assert.equal(clearLine(deps, actor(naveen), id, { reference: "utr000001" }).lines[0].reference, "UTR000001");
    refuses(() => clearLine(deps, actor(naveen), id, { reference: "UTR000002" }), 409, /cleared already/);
  }));
test("cheques come from the series of the account, each once, and the run waits when the series is empty", () =>
  scene(() => {
    bank("SVT");
    bill("SVT", 4000000);
    const { r } = approved(5000000, { mode: "CHEQUE" });
    refuses(() => release(r.id, suresh), 409, /Not enough cheques/);
    addChequeBook(deps, actor(lakshmi), { bankAccountId: main(), firstNo: 101, lastNo: 101 });
    refuses(() => release(r.id, suresh), 409, /Not enough cheques/);
    addChequeBook(deps, actor(lakshmi), { bankAccountId: main(), firstNo: 102, lastNo: 110 });
    refuses(() => addChequeBook(deps, actor(lakshmi), { bankAccountId: main(), firstNo: 105, lastNo: 120 }), 409, /already/);
    const paid = release(r.id, suresh);
    assert.deepEqual(paid.lines.map((l) => l.chequeNo).sort(), ["000101", "000102"]);
    assert.deepEqual(paid.cheques, { left: 8, next: "000103" });
    refuses(() => bankFile(deps, actor(suresh), r.id), 409, /cheques/);
  }));
test("who releases takes a line out with a reason, and never adds one", () =>
  scene(() => {
    bank("SVT");
    bill("SVT", 4000000);
    const { r } = approved(),
      line = see(r.id).lines.find((l) => l.partnerCode === "SVT");
    refuses(() => dropLine(deps, actor(suresh), r.id, line.id, {}), 422, /10 letters/);
    refuses(() => dropLine(deps, actor(lakshmi), r.id, line.id, { reason: "The supplier asked to wait" }), 403, /third person/);
    const now = dropLine(deps, actor(suresh), r.id, line.id, { reason: "The supplier asked to wait" });
    assert.deepEqual([now.totalPaise, now.dropped.length], [5000000, 1]);
    assert.equal(release(r.id, suresh).lines.length, 1);
  }));
// ---------- an advance ----------
function order(state = "APPROVED") {
  const o = { ...row("SELECT * FROM proc_orders WHERE reference='PO-0398'"), id: randomUUID(), reference: "PO-P" + ++n, state },
    l = { ...row("SELECT * FROM proc_order_lines WHERE order_id=(SELECT id FROM proc_orders WHERE reference='PO-0398')"), id: randomUUID(), order_id: o.id, taxable_paise: 100000000, event_id: null };
  for (const [table, r] of [["proc_orders", o], ["proc_order_lines", l]])
    db.prepare(`INSERT INTO ${table}(${Object.keys(r).join()}) VALUES(${Object.keys(r).map(() => "?").join()})`).run(...Object.values(r));
  return o;
}
test("an advance on an order: refused on a receipt without an order, its TDS at the payment, taken back by the next bill", () =>
  inside(() => {
    openBooks();
    quiet();
    setLimits();
    bank("RSS");
    bank("SKA");
    bill("RSS", 1000000);
    postAll();
    db.exec("UPDATE mdm_catalog SET details=json_set(details,'$.tds','194C') WHERE page='partners' AND code='SKA'");
    const o = order(),
      r = proposeIt(),
      add = (more) => addLine(deps, actor(naveen), r.id, { source: "PO_ADVANCE", orderId: o.id, amountPaise: 30000000, ...more }),
      grn = row("SELECT * FROM inv_grns WHERE project_id='LVR-A' LIMIT 1"),
      waiting = { ...grn, id: randomUUID(), reference: "GRN-P1", kind: "AWAITED", settled_on: null };
    db.exec("PRAGMA defer_foreign_keys=ON");
    db.prepare(`INSERT INTO inv_grns(${Object.keys(waiting).join()}) VALUES(${Object.keys(waiting).map(() => "?").join()})`).run(...Object.values(waiting));
    refuses(() => add({ grnId: waiting.id }), 409, /PO not ready/);
    refuses(() => add({ amountPaise: 100000001 }), 422, /value of the order/);
    refuses(() => add({ orderId: order("DRAFT").id }), 409, /not approved/);
    const line = add({}).lines.find((l) => l.source === "PO_ADVANCE");
    assert.ok(line.tdsPaise > 0);
    assert.equal(line.paidPaise, 30000000 - line.tdsPaise);
    send(r.id);
    act(lakshmi, runType, r.id);
    release(r.id, suresh);
    assert.equal(postAll().failed, 0);
    const j = row("SELECT * FROM fin_journals WHERE source_id=?", line.id);
    assert.deepEqual(entry(j.id).slice().sort(), [
      ["150002", "Cr", line.paidPaise],
      ["160001", "Dr", 30000000],
      ["240010", "Cr", line.tdsPaise],
    ]);
    assert.equal(row("SELECT tds_paise n FROM fin_ap_tds WHERE source='ADVANCE' AND source_id=?", line.id).n, line.tdsPaise);
    // The next bill of the supplier gives the advance back before money goes out.
    bill("SKA", 40000000);
    const next = proposeIt(),
      back = next.lines.find((l) => l.partnerCode === "SKA");
    assert.deepEqual([back.settledPaise, back.recoveredPaise, back.paidPaise], [40000000, 30000000, 10000000]);
    send(next.id);
    act(lakshmi, runType, next.id);
    release(next.id, suresh);
    assert.equal(postAll().failed, 0);
    assert.equal(balance("160001", "SKA"), 0);
    refuses(() => returnLine(deps, actor(suresh), line.id, { reason: "The bank sent it back" }), 409, /took this advance back/);
  }));
// ---------- subcontractors ----------
test("a subcontractor bill is held by its compliance, and its payment stands on the bill", () =>
  scene(() => {
    bank("BHC");
    const o = row("SELECT o.* FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id WHERE c.code='BHC' AND o.project_id='LVR-A' LIMIT 1"),
      a = store(deps, actor(lakshmi)),
      id = a.save("ctr_bills", {
        project_id: lake, reference: "SRA-T1", work_order_id: o.id, running_no: 901, billed_on: "2026-12-01",
        gross_paise: 30000000, net_paise: 27336400, due_on: "2026-12-16", state: "APPROVED", approved_on: "2026-12-05",
        hold_words: "PF challan of November missing",
      });
    const q = toPay(deps, actor(naveen)).rows.find((x) => x.id === id);
    assert.equal(q.holds[0].key, "COMPLIANCE");
    assert.match(q.holds[0].words, /PF challan/i);
    db.prepare("UPDATE ctr_bills SET hold_words=NULL WHERE id=?").run(id);
    // Labour proofs of the month hold it until they come or a waiver is given.
    const now = toPay(deps, actor(naveen)).rows.find((x) => x.id === id);
    if (now.holds.length) {
      assert.deepEqual(now.holds.map((h) => h.key), ["COMPLIANCE"]);
      db.exec("DELETE FROM ctr_labour_commitments");
      db.exec("DELETE FROM ctr_labour_days");
      db.exec("UPDATE ctr_compliance SET deleted_at='2026-12-18'");
      db.prepare("UPDATE ctr_subcontractors SET state='APPROVED',categories='{}',labour_licence_to='2028-01-01',compensation_policy_to='2028-01-01' WHERE id=?").run(o.subcontractor_id);
    }
    const r = proposeIt();
    assert.deepEqual(r.lines.map((l) => [l.source, l.paidPaise]), [["CTR_SUB_BILL", 27336400]]);
    send(r.id);
    act(lakshmi, runType, r.id);
    const line = release(r.id, suresh).lines[0];
    assert.deepEqual({ ...row("SELECT paid_paise,paid_on FROM ctr_bills WHERE id=?", id) }, { paid_paise: 27336400, paid_on: day });
    // The ledger of the project shows the money that went out for it.
    const ledger = () => row("SELECT amount_paise n FROM fin_payments WHERE reference=? AND deleted_at IS NULL", r.number + "-1")?.n;
    assert.equal(ledger(), 27336400);
    assert.equal(toPay(deps, actor(naveen)).rows.length, 0);
    returnLine(deps, actor(suresh), line.id, { reason: "The name did not match" });
    assert.deepEqual({ ...row("SELECT paid_paise,paid_on FROM ctr_bills WHERE id=?", id) }, { paid_paise: 0, paid_on: null });
    assert.equal(ledger(), undefined);
  }));
// ---------- GST ----------
test("GST that is not in GSTR-2B is kept back by the option, and goes out when the statement has it", () =>
  scene(() => {
    bank("SVT");
    db.exec(
      "UPDATE mdm_catalog SET details=json_set(details,'$.statutory',json_patch(coalesce(json_extract(details,'$.statutory'),'{}'),'{\"gstins\":[{\"gstin\":\"36AAAAA0000A1Z5\",\"status\":\"ACTIVE\",\"stateCode\":\"36\",\"tradeName\":\"\",\"checkedOn\":\"\"}]}')) WHERE page='partners' AND code='SVT'",
    );
    const b = bill("SVT", 10000000, { line: { gstCode: "GST18" }, bill: { totalPaise: 11800000 } });
    assert.equal(b.gstPaise, 1800000);
    const r = proposeIt();
    assert.equal(r.lines[0].paidPaise, 10000000);
    refuses(() => changeLine(deps, actor(naveen), r.id, r.lines[0].id, { amountPaise: 11800000 }), 422, /more than what is left/);
    send(r.id);
    act(lakshmi, runType, r.id);
    release(r.id, suresh);
    // The rest is owed and waits with its word.
    const queue = toPay(deps, actor(naveen)).rows;
    assert.deepEqual(queue.map((x) => [x.leftPaise, x.readyPaise]), [[1800000, 0]]);
    const end = registerGstStatement(() => true);
    try {
      assert.equal(proposeIt().lines[0].paidPaise, 1800000);
    } finally {
      end();
    }
  }));
// ---------- cash ----------
const cash = (amountPaise, more = {}, who = naveen) =>
  enterCash(deps, actor(who), { projectId: lake, kind: "IMPREST", day: "2026-12-17", payee: "Mallesh (labour gang)", purpose: "Shifting of material", amountPaise, ...more }, key());
test("₹14,500.00 in cash to one person is blocked, and the head office is asked to pay it by bank", () =>
  scene(() => {
    const e = cash(1450000, { kind: "WAGES" });
    assert.deepEqual([e.state, e.split, e.words, e.limitPaise], ["BLOCKED", false, blockedWords, 1000000]);
    assert.equal(cash(1000000, { payee: "At the limit" }).state, "ALLOWED");
    assert.equal(payByBank(deps, actor(naveen), e.id).state, "BANK");
    assert.ok(row("SELECT 1 x FROM ui_work_items WHERE id=? AND user_id=?", "fin-cash-bank:" + e.id, actor(naveen).userId));
  }));
test("₹9,800.00 and ₹4,700.00 to one person on one day are a split, by name, phone or PAN", () =>
  scene(() => {
    assert.equal(cash(980000).state, "ALLOWED");
    const second = cash(470000, { payee: " mallesh (Labour Gang) " });
    assert.deepEqual([second.state, second.split, second.dayPaise], ["BLOCKED", true, 1450000]);
    // Another day, and another person with the same name and another PAN.
    assert.equal(cash(470000, { day: "2026-12-16" }).state, "ALLOWED");
    assert.equal(cash(600000, { payee: "Ravi", pan: "ABCPR1234K" }).state, "ALLOWED");
    assert.equal(cash(600000, { payee: "Ravi", pan: "ABCPR1234L" }).state, "ALLOWED");
    assert.equal(cash(600000, { payee: "R. Ravi", pan: "ABCPR1234K" }).split, true);
    assert.equal(cash(600000, { payee: "Gopal", phone: "90000 00041" }).state, "ALLOWED");
    assert.equal(cash(600000, { payee: "Gopal Rao", phone: "+91 9000000041" }).split, true);
    // What was cancelled does not count.
    const gone = cash(900000, { payee: "Satish" });
    cancelCash(deps, actor(naveen), gone.id);
    assert.equal(cash(900000, { payee: "Satish" }).state, "ALLOWED");
  }));
test("the limits come from the dated master: goods carriages have their own, and without one nothing is entered", () =>
  inside(() => {
    refuses(() => cash(100), 409, /not in the master/);
    setLimits({ CASH_PAYMENT: 2000000, CASH_TRANSPORT: 3500000 }, "2026-04-01");
    assert.equal(cash(1450000).state, "ALLOWED");
    assert.equal(cash(3500000, { kind: "TRANSPORT", payee: "Lorry owner" }).state, "ALLOWED");
    assert.equal(cash(3500001, { kind: "TRANSPORT", payee: "Another lorry owner" }).state, "BLOCKED");
    setLimits({ CASH_PAYMENT: 1000000 }, "2026-12-17");
    assert.equal(cash(1450000, { payee: "Kumar" }).state, "BLOCKED");
    assert.equal(cash(1450000, { payee: "Kumar", day: "2026-12-16" }).state, "ALLOWED");
  }));
test("a cash receipt at the limit of section 269ST is refused, also in two parts for one event", () =>
  scene(() => {
    const got = (amountPaise, more) => cash(amountPaise, { direction: "IN", kind: "SCRAP", payee: "Scrap dealer", ...more });
    assert.equal(got(20000000).state, "BLOCKED");
    assert.equal(got(19999999).state, "ALLOWED");
    assert.equal(got(12000000, { payee: "A", eventRef: "Auction 4" }).state, "ALLOWED");
    const rest = got(8000000, { payee: "B", eventRef: "Auction 4", day: "2026-12-16" });
    assert.deepEqual([rest.state, rest.split], ["BLOCKED", true]);
    refuses(() => askException(deps, actor(naveen), rest.id, { caseCode: "BANK_CLOSED", reason: "The banks were closed" }, key()), 409, /blocked payment/);
  }));
test("the CFO approves an exception with a case of the list, and the report has blocks, splits and exceptions", () =>
  scene(() => {
    const e = cash(1450000);
    refuses(() => askException(deps, actor(naveen), e.id, { caseCode: "OTHER", reason: "The banks were closed" }, key()), 422, /case of the list/);
    refuses(() => askException(deps, actor(naveen), e.id, { caseCode: "BANK_CLOSED", reason: "short" }, key()), 422, /10 letters/);
    const asked = askException(deps, actor(naveen), e.id, { caseCode: "BANK_CLOSED", reason: "The banks were closed on 17 Dec" }, key());
    assert.equal(asked.state, "ASKED");
    refuses(() => act(lakshmi, exceptionType, e.id), 403, /Not eligible|Forbidden/);
    act(suresh, exceptionType, e.id);
    assert.equal(readCash(deps, actor(naveen), e.id).state, "EXCEPTION");
    cash(1200000, { payee: "=HYPERLINK(1)" });
    const file = cashReport(deps, actor(lakshmi), { from: "2026-12-01", to: "2026-12-31" });
    assert.match(file, /Exception approved/);
    assert.match(file, /"'=HYPERLINK\(1\)"/);
    assert.equal(listCash(deps, actor(lakshmi), { filter: "report" }).totals.exceptions, 1);
  }));
test("a module asks before its paper pays cash: the step is refused, the try is kept, an exception lets it pass", async () => {
  db.exec("SAVEPOINT guard");
  try {
    setLimits();
    const paper = (amountPaise = 1450000) => ({
        projectId: lake, kind: "MACHINE", payee: "Welder", purpose: "Repair", amountPaise, day: "2026-12-17",
        sourceType: "PLANT_SERVICE_BILL", sourceId: "bill-1", sourceNo: "MSB-T1",
      }),
      guard = (x) => guardCash(deps, actor(lakshmi), x);
    refuses(() => guard(paper()), 409, /may not be allowed/);
    await Promise.resolve();
    const kept = row("SELECT * FROM fin_cash_entries WHERE source_id='bill-1'");
    assert.equal(kept.state, "BLOCKED");
    askException(deps, actor(lakshmi), kept.id, { caseCode: "BANK_CLOSED", reason: "The banks were closed" }, key());
    act(suresh, exceptionType, kept.id);
    guard(paper());
    refuses(() => guard(paper(1600000)), 409, /may not be allowed/);
  } finally {
    db.exec("ROLLBACK TO guard;RELEASE guard");
  }
});
test("a cash purchase of Stores above the limit is not posted, and one below it is counted for its supplier", async () => {
  db.exec("SAVEPOINT stores");
  try {
    setLimits();
    const buy = (deliveredMilli) => {
      const { id } = receive(deps, "naresh.p", {
        storeId: storeId("LVR-YD"),
        withoutOrder: true,
        kind: "CASH",
        supplierName: "Sample Hardware",
        reason: "Small purchase at the shop",
        lines: [{ itemCode: itemRow("M-sand").code, deliveredMilli, ratePaise: 120000, wbsCode: "LVR-A.01" }],
      });
      photo(deps, "naresh.p", id, "CHALLAN");
      return id;
    };
    const big = buy(12000);
    refuses(() => postIt(deps, "naresh.p", big), 409, /may not be allowed/);
    await Promise.resolve();
    assert.equal(row("SELECT state FROM fin_cash_entries WHERE source_id=?", big).state, "BLOCKED");
    const small = buy(5000);
    postIt(deps, "naresh.p", small);
    assert.equal(row("SELECT state FROM fin_cash_entries WHERE source_id=?", small).state, "ALLOWED");
    assert.equal(cash(500000, { payee: "Sample Hardware", day }).split, true);
  } finally {
    db.exec("ROLLBACK TO stores;RELEASE stores");
  }
});
// ---------- the routes ----------
test("the routes answer from the server, with a real code of the authenticator, by right and replay-safe", async () => {
  quiet();
  setLimits();
  bank("RSS");
  bill("RSS", 5000000);
  const maker = await login(naveen),
    // The server runs on the clock of today.
    now = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    body = { payOn: now, limitPaise: 9000000, projectId: "all", bankAccountId: main() },
    once = randomUUID(),
    P = "fin/payments/";
  const made = await maker(P + "runs/propose", "POST", body, 201, once);
  assert.equal((await maker(P + "runs/propose", "POST", body, 201, once)).id, made.id);
  assert.equal(all("SELECT id FROM fin_pay_runs WHERE deleted_at IS NULL").length, 1);
  await maker(P + "runs/propose", "POST", { ...body, limitPaise: "9" }, 422);
  await maker(P + "proposals/" + made.id + "/submit", "POST", {});
  for (const path of ["runs", "to-pay", "orders", "limits", "cash", "proposals/" + made.id])
    await maker(P + path);
  // Who has no right gets 403, also without an id that exists.
  const site = await login("kiran.j");
  for (const path of ["runs", "to-pay", "orders", "limits", "cash", "proposals/" + made.id, "proposals/" + made.id + "/bank-file", "cash-payments-over-limit", made.lines[0].id + "/voucher", "x/advice"])
    await site(P + path, "GET", undefined, 403);
  for (const [path, more] of [["runs/propose", body], ["cash", {}], ["critical", {}], ["proposals/" + made.id + "/approve", {}], ["proposals/" + made.id + "/release", {}]])
    await site(P + path, "POST", more, 403);
  // An authenticator of the Accounts Manager and of the CFO.
  const manager = await login(lakshmi),
    cfo = await login(suresh);
  await manager(P + "proposals/" + made.id + "/approve", "POST", { code: "123456" }, 409);
  const setup = await manager("auth/totp/setup", "POST", {});
  const own = () => new TOTP({ secret: Secret.fromBase32(setup.secret) }).generate();
  await manager("auth/totp/confirm", "POST", { code: own() });
  db.prepare("UPDATE iam_users SET last_step=0 WHERE login=?").run(lakshmi);
  await manager(P + "proposals/" + made.id + "/approve", "POST", { code: "000000" }, 422);
  const agreed = await manager(P + "proposals/" + made.id + "/approve", "POST", { code: own() });
  assert.equal(agreed.state, "APPROVED");
  await maker(P + "proposals/" + made.id + "/release", "POST", {}, 403);
  const second = await cfo("auth/totp/setup", "POST", {}),
    his = () => new TOTP({ secret: Secret.fromBase32(second.secret) }).generate();
  await cfo("auth/totp/confirm", "POST", { code: his() });
  db.prepare("UPDATE iam_users SET last_step=0 WHERE login=?").run(suresh);
  await cfo(P + "proposals/" + made.id + "/release", "POST", { code: "000000" }, 422);
  const k = randomUUID(),
    c = { code: his() },
    done = await cfo(P + "proposals/" + made.id + "/release", "POST", c, 200, k);
  assert.equal(done.state, "RELEASED");
  // The same press again is answered from the first answer and posts nothing.
  await cfo(P + "proposals/" + made.id + "/release", "POST", c, 200, k);
  assert.equal(all("SELECT id FROM core_posting_queue WHERE doc_type='FIN_PAYMENT_LINE'").length, 1);
  for (const kind of ["voucher", "advice"]) {
    const pdf = await maker(P + done.lines[0].id + "/" + kind);
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  }
});
