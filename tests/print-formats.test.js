import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { login, db, actor } from "./helpers/catchup.js";
import { withSetup } from "../src/server/modules/core/setup.js";
import {
  listFormats,
  printPaper,
  reviseFormat,
  samplePaper,
} from "../src/server/modules/core/documentFormats.js";
import { letterhead } from "../src/server/modules/core/reports.js";
import { atomic } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { sampleData } from "../src/shared/print/samples.js";
const deps = withSetup({
    db,
    clock: () => Date.parse("2026-12-18T06:00Z"),
    config: { mode: "test", demo: true },
  }),
  flow = workflow(deps),
  docType = "CORE_FORMAT",
  no = "CLS/PUR/F-01";
let n = 0;
const act = (who, docId, action, comment = "Checked the sample") =>
  flow.transition(
    actor(who),
    flow.protocol(actor(who), { docType, docId }).taskId,
    "act",
    { action, comment },
    "act-" + n++,
  );
const one = (formatNo = no) =>
  listFormats(deps, actor("sridhar.v"), {}).formats.find(
    (f) => f.formatNo === formatNo,
  );
const revise = (layout, reason = "The terms fit on one page") =>
  atomic(db, () =>
    reviseFormat(
      deps,
      actor("sridhar.v"),
      one().id,
      { layout, reason },
      "revise-" + n++,
    ),
  );
const refuses = (run, status, message) =>
  assert.rejects(
    async () => run(),
    (e) => {
      assert.equal(e.status, status, e.message);
      assert.match(e.message, message);
      return true;
    },
  );
const print = (docId, extra = {}) =>
  printPaper(deps, actor("rajesh.b"), {
    formatNo: no,
    data: { ...sampleData(no), number: docId },
    projectId: "LVR-A",
    docType: "TEST_ORDER",
    docId,
    issued: true,
    q: { view: "pages" },
    ...extra,
  });
const words = (paper) =>
  paper.pages.flatMap((p) =>
    p.ops.filter((o) => o.t === "text").map((o) => o.s),
  );
test("the register: 28 papers in eight modules, each with its number and revision", async () => {
  const get = await login("sridhar.v"),
    all = await get("core/document-formats");
  // The written safety warning came with ERP-122.
  assert.equal(all.formats.length, 28);
  assert.equal(all.canEdit, true);
  const { formats } = await get("core/document-formats?module=STR");
  assert.deepEqual(
    formats.map((f) => [f.formatNo, f.title]),
    [
      ["CLS/STR/F-01", "Goods receipt note"],
      ["CLS/STR/F-02", "Delivery challan"],
      ["CLS/STR/F-03", "Issue slip"],
      ["CLS/STR/F-04", "Return note"],
      ["CLS/STR/F-05", "Gate pass"],
      ["CLS/STR/F-06", "Stock adjustment"],
      ["CLS/STR/F-07", "Material reconciliation"],
    ],
  );
  await get("core/document-formats?module=XYZ", "GET", undefined, 422);
});
test("the sample follows the choices and holds no real number", async () => {
  const get = await login("sridhar.v"),
    path = "core/document-formats/" + encodeURIComponent(no + ":0") + "/sample";
  // The company's own number never stands on a sample.
  const own = "36COMPANYGSTIN1",
    { companyId } = actor("sridhar.v"),
    held = letterhead(db, companyId).gstin,
    put = (v) =>
      db
        .prepare("UPDATE core_companies SET gstin=? WHERE id=?")
        .run(v, companyId);
  put(own);
  const pdf = await get(path + "?style=light&termsPlace=same-page&mono=true");
  const pages = await get(path + "?view=pages&termsPlace=same-page");
  assert.ok((await PDFDocument.load(pdf)).getPageCount() >= 1);
  assert.ok(pages.pages.every((p) => p.marks[0].s === "SAMPLE"));
  assert.equal(pages.faults, 0);
  put(held);
  const text = words(pages).join(" ");
  assert.ok(!text.includes(own));
  assert.doesNotMatch(text, /\d{2}[A-WYZ]{5}\d{4}[A-WYZ]\d[A-Z]\w/);
  assert.doesNotMatch(text, /\d{9,}/);
  await get(path + "?style=round", "GET", undefined, 422);
  await get("core/document-formats/none/sample", "GET", undefined, 404);
});
test("without the right: 403 on every route", async () => {
  const get = await login("kiran.j"),
    id = "core/document-formats/" + encodeURIComponent(no + ":0");
  await get("core/document-formats", "GET", undefined, 403);
  await get(id + "/sample", "GET", undefined, 403);
  await get(id + "/revisions", "POST", {}, 403);
  // The module's manager sees the register and does not change it.
  const see = await login("rajesh.b");
  assert.equal((await see("core/document-formats")).canEdit, false);
  await see(id + "/revisions", "POST", {}, 403);
});
test("a change is a new revision through the manager and the Director", async () => {
  const before = await print("ORDER-1");
  assert.ok(words(before).includes("R0 of 23 Dec 2026"));
  await refuses(() => revise({ style: "round" }), 422, /Unknown layout/);
  await refuses(() => revise({ style: "light" }, " "), 422, /reason/);
  await refuses(() => revise({ style: "boxes" }), 422, /Nothing is changed/);
  const { id, revision } = revise({ style: "light", termsPlace: "same-page" });
  assert.equal(revision, 1);
  assert.equal(one().pending.id, id);
  assert.equal(one().revision, 0);
  await refuses(() => revise({ style: "compact" }), 409, /waits for approval/);
  assert.deepEqual(
    flow.protocol(actor("rajesh.b"), { docType, docId: id }).details?.format
      ?.changes,
    [
      ["Look", "Boxes", "Light"],
      ["Place of the terms", "Annexure", "Same page"],
    ],
  );
  act("rajesh.b", id, "approve");
  assert.equal(one().revision, 0);
  act("ravi.s", id, "approve");
  const now = one();
  assert.deepEqual(
    [now.revision, now.layout.style, now.pending, now.history[0].approvedBy],
    [
      1,
      "light",
      undefined,
      db.prepare("SELECT name FROM iam_users WHERE login='ravi.s'").get().name,
    ],
  );
  assert.deepEqual(
    now.history.map((h) => h.state),
    ["ACTIVE", "SUPERSEDED"],
  );
  // The older revision does not print, and the paper that was issued keeps it.
  await refuses(
    () => samplePaper(deps, actor("sridhar.v"), no + ":0"),
    409,
    /superseded by R1/,
  );
  assert.ok(words(await print("ORDER-1")).includes("R0 of 23 Dec 2026"));
  assert.ok(words(await print("ORDER-2")).includes("R1 of 18 Dec 2026"));
});
test("a rejected change leaves the format as it is", () => {
  const { id } = revise({ style: "compact" });
  act("rajesh.b", id, "reject");
  assert.deepEqual([one().revision, one().pending], [1, undefined]);
});
test("a draft carries its mark, and the copies are those of the format", async () => {
  const draft = await print("ORDER-3", { issued: false });
  assert.ok(draft.pages.every((p) => /NOT APPROVED/.test(p.marks[0].s)));
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_paper_issues WHERE doc_id='ORDER-3'",
      )
      .get().n,
    0,
  );
  const challan = (copies) =>
    print("CHALLAN-1", {
      formatNo: "CLS/STR/F-02",
      data: sampleData("CLS/STR/F-02"),
      q: { view: "pages", copies },
    });
  const all = await challan(),
    second = await challan("1");
  assert.equal(all.copyMarks.length, 3);
  assert.equal(all.pages.length, 3 * second.pages.length);
  assert.ok(words(second).some((s) => /Duplicate for transporter/i.test(s)));
  await refuses(() => challan("7"), 422, /Choose copies/);
});
test("a tax invoice without a needed part is refused with the part named", async () => {
  const invoice = (change) =>
    print("INVOICE-1", {
      formatNo: "CLS/BIL/F-30",
      data: { ...sampleData("CLS/BIL/F-30"), ...change },
    });
  await invoice({});
  await refuses(
    () => invoice({ number: "INV/2026-27/00001234" }),
    422,
    /invoice number of 1 to 16/,
  );
  await refuses(
    () => invoice({ reverseCharge: undefined, date: "" }),
    422,
    /missing invoice date, reverse charge/,
  );
  await refuses(
    () => invoice({ eInvoice: true, irn: undefined }),
    422,
    /IRN with its QR code/,
  );
});
