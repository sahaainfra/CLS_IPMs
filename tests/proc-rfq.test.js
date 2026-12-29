import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { login, db, actor } from "./helpers/catchup.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { oneIndent } from "../src/server/modules/proc/indents.js";
import {
  addQuote as makeQuote,
  changeQuote,
  closeRfq,
  createRfq as makeRfq,
  listRfqs,
  oneRfq,
  rfqStart,
  sendRfq,
} from "../src/server/modules/proc/rfqs.js";
import { atomic } from "../src/server/modules/updates/store.js";
import { saveVendorList } from "../src/server/modules/proc/vendors.js";
const deps = withProc(
  withBudget({
    db,
    clock: () => Date.parse("2026-12-18T06:00Z"),
    config: { mode: "test", demo: true },
  }),
);
// A route saves in one transaction. So does one made here.
const createRfq = (...values) => atomic(db, () => makeRfq(...values));
const addQuote = (...values) => atomic(db, () => makeQuote(...values));
const lake = "LVR-A",
  buyer = actor("sunil.t"),
  vendor = (code) =>
    db
      .prepare("SELECT id FROM mdm_catalog WHERE page='partners' AND code=?")
      .get(code).id;
const refuses = (run, status, message) =>
  assert.throws(run, (e) => {
    assert.equal(e.status, status, e.message);
    assert.match(e.message, message);
    return true;
  });
// The steel and the cement of the demo are free again for new requests.
const free = (reference) => {
  db.exec("UPDATE proc_orders SET state='CANCELLED' WHERE type='PO'");
  db.prepare(
    "UPDATE proc_indent_lines SET ordered_milli=0 WHERE indent_id=(SELECT id FROM proc_indents WHERE reference=?)",
  ).run(reference);
  db.prepare(
    "UPDATE proc_indent_lines SET rfq_line_id=NULL WHERE indent_id=(SELECT id FROM proc_indents WHERE reference=?)",
  ).run(reference);
  return db
    .prepare(
      "SELECT id FROM proc_indent_lines WHERE indent_id=(SELECT id FROM proc_indents WHERE reference=?)",
    )
    .get(reference).id;
};
const ask = (line, vendors, more = {}) => ({
  projectId: lake,
  lines: [line],
  vendors: vendors.map(vendor),
  closesOn: "2026-12-22",
  ...more,
});
const quote = (rfq, code, ratePaise, more = {}) => ({
  vendorId: vendor(code),
  creditDays: 45,
  deliveryDays: 10,
  lines: [{ lineId: rfq.lines[0].id, ratePaise, gstCode: "GST18", ...more }],
});
test("the demo requests have their rates, the lowest and the shorter credit", () => {
  const rfq = (who, id) =>
    oneRfq(deps, actor(who), id).quoteRows.map((q) => [
      q.vendor,
      q.lines[0].ratePaise,
      q.lines[0].landedPaise,
      q.lines[0].lowest,
      q.shorterCredit,
    ]);
  assert.deepEqual(rfq("sunil.t", "RFQ-0031"), [
    ["Godavari Cement Agencies", 30900, 30900, true, false],
    ["Krishna Cement Distributors", 30750, 31200, false, true],
    ["Nalgonda Cement Traders", 31050, 31050, false, false],
  ]);
  assert.deepEqual(rfq("sunil.t", "RFQ-0032"), [
    ["Deccan TMT Traders", 6990000, 6990000, true, false],
    ["Rayalaseema Steel Stockists", 7045000, 7105000, false, false],
  ]);
  assert.deepEqual(rfq("anand.k", "RFQ-0034"), [
    ["Rayalaseema Steel Stockists", 6240000, 6240000, true, false],
    ["Deccan TMT Traders", 6190000, 6325000, false, false],
  ]);
  assert.deepEqual(
    listRfqs(deps, actor("rajesh.b"), {}).rows.map((r) => r.reference),
    ["RFQ-0034", "RFQ-0032", "RFQ-0031", "RFQ-0027"],
  );
  assert.equal(listRfqs(deps, buyer, { status: "SENT" }).rows.length, 0);
  assert.equal(
    oneIndent(deps, buyer, "MR-0203").lines[0].rfqs[0].reference,
    "RFQ-0032",
  );
  assert.equal(rfqStart(deps, buyer, lake).lines.length, 0);
});
test("three vendors, or a reason of ten letters", () => {
  const line = free("MR-0203"),
    two = ["DTT", "RSS"];
  refuses(
    () => createRfq(deps, buyer, ask(line, two), "k1"),
    422,
    /Fewer than three/,
  );
  refuses(
    () => createRfq(deps, buyer, ask(line, two, { reason: "Only two" }), "k2"),
    422,
    /10 letters/,
  );
  const rfq = createRfq(
    deps,
    buyer,
    ask(line, two, { reason: "Only two approved steel vendors" }),
    "k3",
  );
  assert.equal(rfq.state, "DRAFT");
  assert.equal(rfq.lines[0].budgetPaise, 147290000);
  refuses(
    () => createRfq(deps, buyer, ask(line, two), "k4"),
    409,
    /has a request already/,
  );
});
test("a vendor on hold or of another category is refused", () => {
  const line = free("MR-0198");
  refuses(
    () => createRfq(deps, buyer, ask(line, ["GCA", "PILING"]), "k5"),
    422,
    /Krishna Piling · On hold: bank change being checked by Padma L/,
  );
  refuses(
    () => createRfq(deps, buyer, ask(line, ["GCA", "DTT"]), "k6"),
    422,
    /Deccan TMT Traders is not on the approved list/,
  );
});
test("quotations: landed rate, GST beside it, no change after the close", () => {
  let rfq = createRfq(
    deps,
    buyer,
    ask(free("MR-0198"), ["GCA", "KCD", "NCT"]),
    "k7",
  );
  refuses(
    () => addQuote(deps, buyer, rfq.id, quote(rfq, "GCA", 30900)),
    409,
    /Send the request first/,
  );
  sendRfq(deps, buyer, rfq.id);
  refuses(() => sendRfq(deps, buyer, rfq.id), 409, /already/);
  refuses(() => closeRfq(deps, buyer, rfq.id), 409, /one quotation/);
  refuses(
    () =>
      addQuote(
        deps,
        buyer,
        rfq.id,
        quote(rfq, "GCA", 30900, { gstCode: "GST28" }),
      ),
    422,
    /GST code in force/,
  );
  // GST changes nothing in the order of the vendors.
  addQuote(
    deps,
    buyer,
    rfq.id,
    quote(rfq, "GCA", 31000, { freightPaise: 0, gstCode: "GST40" }),
  );
  rfq = addQuote(
    deps,
    buyer,
    rfq.id,
    quote(rfq, "KCD", 30800, {
      freightPaise: 150,
      otherPaise: 100,
      gstCode: "GST0",
    }),
  );
  let [first, second] = rfq.quoteRows;
  assert.equal(second.lines[0].landedPaise, 31050);
  assert.deepEqual(
    [first.lines[0].lowest, second.lines[0].lowest],
    [true, false],
  );
  refuses(
    () => addQuote(deps, buyer, rfq.id, quote(rfq, "KCD", 30800)),
    409,
    /Change it/,
  );
  const next = { ...quote(rfq, "KCD", 30800), version: second.version };
  rfq = changeQuote(deps, buyer, second.id, next);
  [first, second] = rfq.quoteRows;
  assert.equal(second.lines[0].lowest, true);
  refuses(() => changeQuote(deps, buyer, second.id, next), 409, /changed/);
  refuses(
    () => addQuote(deps, actor("ramesh.p"), rfq.id, quote(rfq, "NCT", 1)),
    403,
    /denied/,
  );
  assert.equal(closeRfq(deps, buyer, rfq.id).state, "CLOSED");
  refuses(
    () =>
      changeQuote(deps, buyer, second.id, { ...next, version: second.version }),
    409,
    /closed/,
  );
});
test("the approved list: changes, audit, words and rights over the API", async () => {
  const api = await login("rajesh.b"),
    path = "proc/vendor-list",
    { categories } = await api(path);
  assert.deepEqual(
    categories.find((c) => c.code === "CEM"),
    { code: "CEM", name: "Cement", group: "Civil materials", vendors: 3 },
  );
  const steel = await api(path + "?categoryId=STL");
  assert.deepEqual(
    steel.vendors.map((v) => [v.name, v.label, v.lastOrder !== null]),
    [
      ["Deccan TMT Traders", "Approved", true],
      ["Rayalaseema Steel Stockists", "Approved", true],
    ],
  );
  assert.equal(
    steel.others.find((v) => v.name === "Krishna Piling").hold,
    "bank change being checked by Padma L",
  );
  const rows = steel.vendors.map((v) => ({
    vendorId: v.id,
    validTo: v.validTo,
    termCode: v.termCode,
  }));
  const before = db.prepare("SELECT count(*) n FROM core_audit").get().n;
  const saved = await api(path + "/STL", "PUT", {
    version: steel.version,
    vendors: [
      { ...rows[0], validTo: "2026-01-01" },
      { vendorId: vendor("PILING") },
    ],
  });
  assert.deepEqual(
    saved.vendors.map((v) => [v.name, v.label]),
    [
      ["Deccan TMT Traders", "Expired"],
      ["Krishna Piling", "On hold"],
    ],
  );
  assert.ok(db.prepare("SELECT count(*) n FROM core_audit").get().n > before);
  await api(
    path + "/STL",
    "PUT",
    { version: steel.version, vendors: rows },
    409,
  );
  refuses(
    () => saveVendorList(deps, buyer, "STL", { version: "0", vendors: [] }),
    403,
    /denied/,
  );
});
test("rights of another project, and one paper per vendor", async () => {
  refuses(() => oneRfq(deps, buyer, "RFQ-0034"), 403, /denied/);
  refuses(() => sendRfq(deps, actor("anand.k"), "RFQ-0032"), 403, /denied/);
  refuses(() => listRfqs(deps, actor("kiran.j"), {}), 403, /denied/);
  const api = await login("sunil.t"),
    rfq = await api("proc/rfqs/RFQ-0032"),
    { id } = rfq.vendorRows[0];
  const { rfqPdf } = await import("../src/server/modules/proc/rfqs.js");
  const { bytes, fileName } = await rfqPdf(deps, buyer, "RFQ-0032", id);
  assert.equal(fileName, "RFQ-0032-DTT.pdf");
  // The request, and the annexure with the terms asked for (ERP-241).
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2);
  await assert.rejects(rfqPdf(deps, buyer, "RFQ-0032", vendor("GCA")), {
    status: 404,
  });
});
