import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sessionFor } from "./helpers/code.js";
import { actor, db, login } from "./helpers/catchup.js";
import {
  all,
  awaited,
  cost,
  decide,
  inside,
  itemRow,
  key,
  moment,
  order,
  refuses,
  row,
  submit,
  vendorId,
} from "./helpers/receipts.js";
import { entry, logRow, openBooks, run } from "./helpers/books.js";
import { files } from "../src/server/modules/core/files/service.js";
import {
  advanceTds,
  registerGstStatement,
  tdsOf,
} from "../src/server/modules/fin/apTax.js";
import { trace } from "../src/server/modules/fin/trace.js";
import { registerHireSource } from "../src/server/modules/fin/apMatch.js";
import {
  askBill,
  assertPayable,
  changeBill,
  confirmService,
  createBill,
  grni,
  holdBill,
  listBills,
  matchAgain,
  matchDesk,
  readBillPage,
  releaseBill,
  submitBill,
} from "../src/server/modules/fin/ap.js";
import { dropNote, makeNote } from "../src/server/modules/fin/apFlow.js";
import { billChoices } from "../src/server/modules/fin/apChoices.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { balanceOf } from "../src/server/modules/fin/journals.js";
import { moduleMatch } from "../src/server/modules/fin/postingPages.js";
import { linkOrder } from "../src/server/modules/inv/noPo.js";
import { calculateBill } from "../src/server/modules/plant/rent.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { sections } from "../src/server/modules/ui/myDaySections.js";
const lake = "LVR-A",
  road = "NH44-B",
  naveen = "naveen.k",
  lakshmi = "lakshmi.v",
  suresh = "suresh.b",
  day = "2026-12-18",
  deps = withFinance(moment(day + "T06:00Z")),
  s = store(deps, { companyId: "CLS", userId: "system" });
// ---------- isolated papers of a test ----------
const put = (table, r) =>
  db
    .prepare(
      `INSERT INTO ${table}(${Object.keys(r).join()}) VALUES(${Object.keys(r)
        .map(() => "?")
        .join()})`,
    )
    .run(...Object.values(r));
/** A copy of a row of the demo with other values. */
function copy(table, where, changes) {
  const r = {
    ...row(`SELECT * FROM ${table} WHERE ${where} LIMIT 1`),
    id: randomUUID(),
    ...changes,
  };
  put(table, r);
  return r;
}
let n = 0;
// An approved order of one line and its posted receipt.
function material({
  vendor = "GCA",
  project = lake,
  ordered = 650000,
  accepted = ordered,
  ratePaise = 550000,
  receivedOn = "2026-11-02",
  more = {},
} = {}) {
  n++;
  const o = copy("proc_orders", "reference='PO-0398'", {
      reference: "PO-T" + n,
      project_id: project,
      vendor_id: vendorId(vendor),
      state: "ISSUED",
    }),
    line = copy("proc_order_lines", "gst_code='GST18' AND received_milli>0", {
      order_id: o.id,
      project_id: project,
      quantity_milli: ordered,
      rate_paise: ratePaise,
      freight_paise: 0,
      taxable_paise: (ordered * ratePaise) / 1000,
      received_milli: accepted,
      billed_milli: 0,
      event_id: null,
      unit: "t",
    }),
    grn = copy("inv_grns", "reference='GRN-0001'", {
      reference: "GRN-T" + n,
      project_id: project,
      order_id: o.id,
      vendor_id: vendorId(vendor),
      received_on: receivedOn,
      posted_on: receivedOn,
      amount_paise: Math.round((accepted * ratePaise) / 1000),
      settled_on: null,
    }),
    got = copy("inv_grn_lines", "rejected_milli=0 AND value_paise>0", {
      grn_id: grn.id,
      project_id: project,
      order_line_id: line.id,
      schedule_id: null,
      unit: "t",
      delivered_milli: accepted,
      accepted_milli: accepted,
      rate_paise: ratePaise,
      value_paise: Math.round((accepted * ratePaise) / 1000),
      event_id: null,
      quality_state: null,
      ...more,
    });
  return { o, line, grn, got };
}
const picture = readFileSync(
  new URL("../seeds/demo/challan.png", import.meta.url),
);
function photo(id, who = naveen) {
  const b = s.find("fin_ap_bills", id),
    service = files(deps),
    f = service.generatedSitePhoto(
      actor(who),
      { projectId: b.project_id, name: "invoice.png", purpose: "OTHER" },
      picture,
      key(),
    );
  service.attach(
    actor(who),
    {
      entityType: "fin_ap_bills",
      entityId: id,
      fileId: f.id,
      kind: "ATTACHMENT",
      caption: "Invoice",
      purpose: "OTHER",
    },
    key(),
  );
}
const enter = (body, who = naveen) =>
  createBill(
    deps,
    actor(who),
    { projectId: lake, kind: "GOODS", invoiceDate: "2026-11-02", ...body },
    key(),
  );
function send(body, who = naveen) {
  const b = enter(body, who);
  photo(b.id, who);
  return submitBill(deps, actor(who), b.id, key());
}
const goods = (m, line = {}, more = {}) => {
  const l = {
      grnLineId: m.got.id,
      quantityMilli: m.got.accepted_milli,
      ratePaise: m.line.rate_paise,
      gstCode: "GST18",
      ...line,
    },
    taxable = Math.round((l.quantityMilli * l.ratePaise) / 1000);
  return {
    supplier: "GCA",
    invoiceNo: "T/" + ++n,
    lines: [l],
    totalPaise: taxable + Math.round(taxable * 0.18),
    ...more,
  };
};
const words = (b) => b.lines.map((l) => l.match.words.map((w) => w.key));
const act = (who, b, action = "approve", more = {}) => {
  const f = workflow(deps),
    a = actor(who),
    p = f.protocol(a, { docType: b.docType, docId: b.id });
  return f.transition(
    a,
    p.taskId,
    "act",
    { action, comment: "Checked the paper", ...more },
    key(),
    sessionFor(deps, a, p),
  );
};
const approve = (b) => {
  act(lakshmi, b);
  return act(suresh, b);
};
const see = (id, who = naveen) => readBillPage(deps, actor(who), id);
const answer = (id, who, text = "The order is right. Recover the rest") => {
  const q = row(
    "SELECT * FROM wf_queries WHERE instance_id=(SELECT id FROM wf_instances WHERE doc_id=?) AND answer IS NULL",
    id,
  );
  return workflow(deps).interact(actor(who), q.id, "answer", { answer: text }, key());
};
const journalOf = (id) =>
  row(
    "SELECT q.*,j.id jid,j.debit_paise FROM core_posting_queue q LEFT JOIN fin_journals j ON j.id=q.journal_id WHERE q.doc_id=? ORDER BY q.rowid DESC LIMIT 1",
    id,
  );

// ---------- the case of the prompt ----------
test("the cement of the prompt: 650.000 t at ₹5,500.00 is Matched, ₹42,18,500.00, and its credit is held", () =>
  inside(() => {
    const m = material(),
      b = send(goods(m, {}, { invoiceNo: "GCA/1187", totalPaise: 421850000 }));
    assert.deepEqual(
      [b.taxablePaise, b.gstPaise, b.cgstPaise, b.sgstPaise, b.totalPaise],
      [357500000, 64350000, 32175000, 32175000, 421850000],
    );
    assert.deepEqual(words(b), [["MATCHED"]]);
    assert.equal(b.state, "MATCHED");
    assert.equal(b.lines[0].credit, "HELD");
    assert.equal(b.overPaise, 0);
    // 45 days from the goods received, one day over on 18 Dec.
    assert.deepEqual([b.dueOn, b.lateDays], ["2026-12-17", 1]);
    assert.equal(b.ourGstin.slice(0, 2), "36");
    // The invoice is in GSTR-2B: the credit is there, on the same bill.
    const off = registerGstStatement((_s, x) => x.invoice_no === "GCA/1187");
    try {
      assert.equal(see(b.id).lines[0].credit, "ELIGIBLE");
    } finally {
      off();
    }
    // Every line adds up to its bill.
    assert.equal(
      b.lines.reduce((x, l) => x + l.taxablePaise + l.gstPaise, 0) +
        b.roundingPaise,
      b.totalPaise,
    );
  }));

test("the approved bill enters the books once, clears the receipt and equals the bill to the paisa", () =>
  inside(() => {
    openBooks();
    run();
    const m = material(),
      total = () => grni(deps, actor(naveen), { projectId: lake }).totalPaise,
      open = total(),
      b = send(goods(m, {}, { totalPaise: 421850000 }));
    assert.equal(open, 357500000 + total() - 357500000);
    approve(b);
    const done = see(b.id),
      q = journalOf(b.id);
    assert.equal(done.state, "APPROVED");
    assert.equal(q.module, "fin");
    run();
    const made = journalOf(b.id);
    assert.equal(made.state, "PICKED", logRow(made.id)?.facts);
    // Goods of ₹35.75 lakh are below the yearly limit: no TDS. The supplier is
    // registered as an MSME.
    assert.deepEqual(entry(made.jid), [
      ["230006", "Dr", 357500000],
      ["160005", "Dr", 32175000],
      ["160006", "Dr", 32175000],
      ["230002", "Cr", 421850000],
    ]);
    assert.equal(total(), open - 357500000);
    // Nothing is left of the receipt, and the order knows what was billed.
    assert.equal(
      row("SELECT billed_milli m FROM proc_order_lines WHERE id=?", m.line.id).m,
      650000,
    );
    assert.equal(
      all("SELECT 1 FROM core_posting_queue WHERE doc_id=?", b.id).length,
      1,
    );
    const books = moduleMatch(deps, actor(lakshmi), {
      month: "2026-12",
      module: "fin",
    }).rows.find((r) => r.module === "fin");
    assert.equal(books.differencePaise, 0);
  }));

test("the receipts without a bill equal the account of the books on the same day", () =>
  inside(() => {
    openBooks();
    run();
    const books = -balanceOf(s, "230006"),
      page = grni(deps, actor(naveen));
    assert.equal(page.totalPaise, books);
    assert.equal(
      page.rows.reduce((x, r) => x + r.openPaise, 0),
      page.totalPaise,
    );
    // One bill for a part of a receipt of the demo, then for the rest.
    const line = row(
        "SELECT l.* FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id WHERE d.reference='GRN-0001'",
      ),
      bill = (milli) => {
        const taxable = (milli * 145000) / 1000;
        approve(
          send({
            supplier: "SKA",
            invoiceNo: "P/" + milli,
            invoiceDate: "2026-12-06",
            lines: [
              {
                grnLineId: line.id,
                quantityMilli: milli,
                ratePaise: 145000,
                gstCode: "GST18",
              },
            ],
            totalPaise: Math.round(taxable * 1.18),
          }),
        );
        run();
        assert.equal(
          grni(deps, actor(naveen)).totalPaise,
          -balanceOf(s, "230006"),
        );
      };
    bill(93333);
    bill(280000 - 93333);
    assert.ok(
      !grni(deps, actor(naveen)).rows.some((r) => r.grnNo === "GRN-0001"),
    );
    assert.equal(
      row(
        "SELECT billed_milli m FROM proc_order_lines WHERE id=?",
        line.order_line_id,
      ).m,
      280000,
    );
  }));

// ---------- the words of the match ----------
test("each difference has its word and holds the bill", () =>
  inside(() => {
    const m = material(),
      word = (line, more) => words(enter(goods(m, line, more)))[0];
    // The tolerance of the option: 0.50 % of the quantity, nothing of the rate.
    assert.deepEqual(word({ quantityMilli: 653250 }), ["MATCHED"]);
    assert.deepEqual(
      words(enter(goods(material(), { quantityMilli: 653251 })))[0],
      ["QUANTITY"],
    );
    assert.deepEqual(words(enter(goods(material(), { ratePaise: 550001 })))[0], [
      "RATE",
    ]);
    assert.deepEqual(words(enter(goods(material(), { ratePaise: 549999 })))[0], [
      "RATE",
    ]);
    const other = material();
    assert.deepEqual(
      words(
        enter({
          ...goods(other, { gstCode: "GST5" }),
          totalPaise: Math.round(357500000 * 1.05),
        }),
      )[0],
      ["TAX_CODE"],
    );
    // An order line without a receipt, and something that nobody ordered.
    const late = material(),
      none = goods(late);
    delete none.lines[0].grnLineId;
    none.lines[0].orderLineId = late.line.id;
    assert.deepEqual(words(enter(none))[0], ["NO_GRN"]);
    const extra = goods(late, { description: "Unloading", unit: "trip" });
    delete extra.lines[0].grnLineId;
    const held = send(extra);
    assert.deepEqual(words(held)[0], ["NOT_ON_ORDER"]);
    assert.equal(held.state, "HELD");
    refuses(() => act(lakshmi, held), 409, /Held: Not on the order/);
    // What the laboratory refused is not accepted.
    assert.deepEqual(
      words(enter(goods(material({ more: { quality_state: "FAILED" } }))))[0],
      ["BILLED"],
    );
  }));

test("the same receipt on a second bill is Already billed, and the first bill stays right", () =>
  inside(() => {
    const m = material(),
      first = send(goods(m)),
      second = send(goods(m));
    assert.deepEqual(words(see(first.id)), [["MATCHED"]]);
    assert.deepEqual(words(second), [["BILLED"]]);
    // Two bills for the two halves of one receipt are right.
    const h = material(),
      half = { quantityMilli: 325000 };
    assert.deepEqual(words(send(goods(h, half))), [["MATCHED"]]);
    assert.deepEqual(words(send(goods(h, half))), [["MATCHED"]]);
    assert.deepEqual(words(send(goods(h, half))), [["BILLED"]]);
    // A withdrawn bill gives the quantity free.
    const f = workflow(deps),
      wf = row("SELECT id FROM wf_instances WHERE doc_id=?", first.id);
    f.transition(actor(naveen), wf.id, "withdraw", {}, key());
    assert.deepEqual(words(see(second.id)), [["MATCHED"]]);
  }));

test("two lines of one bill never take the same receipt twice", () =>
  inside(() => {
    openBooks();
    run();
    const m = material(),
      body = goods(m, { quantityMilli: 325000 }),
      two = (list) => ({
        ...body,
        invoiceNo: "T/" + ++n,
        lines: list.map((quantityMilli) => ({ ...body.lines[0], quantityMilli })),
        totalPaise: Math.round(
          list.reduce((sum, q) => sum + (q * m.line.rate_paise) / 1000, 0) * 1.18,
        ),
      }),
      twice = send(two([650000, 650000]));
    assert.deepEqual(words(twice), [["MATCHED"], ["BILLED"]]);
    refuses(() => act(lakshmi, twice), 409, /Already billed/);
    act(lakshmi, twice, "reject");
    // Two halves are right, and clear the value of the receipt once.
    const b = send(two([325000, 325000]));
    assert.deepEqual(words(b), [["MATCHED"], ["MATCHED"]]);
    approve(b);
    assert.deepEqual(
      all(
        "SELECT received_paise v FROM fin_ap_bill_lines WHERE bill_id=? ORDER BY position",
        b.id,
      ).map((r) => r.v),
      [178750000, 178750000],
    );
    run();
    assert.equal(journalOf(b.id).state, "PICKED");
  }));

test("a receipt in another unit than its order is billed in the unit of the order", () =>
  inside(() => {
    // 50 bags of cement are one t for the supplier.
    const m = material({ ordered: 10000, accepted: 200000, more: {
        unit: "bag",
        order_unit: "t",
        order_factor_micro: 20000,
        order_accepted_milli: 10000,
        value_paise: 5500000,
      } }),
      b = send(goods(m, { quantityMilli: 10000 }));
    assert.deepEqual(words(b), [["MATCHED"]]);
    assert.equal(b.lines[0].match.receivedMilli, 10000);
    assert.deepEqual(words(send(goods(m, { quantityMilli: 10000 }))), [["BILLED"]]);
    const half = material({ ordered: 10000, accepted: 200000, more: {
        unit: "bag",
        order_unit: "t",
        order_factor_micro: 20000,
        order_accepted_milli: 10000,
        value_paise: 5500000,
      } });
    approve(send(goods(half, { quantityMilli: 5000 })));
    const open = grni(deps, actor(naveen), { projectId: lake }).rows.find(
      (r) => r.id === half.got.id,
    );
    assert.equal(open.openMilli, 100000);
    assert.equal(open.openPaise, 2750000);
  }));

test("an order of another supplier never carries the bill", () =>
  inside(() => {
    const m = material(),
      b = send(goods(m));
    db.prepare("UPDATE proc_orders SET vendor_id=? WHERE id=?").run(
      vendorId("SKA"),
      m.o.id,
    );
    assert.deepEqual(words(see(b.id)), [["NOT_ON_ORDER"]]);
    refuses(() => act(lakshmi, b), 409, /Held: Not on the order/);
  }));

test("who only answers a question sees the quantity and no money", () =>
  inside(() => {
    const m = material({ accepted: 640000 }),
      b = send(goods(m, { quantityMilli: 650000, ratePaise: 555000 }));
    askBill(deps, actor(lakshmi), b.id, {}, key());
    const asked = row(
        "SELECT u.login FROM wf_queries q JOIN iam_users u ON u.id=q.recipient ORDER BY q.rowid DESC LIMIT 1",
      ).login,
      page = JSON.stringify(see(b.id, asked));
    assert.doesNotMatch(page, /paise/i);
    assert.doesNotMatch(page, /"by":5000\b/);
    // An open question does not open the bill either.
    refuses(() => act(lakshmi, b), 409, /Held: /);
    // Nor do the approval itself and the lists of work show the store the money.
    const paper = () =>
      JSON.stringify([
        workflow(deps).protocol(actor(asked), { docType: b.docType, docId: b.id }),
        ["waiting", "sent-back", "done"].map((status) =>
          workflow(deps)
            .homeItems(actor(asked), status, lake)
            .filter((r) => r.docId === b.id),
        ),
      ]);
    for (const step of [
      () => {},
      () => answer(b.id, asked, "Ten are missing"),
      () => act(lakshmi, b, "reject"),
    ]) {
      step();
      assert.doesNotMatch(paper(), /amount"|paise|5550\b|425685000/i);
    }
  }));

test("a rate difference holds the bill until Procurement answers and a debit note takes it back", () =>
  inside(() => {
    openBooks();
    const m = material(),
      b = send(
        goods(m, { ratePaise: 555000 }, { totalPaise: 425685000 }),
      );
    assert.deepEqual([words(b), b.state, b.overPaise], [[["RATE"]], "HELD", 3250000]);
    refuses(() => act(lakshmi, b), 409, /Held: Rate differs/);
    refuses(
      () => makeNote(deps, actor(naveen), b.id, { reason: "Rate above the order" }, key()),
      409,
      /Ask first/,
    );
    const asked = askBill(deps, actor(lakshmi), b.id, {}, key());
    assert.equal(asked.question.to, actor("rajesh.b").name);
    answer(b.id, "rajesh.b");
    const noted = makeNote(
      deps,
      actor(naveen),
      b.id,
      { reason: "Rate above the order" },
      key(),
    );
    // ₹50.00 on 650.000 t and its GST.
    assert.equal(noted.debitNote.totalPaise, 3835000);
    assert.equal(noted.state, "MATCHED");
    assert.equal(noted.netPaise, 421850000);
    approve(b);
    run();
    const bill = journalOf(b.id),
      note = journalOf(noted.debitNote.id);
    assert.deepEqual(entry(bill.jid), [
      ["230006", "Dr", 357500000],
      ["160012", "Dr", 3250000],
      ["160005", "Dr", 32467500],
      ["160006", "Dr", 32467500],
      ["230002", "Cr", 425685000],
    ]);
    assert.deepEqual(entry(note.jid), [
      ["230002", "Dr", 3835000],
      ["160012", "Cr", 3250000],
      ["160005", "Cr", 292500],
      ["160006", "Cr", 292500],
    ]);
    assert.equal(balanceOf(s, "160012"), 0);
    assert.equal(assertPayable(s, b.id).netPaise, 421850000);
  }));

test("a revised order is matched again by itself, and the difference to the receipt is written as one", () =>
  inside(() => {
    openBooks();
    const m = material(),
      b = send(goods(m, { ratePaise: 555000 }, { totalPaise: 425685000 }));
    db.prepare("UPDATE proc_order_lines SET rate_paise=555000 WHERE id=?").run(
      m.line.id,
    );
    assert.deepEqual(words(see(b.id)), [["MATCHED"]]);
    approve(b);
    run();
    assert.deepEqual(entry(journalOf(b.id).jid).slice(0, 2), [
      ["230006", "Dr", 357500000],
      ["560020", "Dr", 3250000],
    ]);
  }));

test("the maker of the debit note does not approve the bill, and may take the note back", () =>
  inside(() => {
    const b = send(goods(material(), { quantityMilli: 700000 }));
    assert.deepEqual(words(b), [["QUANTITY"]]);
    const asked = askBill(deps, actor(lakshmi), b.id, {}, key()),
      keeper = row(
        "SELECT recipient r FROM wf_queries WHERE instance_id=(SELECT id FROM wf_instances WHERE doc_id=?)",
        b.id,
      ).r.split(":")[1];
    assert.ok(
      actor(keeper).roles.some((r) => r.code === "SK"),
      asked.question.to,
    );
    // The Storekeeper sees the quantities and no money.
    const seen = see(b.id, keeper);
    assert.equal(seen.lines[0].match.receivedMilli, 650000);
    assert.ok(!JSON.stringify(seen).includes("Paise"));
    answer(b.id, keeper);
    makeNote(deps, actor(lakshmi), b.id, { reason: "More than received" }, key());
    refuses(() => act(lakshmi, b), 403, /made the debit note/);
    refuses(() => dropNote(deps, actor(naveen), b.id), 403, /maker/);
    dropNote(deps, actor(lakshmi), b.id);
    assert.equal(see(b.id).state, "HELD");
  }));

// ---------- the order that comes later ----------
test("a bill whose order is not ready is entered, held on every route and matched by itself when the order comes", () =>
  inside(() => {
    const early = moment("2026-12-19T06:00Z"),
      later = withFinance(early),
      got = awaited(early),
      line = got.lines[0],
      body = {
        projectId: lake,
        kind: "GOODS",
        supplier: "SKA",
        invoiceNo: "SKA/77",
        invoiceDate: "2026-12-19",
        lines: [
          {
            grnLineId: line.id,
            quantityMilli: 100000,
            ratePaise: 115000,
            gstCode: "GST18",
          },
        ],
        totalPaise: Math.round(11500000 * 1.18),
      },
      made = createBill(later, actor(naveen), body, key());
    photo(made.id);
    const b = submitBill(later, actor(naveen), made.id, key());
    assert.deepEqual(words(b), [["PO_NOT_READY"]]);
    assert.equal(b.state, "HELD");
    refuses(() => act(lakshmi, b), 409, /PO not ready/);
    refuses(() => assertPayable(s, b.id), 409, /PO not ready/);
    const task = () =>
      row("SELECT * FROM ui_work_items WHERE id=?", "fin-ap-po:" + b.id);
    assert.equal(task().user_id, actor(naveen).userId);
    // Told once: matching again writes no second note.
    matchAgain(later, actor(naveen), b.id);
    assert.equal(
      all("SELECT 1 FROM ui_work_items WHERE id LIKE 'fin-ap-po:%'").length,
      1,
    );
    // The duplicate is refused on the day it comes, however it is written.
    refuses(
      () => createBill(later, actor(naveen), { ...body, invoiceNo: "ska-0077" }, key()),
      409,
      /entered already/,
    );
    const paymentTermId = row(
        "SELECT payment_term_id t FROM proc_orders WHERE reference='PO-0398'",
      ).t,
      o = order(early, "sunil.t", {
        projectId: lake,
        vendorId: vendorId("SKA"),
        paymentTermId,
        reason: "Material came on 19 Dec before the PO",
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
    submit(early, "sunil.t", o.id);
    for (const who of ["rajesh.b", "ramesh.p", "lakshmi.v"])
      if (
        row("SELECT state s FROM proc_orders WHERE id=?", o.id).s === "SUBMITTED"
      )
        decide(early, who, o.route, o.id);
    if (
      !row(
        "SELECT 1 x FROM inv_grn_order_links WHERE grn_line_id=? AND state='ACTIVE'",
        line.id,
      )
    )
      linkOrder(
        early,
        actor("sunil.t"),
        got.id,
        {
          lineId: line.id,
          orderLineId: row(
            "SELECT id FROM proc_order_lines WHERE order_id=?",
            o.id,
          ).id,
        },
      );
    const now = readBillPage(later, actor(naveen), b.id);
    assert.deepEqual(words(now), [["MATCHED"]]);
    assert.equal(now.state, "MATCHED");
    assert.ok(task().completed_at);
    assert.equal(
      JSON.parse(
        row("SELECT match_json m FROM fin_ap_bills WHERE id=?", b.id).m,
      ).match[0].words[0].key,
      "MATCHED",
    );
  }));

test("a line closed without an order is matched to what the Project Director approved", () =>
  inside(() => {
    const early = moment("2026-12-19T06:00Z"),
      got = awaited(early),
      line = got.lines[0];
    db.prepare(
      "UPDATE inv_grn_lines SET closed_milli=60000 WHERE id=?",
    ).run(line.id);
    put("inv_grn_closes", {
      id: randomUUID(),
      company_id: "CLS",
      project_id: lake,
      created_at: "2026-12-19",
      created_by: "CLS:sunil.t",
      updated_at: "2026-12-19",
      updated_by: "CLS:sunil.t",
      grn_id: got.id,
      grn_line_id: line.id,
      quantity_milli: 60000,
      rate_paise: 110000,
      amount_paise: 6600000,
      reason: "Small quantity, no order",
      state: "APPROVED",
    });
    const bill = (quantityMilli, ratePaise) =>
      words(
        createBill(
          withFinance(early),
          actor(naveen),
          {
            ...goods({ got: line, line: {} }, { quantityMilli, ratePaise, grnLineId: line.id, gstCode: "" }),
            projectId: lake,
            kind: "GOODS",
            supplier: "SKA",
            invoiceDate: "2026-12-19",
            totalPaise: Math.round((quantityMilli * ratePaise) / 1000),
          },
          key(),
        ),
      )[0];
    assert.deepEqual(bill(30000, 110000), ["MATCHED"]);
    assert.deepEqual(bill(30000, 111000), ["RATE"]);
    // The part that still waits is not ready, whatever the closed part says.
    assert.deepEqual(bill(40000, 110000), ["PO_NOT_READY"]);
  }));

// ---------- machine hire ----------
function hired(basis, logs, { ratePaise = 280000, minimum = 0, idle = 0 } = {}) {
  n++;
  const machine = copy("plant_machines", "hired=1 AND project_id='NH44-B'", {
      id: "CLS:NH44-B:machine:CR-" + n,
      code: "CR-" + n,
      site_tag: "CR-" + n,
      fleet_no: "CR-" + n,
      name: "Mobile crane",
    }),
    ag = copy("plant_actions", "number='MHA-0003'", {
      number: "MHA-T" + n,
      machine_id: machine.id,
      day: "2026-11-01",
      through_on: "2026-11-30",
      note: "Kurnool Equipment Hire",
      rate_paise: ratePaise,
    }),
    flow = (type, id) =>
      copy("wf_instances", "status='APPROVED'", {
        doc_type: type,
        doc_id: id,
        doc_no: id,
        project_id: road,
      });
  flow("PLANT_ACTION", ag.id);
  copy("plant_hire_terms", "1=1", { id: ag.id, basis });
  copy("plant_rent_rules", "1=1", {
    id: ag.id,
    paid_idle: +(idle > 0),
    paid_breakdown: 0,
    minimum_milli: minimum,
    mobilisation_paise: 0,
    deductions_paise: 0,
  });
  logs.forEach((hours, i) => {
    const log = copy("plant_entries", "kind='logs' AND machine_id LIKE '%PR-2'", {
      number: "LOG-T" + n + "-" + i,
      machine_id: machine.id,
      day: "2026-11-" + String(i + 1).padStart(2, "0"),
      opening_milli: 0,
      closing_milli: hours,
      available_milli: 24000,
    });
    flow("PLANT_LOG", log.id);
    if (idle)
      copy("plant_shift_details", "1=1", {
        id: log.id,
        working_milli: hours,
        idle_milli: idle,
        breakdown_milli: 0,
        diesel_milli: 0,
        idle_diesel_milli: 0,
      });
  });
  return { ag, machine };
}
const crane = (x, quantityMilli, more = {}) => {
  const ratePaise = more.ratePaise ?? 280000,
    taxable = Math.round((quantityMilli * ratePaise) / 1000);
  return {
    projectId: road,
    kind: "HIRE",
    supplier: "KEH",
    invoiceNo: "KEH/" + ++n,
    invoiceDate: "2026-12-02",
    totalPaise: Math.round(taxable * 1.18),
    ...more,
    lines: [
      {
        agreementId: x.ag?.id,
        machineId: x.machine.id,
        month: "2026-11",
        quantityMilli,
        ratePaise,
        gstCode: "GST18",
        wbsCode: "NH44-B.04.001",
        ...more.line,
      },
    ],
  };
};
const days212 = [...Array(26).fill(8000), 4000];
test("the crane of the prompt: 220 hours billed, 212 logged, Hours differ by 8, held and asked", () =>
  inside(() => {
    const x = hired("HOUR", days212),
      b = send(crane(x, 220000));
    assert.deepEqual(b.lines[0].match.words, [{ key: "HOURS", by: 8000 }]);
    assert.equal(b.lines[0].match.receivedMilli, 212000);
    // 220 hours at ₹2,800.00 are the ₹6,16,000.00 of the picture.
    assert.equal(b.taxablePaise, 61600000);
    assert.equal(b.state, "HELD");
    refuses(() => act(lakshmi, b), 409, /Hours differ/);
    const asked = askBill(deps, actor(lakshmi), b.id, {}, key());
    assert.equal(asked.question.to, "Anand K");
    assert.match(asked.question.words, /Hours differ by 8/);
    // Machinery cannot make its own bill for the same month.
    refuses(
      () =>
        calculateBill(
          store(deps, actor("prasad.n")),
          { projectId: road, agreementId: x.ag.id, month: "2026-11" },
          null,
        ),
      409,
      /Accounts has the bill of the owner/,
    );
    assert.deepEqual(words(send(crane(x, 212000))), [["BILLED"]]);
  }));

test("bringing the machine is billed beside the month, and only once", () =>
  inside(() => {
    const x = hired("HOUR", days212);
    db.prepare("UPDATE plant_rent_rules SET mobilisation_paise=? WHERE id=?").run(
      4000000,
      x.ag.id,
    );
    const both = crane(x, 212000),
      trip = { ...both.lines[0], quantityMilli: 1000, ratePaise: 4000000 };
    both.lines.push(trip);
    both.totalPaise = Math.round((59360000 + 4000000) * 1.18);
    const b = send(both);
    assert.deepEqual(words(b), [["MATCHED"], ["MATCHED"]]);
    const again = send({
      ...both,
      invoiceNo: "KEH/" + ++n,
      lines: [trip],
      totalPaise: Math.round(4000000 * 1.18),
    });
    assert.deepEqual(words(again), [["BILLED"]]);
    // The same month on a second line of one bill is billed twice.
    const y = hired("HOUR", days212),
      two = crane(y, 212000);
    two.lines.push({ ...two.lines[0] });
    two.totalPaise = Math.round(2 * 59360000 * 1.18);
    assert.deepEqual(words(send(two)), [["MATCHED"], ["BILLED"]]);
  }));

test("idle hours are paid only by the terms, and the least hours count", () =>
  inside(() => {
    // 10 days of 8 hours and 1 idle hour each.
    const logs = Array(10).fill(8000);
    assert.deepEqual(words(enter(crane(hired("HOUR", logs, { idle: 1000 }), 90000))), [
      ["MATCHED"],
    ]);
    assert.deepEqual(
      enter(crane(hired("HOUR", logs), 90000)).lines[0].match.words,
      [{ key: "HOURS", by: 10000 }],
    );
    // The least of 200 hours is paid although 80 were worked.
    assert.deepEqual(
      words(enter(crane(hired("HOUR", logs, { minimum: 200000 }), 200000))),
      [["MATCHED"]],
    );
    assert.deepEqual(
      enter(crane(hired("DAY", logs), 12000)).lines[0].match.words,
      [{ key: "DAYS", by: 2000 }],
    );
    // A log that is not certified does not count.
    const x = hired("HOUR", [8000, 8000]);
    db.prepare(
      "UPDATE wf_instances SET status='SUBMITTED' WHERE doc_id=(SELECT id FROM plant_entries WHERE machine_id=? LIMIT 1)",
    ).run(x.machine.id);
    const b = enter(crane(x, 16000));
    assert.deepEqual(b.lines[0].match.words, [{ key: "HOURS", by: 8000 }]);
    assert.equal(b.lines[0].match.log.waiting, 1);
  }));

test("a matched hire bill enters the books with its machine, its TDS and the budget", () =>
  inside(() => {
    openBooks();
    const before = cost(road),
      b = send(crane(hired("HOUR", days212), 212000));
    assert.deepEqual(words(b), [["MATCHED"]]);
    // 2 % on the rent of machines, from the TDS master.
    assert.deepEqual(
      [b.tds.code, b.tds.section2025, b.tds.basePaise, b.tds.tdsPaise],
      ["194I-PLANT", "393", 59360000, 1187200],
    );
    approve(b);
    run();
    const j = journalOf(b.id);
    assert.equal(j.state, "PICKED", logRow(j.id)?.facts);
    assert.deepEqual(entry(j.jid), [
      ["560002", "Dr", 59360000],
      ["160005", "Dr", 5342400],
      ["160006", "Dr", 5342400],
      ["230004", "Cr", 68857600],
      ["240010", "Cr", 1187200],
    ]);
    assert.equal(cost(road)[1] - before[1], 59360000);
  }));

test("a hire by the m³ is held while no trip record is there, and never checked against hours", () =>
  inside(() => {
    const m = material({ vendor: "KEH", project: road });
    db.prepare("UPDATE proc_orders SET type='HIRE' WHERE id=?").run(m.o.id);
    db.prepare(
      "UPDATE proc_order_lines SET hire_unit='M3',hire_from='2026-11-01',hire_terms=? WHERE id=?",
    ).run(JSON.stringify({ basis: "M3", bodyMilli: 14000 }), m.line.id);
    const x = hired("HOUR", days212),
      body = crane({ machine: x.machine }, 212000, {
        ratePaise: 550000,
        line: { orderLineId: m.line.id, agreementId: undefined },
      }),
      b = send(body);
    assert.deepEqual(words(b), [["NO_TRIPS"]]);
    refuses(() => act(lakshmi, b), 409, /No trip record to check against/);
    // The record of trips joins later: confirmed trips × the measured body.
    const off = registerHireSource("M3", ({ line, order }) => {
      const trips = 15,
        volume = trips * JSON.parse(order.hire_terms).bodyMilli;
      return {
        unitsMilli: volume,
        extraMilli: 0,
        certified: [],
        excluded: [],
        ratePaise: order.rate_paise,
        rentPaise: 0,
        month: line.month,
      };
    });
    try {
      // 15 trips of 14 m³ are 210 m³: 2 m³ too many, above 0.50 %.
      assert.equal(see(b.id).lines[0].match.receivedMilli, 210000);
      assert.deepEqual(see(b.id).lines[0].match.words, [
        { key: "VOLUME", by: 2000 },
      ]);
    } finally {
      off();
    }
  }));

// ---------- service ----------
test("a service is matched with its order and the word of the Project Manager", () =>
  inside(() => {
    openBooks();
    const line = row(
        "SELECT l.* FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.reference='SO-0009'",
      ),
      before = cost(road),
      b = send({
        projectId: road,
        kind: "SERVICE",
        supplier: "SVT",
        invoiceNo: "SVT/9",
        invoiceDate: "2026-12-15",
        lines: [
          {
            orderLineId: line.id,
            quantityMilli: 1000,
            ratePaise: 48000000,
            gstCode: "GST18",
          },
        ],
        totalPaise: 56640000,
        tdsCode: "194J-TECH",
      });
    assert.deepEqual(words(b), [["SERVICE_OPEN"]]);
    refuses(() => act(lakshmi, b), 409, /Service not confirmed/);
    refuses(
      () => confirmService(deps, actor(lakshmi), b.id, { lineId: b.lines[0].id, quantityMilli: 1000 }),
      403,
      /Project Manager/,
    );
    const done = confirmService(deps, actor("venkat.s"), b.id, {
      lineId: b.lines[0].id,
      quantityMilli: 1000,
    });
    assert.deepEqual(words(done), [["MATCHED"]]);
    approve(b);
    run();
    const j = journalOf(b.id);
    assert.equal(j.state, "PICKED", logRow(j.id)?.facts);
    assert.deepEqual(
      entry(j.jid).at(-1),
      ["240010", "Cr", 960000],
    );
    // The commitment of the order became a cost, once.
    const after = cost(road);
    assert.deepEqual(
      [after[0] - before[0], after[1] - before[1]],
      [-48000000, 48000000],
    );
    assert.equal(
      row("SELECT billed_milli m FROM proc_order_lines WHERE id=?", line.id).m,
      1000,
    );
  }));

// ---------- a bill without an order ----------
const rent = (more = {}) => ({
  projectId: lake,
  kind: "DIRECT",
  supplier: "SRW",
  invoiceNo: "R/" + ++n,
  invoiceDate: "2026-12-10",
  expenseHead: "RENT",
  place: "PROJECT",
  lines: [
    {
      costCode: "SOH-EST",
      wbsCode: "LVR-A.01",
      amountPaise: 5000000,
      gstCode: "GST18",
    },
  ],
  totalPaise: 5900000,
  ...more,
});
test("a bill without an order: its paper, its place, its three approvals and its cost", () =>
  inside(() => {
    openBooks();
    const b = enter(rent());
    refuses(
      () => submitBill(deps, actor(naveen), b.id, key()),
      409,
      /photo or PDF/,
    );
    photo(b.id);
    submitBill(deps, actor(naveen), b.id, key());
    assert.deepEqual(words(see(b.id)), [["NO_CHECK"]]);
    act("ramesh.p", b);
    act(lakshmi, b);
    act(suresh, b);
    run();
    const j = journalOf(b.id);
    assert.equal(j.state, "PICKED", logRow(j.id)?.facts);
    // 10 % on the rent of a building.
    assert.deepEqual(entry(j.jid), [
      ["560004", "Dr", 5000000],
      ["160005", "Dr", 450000],
      ["160006", "Dr", 450000],
      ["230001", "Cr", 5400000],
      ["240010", "Cr", 500000],
    ]);
    // The head office: a department in place of a work of the project.
    refuses(
      () => enter(rent({ place: "HO", department: "Accounts" })),
      422,
      /cost code of the head office/,
    );
    const ho = send(
      rent({
        place: "HO",
        department: "Accounts",
        lines: [
          { costCode: "HOH-ADMIN", amountPaise: 5000000, gstCode: "GST18" },
        ],
      }),
    );
    for (const who of ["ravi.s", lakshmi, suresh]) act(who, ho);
    run();
    const h = journalOf(ho.id);
    assert.equal(h.state, "PICKED", logRow(h.id)?.facts);
    assert.deepEqual(entry(h.jid)[0], ["560005", "Dr", 5000000]);
  }));

test("a blocked head makes the GST a cost, and an unregistered supplier is under reverse charge", () =>
  inside(() => {
    openBooks();
    const food = send(
      rent({ expenseHead: "FOOD", tdsCode: "", totalPaise: 5900000 }),
    );
    assert.equal(food.lines[0].credit, "BLOCKED");
    for (const who of ["ramesh.p", lakshmi, suresh]) act(who, food);
    run();
    assert.deepEqual(entry(journalOf(food.id).jid), [
      ["560004", "Dr", 5900000],
      ["230001", "Cr", 5900000],
    ]);
    // The partner has no GSTIN: the tax is ours to pay.
    db.prepare(
      "UPDATE mdm_catalog SET details=json_remove(json_remove(details,'$.gstin'),'$.statutory') WHERE code='SRW'",
    ).run();
    const b = send(rent({ totalPaise: 5000000, tdsCode: "" }));
    assert.deepEqual(
      [b.reverseCharge, b.gstPaise, b.reversePaise, b.lines[0].credit],
      [true, 0, 900000, "RCM"],
    );
    for (const who of ["ramesh.p", lakshmi, suresh]) act(who, b);
    run();
    assert.deepEqual(entry(journalOf(b.id).jid), [
      ["560004", "Dr", 5000000],
      ["160010", "Dr", 900000],
      ["240017", "Cr", 900000],
      ["230001", "Cr", 5000000],
    ]);
  }));

test("a stopped or a composition GSTIN that charges GST holds the bill", () =>
  inside(() => {
    const m = material(),
      b = send(goods(m)),
      status = (v) =>
        db
          .prepare(
            "UPDATE mdm_catalog SET details=json_set(details,'$.statutory.gstins[0].status',?) WHERE code='GCA'",
          )
          .run(v);
    status("CANCELLED");
    refuses(() => act(lakshmi, b), 409, /GSTIN of the supplier is not active/);
    status("COMPOSITION");
    refuses(() => act(lakshmi, b), 409, /composition supplier cannot charge/);
    status("ACTIVE");
    act(lakshmi, b);
  }));

test("a supply from another state is IGST, and the credit lands in the registration of the project", () =>
  inside(() => {
    const b = enter(goods(material(), {}, { gstin: "37DEMOA0001A1Z2" }));
    assert.deepEqual(
      [b.interstate, b.igstPaise, b.cgstPaise, b.ourGstin.slice(0, 2)],
      [true, 64350000, 0, "36"],
    );
  }));

// ---------- the total of the paper ----------
test("the total of the paper is its lines and its GST, rounded to the rupee at most", () =>
  inside(() => {
    const m = material();
    const near = enter(goods(m, {}, { totalPaise: 421850099 }));
    assert.equal(near.roundingPaise, 99);
    for (const totalPaise of [421850100, 421849900, 0, 1.5])
      refuses(
        () => enter(goods(material(), {}, { totalPaise })),
        422,
        /differs from its lines|Enter the total/,
      );
    refuses(() => enter(goods(m, { quantityMilli: 0 })), 422, /quantity/);
    refuses(
      () => enter(goods(m, {}, { invoiceDate: "2026-12-19" })),
      422,
      /date of the invoice/,
    );
    refuses(() => enter(goods(m, {}, { supplier: "SKA" })), 422, /another supplier/);
  }));

// ---------- duplicates ----------
test("one invoice number of a supplier in a year is entered once, the same amount and day is shown", () =>
  inside(() => {
    const first = enter(goods(material(), {}, { invoiceNo: "GCA/0118-7" }));
    for (const invoiceNo of ["gca 118/7", "GCA-118-07", "Gca/0118.7"])
      refuses(
        () => enter(goods(material(), {}, { invoiceNo })),
        409,
        /entered already: APB/,
      );
    // Another year is another invoice.
    enter(
      goods(material(), {}, { invoiceNo: "GCA/0118-7", invoiceDate: "2026-03-31", receivedOn: "2026-04-02" }),
    );
    const twin = enter(goods(material(), {}, { invoiceNo: "GCA/555" }));
    assert.equal(twin.twin, first.invoiceNo);
    assert.equal(twin.state, "HELD");
    // The database holds the rule too.
    assert.throws(
      () =>
        copy("fin_ap_bills", `id='${first.id}'`, { number: "APB-T" }),
      /UNIQUE/,
    );
    // An invoice of Machinery is the same invoice.
    const bill = row(
      "SELECT b.*,(SELECT code FROM mdm_catalog p WHERE p.name=b.firm_name AND p.page='partners' LIMIT 1) code FROM plant_service_bills b WHERE b.kind<>'CASH' AND b.deleted_at IS NULL LIMIT 1",
    );
    if (bill?.code)
      refuses(
        () =>
          enter(
            rent({
              supplier: bill.code,
              invoiceNo: bill.invoice_no,
              invoiceDate: bill.invoice_date,
              receivedOn: day,
            }),
          ),
        409,
        /entered already/,
      );
  }));

test("a repeated request makes one bill", async () => {
  const user = await login(naveen),
    m = material(),
    body = { projectId: lake, kind: "GOODS", invoiceDate: "2026-11-02", ...goods(m) },
    id = randomUUID(),
    a = await user("fin/ap/bills", "POST", body, 201, id),
    b = await user("fin/ap/bills", "POST", body, 201, id);
  assert.equal(a.id, b.id);
  assert.equal(
    all("SELECT 1 FROM fin_ap_bills WHERE invoice_no=?", body.invoiceNo).length,
    1,
  );
  db.prepare("DELETE FROM fin_ap_bill_lines WHERE bill_id=?").run(a.id);
  db.prepare("DELETE FROM fin_ap_bills WHERE id=?").run(a.id);
});

// ---------- TDS ----------
const tds = (o) =>
  tdsOf(s, { projectId: road, partnerCode: "KEH", day, ...o });
test("the yearly threshold: only the part above it for goods, and it starts again with the year", () =>
  inside(() => {
    const goodsOf = (amountPaise, on = day) =>
        tds({ code: "194Q", partnerCode: "DTT", amountPaise, day: on }),
      count = (amount_paise, counted_on, financial_year) =>
        put("fin_ap_tds", {
          id: randomUUID(),
          company_id: "CLS",
          project_id: lake,
          created_at: day,
          created_by: "t",
          updated_at: day,
          updated_by: "t",
          partner_code: "DTT",
          financial_year,
          section_code: "194Q",
          source: "BILL",
          source_id: randomUUID(),
          source_no: "T",
          counted_on,
          amount_paise,
        });
    // ₹50,00,000.00 is the limit of the master.
    assert.equal(goodsOf(500000000).tdsPaise, 0);
    assert.deepEqual(
      [goodsOf(500001000).basePaise, goodsOf(500001000).tdsPaise],
      [1000, 1],
    );
    count(499000000, "2026-06-01", "2026-27");
    // ₹49.90 lakh before, ₹10 lakh now: 0.1 % on ₹9.90 lakh.
    assert.deepEqual(
      [goodsOf(100000000).basePaise, goodsOf(100000000).tdsPaise],
      [99000000, 99000],
    );
    // The year ends on 31 March. The next day the count starts again.
    assert.equal(goodsOf(100000000, "2027-03-31").basePaise, 99000000);
    assert.equal(goodsOf(100000000, "2027-04-01").basePaise, 0);
  }));

test("the lower deduction certificate counts up to its limit and its last day", () =>
  inside(() => {
    const ldc = {
      no: "LDC/1",
      section: "194I-PLANT",
      rateBp: 50,
      from: "2026-10-01",
      to: day,
      limitPaise: 60000000,
    };
    db.prepare(
      "UPDATE mdm_catalog SET details=json_set(details,'$.statutory',json(?)) WHERE code='KEH'",
    ).run(
      JSON.stringify({
        legalName: "KEH",
        pan: "DEMOB0003A",
        gstins: [
          { gstin: "37DEMOB0003A1Z1", stateCode: "37", status: "ACTIVE" },
        ],
        documents: {},
        ldc,
      }),
    );
    const of = (amountPaise, on = day) =>
      tds({ code: "194I-PLANT", amountPaise, day: on });
    assert.equal(of(40000000).tdsPaise, 200000);
    // ₹6 lakh at 0.50 %, the rest at 2 %.
    assert.equal(of(100000000).tdsPaise, 300000 + 800000);
    assert.equal(of(40000000, "2026-12-19").tdsPaise, 800000);
    atomic(db, () =>
      advanceTds(s, {
        projectId: road,
        partnerCode: "KEH",
        code: "194I-PLANT",
        id: "ADV-1",
        no: "ADV-1",
        day,
        amountPaise: 50000000,
        orderId: null,
      }),
    );
    assert.equal(of(20000000).certificatePaise, 10000000);
  }));

test("an advance has its TDS at the payment, and the bill of its order cuts only the rest", () =>
  inside(() => {
    const line = row(
        "SELECT l.* FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.reference='SO-0009'",
      ),
      paid = atomic(db, () =>
        advanceTds(s, {
          projectId: road,
          partnerCode: "SVT",
          code: "194J-TECH",
          id: "PAY-1",
          no: "PAY-1",
          day: "2026-12-10",
          amountPaise: 20000000,
          orderId: line.order_id,
        }),
      );
    assert.deepEqual([paid.tdsPaise, paid.netPaise], [400000, 19600000]);
    const b = enter({
      projectId: road,
      kind: "SERVICE",
      supplier: "SVT",
      invoiceNo: "SVT/10",
      invoiceDate: "2026-12-15",
      lines: [
        {
          orderLineId: line.id,
          quantityMilli: 1000,
          ratePaise: 48000000,
          gstCode: "GST18",
        },
      ],
      totalPaise: 56640000,
      tdsCode: "194J-TECH",
    });
    assert.deepEqual(
      [b.tds.advancePaise, b.tds.basePaise, b.tds.tdsPaise],
      [20000000, 28000000, 560000],
    );
    // The two together are the TDS of the whole order.
    assert.equal(b.tds.tdsPaise + paid.tdsPaise, 48000000 * 0.02);
  }));

test("no PAN and no rate for it: the bill waits, nobody guesses the rate of the law", () =>
  inside(() => {
    db.prepare(
      "UPDATE mdm_catalog SET details=json_remove(json_remove(details,'$.gstin'),'$.statutory') WHERE code='SRW'",
    ).run();
    const b = send(rent({ totalPaise: 5000000 }));
    assert.ok(b.holds.some((h) => h.key === "TDS_RATE"));
    refuses(() => act("ramesh.p", b), 409, /No TDS rate in force/);
  }));

// ---------- hold, approval, access ----------
test("a hold by hand stops the bill until it is taken away", () =>
  inside(() => {
    const b = send(goods(material()));
    refuses(
      () => holdBill(deps, actor(lakshmi), b.id, { reason: "Wait" }),
      422,
      /10 letters/,
    );
    refuses(
      () => holdBill(deps, actor(naveen), b.id, { reason: "Wait for the site" }),
      403,
      /denied/,
    );
    holdBill(deps, actor(lakshmi), b.id, { reason: "Wait for the test report" });
    refuses(() => act(lakshmi, b), 409, /Held by hand/);
    releaseBill(deps, actor(lakshmi), b.id);
    approve(b);
    refuses(
      () => holdBill(deps, actor(lakshmi), b.id, { reason: "Wait for the test report" }),
      409,
      /not waiting/,
    );
  }));

test("the maker never approves: an Accounts Manager's own bill goes to the CFO", () =>
  inside(() => {
    const b = send(goods(material()), lakshmi);
    refuses(() => act(lakshmi, b), 403, /maker/i);
    act(suresh, b);
    assert.equal(see(b.id).state, "APPROVED");
    refuses(
      () => changeBill(deps, actor(lakshmi), b.id, { version: 1 }),
      409,
      /with the approvers/,
    );
  }));

test("a returned bill is corrected, matched again and sent again", () =>
  inside(() => {
    const m = material(),
      body = goods(m, { ratePaise: 555000 }, { totalPaise: 425685000 }),
      b = send(body);
    act(lakshmi, b, "return");
    const back = see(b.id);
    assert.equal(back.state, "RETURNED");
    refuses(
      () => changeBill(deps, actor(naveen), b.id, { ...body, version: 1 }),
      409,
      /Record changed/,
    );
    const right = changeBill(deps, actor(naveen), b.id, {
      ...body,
      version: back.version,
      invoiceDate: "2026-11-02",
      lines: [{ ...body.lines[0], ratePaise: 550000 }],
      totalPaise: 421850000,
    });
    assert.deepEqual(words(right), [["MATCHED"]]);
    submitBill(deps, actor(naveen), b.id, key());
    approve(b);
    assert.equal(see(b.id).totalPaise, 421850000);
  }));

test("the desk, the list and the receipts count the same bills", () =>
  inside(() => {
    const ok = send(goods(material())),
      bad = send(goods(material(), { ratePaise: 555000 }, { totalPaise: 425685000 })),
      held = send(goods(material()));
    holdBill(deps, actor(lakshmi), held.id, { reason: "Wait for the test report" });
    const { counts, rows } = matchDesk(deps, actor(lakshmi), { projectId: lake });
    assert.equal(counts.waiting, rows.length);
    assert.equal(counts.matched + counts.held + counts.differs, counts.waiting);
    const own = [ok, bad, held].map((b) => rows.find((r) => r.id === b.id).state);
    assert.deepEqual(own, ["MATCHED", "HELD", "HELD"]);
    const list = listBills(deps, actor(lakshmi), { projectId: lake, filter: "held" });
    assert.equal(list.total, counts.held + counts.differs);
    assert.equal(
      listBills(deps, actor(lakshmi), { projectId: lake, search: ok.invoiceNo }).rows[0].netPaise,
      421850000,
    );
  }));

test("a receipt of more than 60 days without a bill is on the queue of Accounts", () =>
  inside(() => {
    const at = (receivedOn) => material({ receivedOn }).grn.reference,
      edge = at("2026-10-19"),
      old = at("2026-10-18"),
      rows = grni(deps, actor(naveen), { projectId: lake }).rows,
      find = (no) => rows.find((r) => r.grnNo === no);
    assert.deepEqual([find(edge).days, find(edge).old], [60, false]);
    assert.deepEqual([find(old).days, find(old).old], [61, true]);
    const mine = sections.get("fin-payables")(deps, actor(naveen), lake);
    assert.ok(mine.rows.some((r) => r.title.startsWith(old)));
    assert.equal(sections.get("fin-payables")(deps, actor("ramesh.p"), lake), null);
  }));

test("the routes answer from the server, by right and by project", async () => {
  const user = await login(naveen);
  for (const path of ["match-desk", "bills", "grni"]) {
    const page = await user("fin/ap/" + path);
    assert.ok(Array.isArray(page.rows), path);
  }
  const m = material(),
    body = { projectId: lake, kind: "GOODS", invoiceDate: "2026-11-02", ...goods(m) },
    made = await user("fin/ap/bills", "POST", body, 201);
  await user("fin/ap/bills/" + made.id + "/match", "POST", {});
  await user("fin/ap/bills", "POST", { ...body, supplier: "NOBODY" }, 422);
  await user("fin/ap/bills", "POST", { ...body, projectId: "all" }, 422);
  await user("fin/ap/choices?projectId=" + lake + "&supplier=GCA");
  // A Site Engineer has no part in supplier bills.
  const site = await login("kiran.j");
  for (const path of ["match-desk", "bills", "grni", "choices", "bills/" + made.id])
    await site("fin/ap/" + path, "GET", undefined, 403);
  await site("fin/ap/bills", "POST", body, 403);
  // Procurement of the bridge does not see a bill of Lakeview.
  const anand = await login("anand.k");
  await anand("fin/ap/bills/" + made.id, "GET", undefined, 403);
  await anand("fin/ap/bills?projectId=" + lake, "GET", undefined, 403);
  assert.ok(
    (await anand("fin/ap/bills")).rows.every((r) => r.project === road),
  );
  await anand("fin/ap/bills/" + made.id + "/hold", "POST", { reason: "Wait for the answer" }, 403);
});
test("the choices offer what can still be billed", () =>
  inside(() => {
    const m = material(),
      mine = () =>
        billChoices(deps, actor(naveen), { projectId: lake, supplier: "GCA" })
          .supplier.receipts.find((r) => r.id === m.got.id);
    assert.equal(mine().openMilli, 650000);
    enter(goods(m, { quantityMilli: 200000 }));
    assert.equal(mine().openMilli, 450000);
    enter(goods(m, { quantityMilli: 450000 }));
    assert.equal(mine(), undefined);
  }));

test("a bill stands in the chain of its receipt, and what is open to pay is the net amount", () =>
  inside(() => {
    openBooks();
    const m = material(),
      b = send(goods(m, { ratePaise: 555000 }, { totalPaise: 425685000 })),
      grnId = m.grn.id,
      seen = (type, id) => {
        const x = trace(deps, actor("lakshmi.v"), type, id);
        return Object.fromEntries(x.steps.map((r) => [r.step, [r.state, r.openPaise]]));
      };
    // A bill that waits takes nothing of its receipt yet.
    assert.deepEqual(seen("INV_GRN", grnId).ACCOUNTS_BILL, ["OPEN", 357500000]);
    askBill(deps, actor(lakshmi), b.id, {}, key());
    answer(b.id, "rajesh.b");
    const { debitNote } = makeNote(deps, actor(naveen), b.id, { reason: "Rate above the order" }, key());
    approve(b);
    for (const [type, id, left] of [["INV_GRN", grnId, 0], ["FIN_AP_BILL", b.id, null]]) {
      const x = seen(type, id);
      assert.deepEqual([x.ACCOUNTS_BILL, x.PAYMENT], [["DONE", left], ["OPEN", 421850000]]);
    }
    const links = all(
      "SELECT from_type,to_type,amount_paise FROM fin_doc_links WHERE (from_id=? OR to_id=?) AND deleted_at IS NULL ORDER BY from_type",
      b.id,
      b.id,
    );
    assert.deepEqual(
      links.map((l) => [l.from_type, l.to_type, l.amount_paise]).filter((l) => l[1] !== "FIN_JOURNAL"),
      [["FIN_AP_BILL", "FIN_AP_DEBIT_NOTE", debitNote.totalPaise], ["INV_GRN", "FIN_AP_BILL", 357500000]],
    );
  }));
