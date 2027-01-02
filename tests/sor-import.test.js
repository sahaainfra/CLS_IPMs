import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actor, db, login } from "./helpers/catchup.js";
import { demoFiles } from "./helpers/seeded.js";
import { migrateDown, migrateUp, openDatabase } from "../src/server/platform/db/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { withBd } from "../src/server/modules/bd/index.js";
import { withMdm } from "../src/server/modules/mdm/index.js";
import { submitBook } from "../src/server/modules/mdm/books.js";
import { applyImport, compareImport, exportBook, listImports, postImport, previewImport, putMap, readImport } from "../src/server/modules/mdm/sorImports.js";
import { bookItems, bookRecord, pick } from "../src/server/modules/mdm/sorLibrary.js";
import { columnsOf, headingOf, rateOf, readSheets } from "../src/server/modules/mdm/sorReader.js";
import { readWorkbook } from "../src/server/platform/files/workbook.js";
import { toWorkbook } from "../src/client/platform/print/toXlsx.js";
import { unitFor } from "../src/shared/sorImport.js";
import { roadsFile } from "../seeds/demo/rate-schedules/roadsFile.js";
const fileRoot = mkdtempSync(join(tmpdir(), "sor-import-"));
demoFiles(fileRoot);
test.after(() => rmSync(fileRoot, { recursive: true, force: true }));
const deps = withBd(withMdm({ db, config: { mode: "test", demo: true, fileRoot } })),
  on = (day) => ({ ...deps, clock: () => Date.parse(day + "T10:00:00+05:30") }),
  now = on("2026-12-20"),
  maker = actor("lakshmi.k"),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  fixture = (name) => readFileSync("tests/fixtures/sor/" + name);
const fails = (status, run, words = null) =>
  assert.throws(run, (e) => (e.status === status && (!words || e.message.includes(words))) || assert.fail(e.stack));
const aside = (run) => {
  db.exec("SAVEPOINT aside");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO aside;RELEASE aside");
  }
};
const facts = (more = {}) => ({
  authority_id: "STATE-PWD-TS",
  discipline: "CIVIL",
  book_kind: "SSR",
  code: "TEST-BOOK",
  title: "Book of the test",
  year_label: "2026-27",
  region_label: "Telangana",
  state_code: "TS",
  effective_from: "2026-06-01",
  fileName: "book.xlsx",
  ...more,
});
const upload = (data, more = {}, d = now, a = maker) => postImport(d, a, facts(more), typeof data === "string" ? fixture(data) : data, randomUUID()).id;
const sheetOf = (rows, name = "Rates") => Buffer.concat(toWorkbook([{ name, columns: ["Code", "Description", "Unit", "Rate"].map((label) => ({ label })), rows }]).map((x) => Buffer.from(x)));
// What the reader makes of a file without a person.
const readFile = (name) => {
  const book = readWorkbook(fixture(name)),
    plan = book.map((s) => {
      const h = headingOf(s);
      return { name: s.name, use: !!h, header: h?.row, last: h?.last, columns: h ? columnsOf(s, h) : [] };
    });
  return { ...readSheets(book, plan), plan };
};
const brief = (x) => x.items.map((i) => [i.code, i.unit, i.rate]);

test("(a) one sheet with chapter rows: the heading is found, each item stands in its chapter", () => {
  const x = readFile("a-one-sheet.xlsx");
  assert.equal(x.plan[0].header, 3);
  // "S.No" counts the rows; the code stands beside it.
  assert.deepEqual(x.plan[0].columns.map((c) => c.as), ["IGNORE", "CODE", "DESCRIPTION", "UNIT", "RATE"]);
  assert.deepEqual(x.chapters.map((c) => [c.code, c.title]), [["5", "CONCRETE WORK"], ["6", "BRICK WORK"]]);
  assert.deepEqual(x.items.map((i) => [i.code, i.chapter, i.unit, i.rate]), [
    ["5.01", "5", "cum", 512050],
    ["5.02", "5", "cum", 534000],
    ["6.01", "6", "cum", 611025],
    ["6.02", "6", "sqm", 91275],
  ]);
  assert.deepEqual(x.units[0], { from: "Cu.m", to: "cum", n: 1 });
  assert.equal(x.errors.length, 0);
});

test("(b) one sheet for each chapter: the name of the sheet is the chapter, 2.1 shown as 2.10 is the code 2.10", () => {
  const x = readFile("b-sheet-per-chapter.xlsx");
  assert.deepEqual(x.plan.map((p) => p.use), [false, true, true]);
  assert.deepEqual(x.chapters.map((c) => [c.code, c.title]), [["2", "Earth work"], ["3", "Steel work"]]);
  assert.deepEqual(brief(x), [["2.10", "cum", 21000], ["2.20", "cum", 26440], ["3.01", "kg", 9235]]);
});

test("(c) parent and child by the depth of the code, also from an older .xls file", () => {
  for (const name of ["c-depth.xlsx", "c-depth.xls"]) {
    const x = readFile(name),
      of = (code) => x.items.find((i) => i.code === code);
    assert.deepEqual(x.items.filter((i) => !i.item).map((i) => [i.code, i.level, i.kind]), [["5", 0, "NOT_PRICED"], ["5.1", 1, "NOT_PRICED"], ["5.22", 1, "NOT_PRICED"]]);
    assert.equal(of("5.1.3").words, "REINFORCED CEMENT CONCRETE, Providing and laying concrete, without shuttering and steel, Up to plinth, M25");
    // The unit stands with the heading, and (a) under 5.22.6 gets a code of its own.
    assert.deepEqual([of("5.1.3").unit, of("5.1.3").rate, of("5.22.6").unit, of("5.22.6.A").rate], ["cum", 912000, "kg", 320]);
    assert.deepEqual([x.counts.heads, x.counts.items, x.counts.subItems], [3, 4, 4]);
  }
});

test("(d) words that run over several rows are joined, and a note under the items is not an item's words", () => {
  const x = readFile("d-wrapped.xlsx");
  assert.equal(x.items[0].words, "Earthwork in excavation by mechanical means over areas, with disposal of the earth up to 50 m");
  assert.equal(x.items[1].words, "Filling with the excavated earth");
  assert.equal(x.counts.joined, 2);
  assert.deepEqual(x.warnings.map((w) => [w.row, w.kind]), [[7, "LEFT"]]);
});

test("(e) a rate is read however it is written, and what is no rate is said", () => {
  const x = readFile("e-rates.xlsx");
  assert.deepEqual(
    x.items.map((i) => [i.code, i.rate, i.kind, i.note, i.gone]),
    [
      ["1.01", 123450, "RATE", "", false],
      ["1.02", 123450, "RATE", "", false],
      ["1.03", 0, "NOT_PRICED", "", false],
      ["1.04", 215000, "RATE", "", false],
      ["1.05", 0, "AS_PER_ANALYSIS", "As per actual", false],
      ["1.06", 5840000, "RATE", "ex works", false],
      ["1.07", 9486, "RATE", "", false],
      ["1.08", 0, "RATE", "", true],
      ["1.09", 0, "AS_PER_ANALYSIS", "", false],
    ],
  );
  const cell = (t, n = null) => rateOf({ t, n });
  assert.equal(cell("₹1,11,234.50").paise, 11123450);
  assert.equal(cell("11237.01", 11237.010000000002).paise, 1123701);
  for (const wrong of ["12O.50", "abc", "-5", "1.2.3"]) assert.equal(cell(wrong).bad, true, wrong);
  assert.equal(rateOf({ t: "-5", n: -5 }).bad, true);
});

test("(f) a rate for each circle is a region rate, under a heading of two rows", () => {
  for (const name of ["f-regions.xlsx", "f-regions.xls"]) {
    const x = readFile(name);
    assert.deepEqual([x.plan[0].header, x.plan[0].last], [1, 2]);
    assert.deepEqual(x.items.map((i) => Object.fromEntries(i.regions)), [
      { "Kurnool circle": 184620, "Nandyal circle": 190275, "Anantapur circle": 181000 },
      { "Kurnool circle": 238615, "Anantapur circle": 229040 },
    ]);
    assert.deepEqual([x.items[0].rate, x.items[0].note], [184620, "Lead of 5 km"]);
  }
});

test("(g) a data book: the inputs of an analysis are lines of its item", () => {
  const x = readFile("g-data-book.xlsx"),
    [first, second] = x.items;
  assert.deepEqual([first.code, first.unit, first.rate, second.rate], ["4.01", "cum", 57859, 74210]);
  assert.deepEqual(first.inputs.map((i) => [i.kind, i.text, i.unit, i.quantityMilli, i.ratePaise]), [
    ["LABOUR", "Mate", "day", 480, 62000],
    ["LABOUR", "Unskilled labour", "day", 12000, 54000],
    ["MACHINERY", "Motor grader", "hour", 6000, 320000],
    ["MATERIAL", "Gravel of the grading of the table", "cum", 360000, 41000],
  ]);
  aside(() => {
    const id = upload("g-data-book.xlsx", { book_kind: "DATA_BOOK" }),
      book = applyImport(now, maker, id).id,
      kept = one("SELECT inputs_json,source_sheet,source_row FROM ra_sor_items WHERE book_id=? AND code='4.01'", book);
    assert.equal(JSON.parse(kept.inputs_json).length, 4);
    assert.deepEqual([kept.source_sheet, kept.source_row], ["Data Book", 3]);
  });
});

test("a .csv file is read, and a file that is no sheet is refused", () => {
  const x = readFile("rates.csv");
  assert.deepEqual(x.items.map((i) => [i.words, i.rate]), [["Excavation, in ordinary soil", 123450], ['Filling "well" rammed', 9800]]);
  fails(422, () => upload(Buffer.from("%PDF-1.7 and more words")), "PDF");
  fails(422, () => upload(Buffer.from("PK\u0003\u0004 broken file, not a workbook at all")), "cannot be read");
  fails(422, () => upload(Buffer.from("just words\nand more words\n")), "No sheet has a heading");
  fails(422, () => upload(Buffer.alloc(0)));
});

test("the units of the departments are the units of the company", () => {
  for (const [word, unit] of Object.entries({ "Cu.m": "cum", "Cum.": "cum", "per cum": "cum", "Sq. m": "sqm", RMT: "rm", Nos: "each", "M.T.": "MT", "L.S.": "LS", Kgs: "kg" })) assert.equal(unitFor(word), unit, word);
  assert.equal(unitFor("P.Mt"), null);
  assert.equal(unitFor("100 sqm"), null);
});

test("an unknown unit stops its row, and a person can say what it is", () =>
  aside(() => {
    const id = upload("faults.xlsx"),
      x = previewImport(now, maker, id);
    assert.deepEqual(x.errors.map((e) => [e.row, e.kind, e.value]), [
      [2, "UNIT", "P.Mt"],
      [4, "DOUBLE", "1.02 · Rates 3"],
      [5, "CODE", "Item without a code"],
      [6, "RATE", "12O.50"],
      [7, "WORDS", "1.06"],
    ]);
    assert.ok(!x.rows.some((r) => r.code === "1.01"));
    fails(422, () => applyImport(now, maker, id), "Correct the errors");
    fails(422, () => putMap(now, maker, id, { version: x.version, units: { "P.Mt": "parsec" } }));
    putMap(now, maker, id, { version: x.version, units: { "P.Mt": "MT" } });
    const after = previewImport(now, maker, id);
    assert.deepEqual([after.errors.length, after.rows[0].code, after.rows[0].unit], [4, "1.01", "MT"]);
    assert.equal(one("SELECT count(*) n FROM ra_sor_books WHERE code='TEST-BOOK'").n, 0);
  }));

test("the columns are changed on the screen, and next year's file of the book starts with them", () =>
  aside(() => {
    const rows = [["1.01", "Gravel laid and rolled", "cum", 1800], ["1.02", "Water bound macadam", "cum", 2300]],
      file = (labels) => Buffer.concat(toWorkbook([{ name: "S", columns: labels.map((label) => ({ label })), rows }]).map((x) => Buffer.from(x))),
      id = upload(file(["Code", "Description", "Unit", "Completed figure"])),
      r = readImport(now, maker, id),
      columns = r.sheets[0].columns;
    assert.deepEqual([columns[3].as, columns[3].region], ["REGION", "Completed figure"]);
    assert.equal(r.file.sha256, createHash("sha256").update(readFileSync(join(fileRoot, one("SELECT file_id f FROM ra_sor_imports WHERE id=?", id).f + ".original"))).digest("hex"));
    const plan = (as, i = 3) => [{ ...r.sheets[0], columns: columns.map((c, n) => (n === i ? { ...c, as } : c)) }];
    fails(409, () => putMap(now, maker, id, { version: 99, sheets: plan("RATE") }));
    fails(422, () => putMap(now, maker, id, { version: r.version, sheets: plan("UNIT") }), "Only one column");
    fails(422, () => putMap(now, maker, id, { version: r.version, sheets: plan("IGNORE", 0) }), "code and the description");
    fails(422, () => putMap(now, maker, id, { version: r.version, sheets: [{ ...r.sheets[0], use: false }] }), "Tick a sheet");
    fails(403, () => putMap(now, actor("prasad.v"), id, { version: r.version, sheets: plan("RATE") }));
    putMap(now, maker, id, { version: r.version, sheets: plan("RATE") });
    applyImport(now, maker, id);
    db.prepare("UPDATE ra_sor_books SET state='APPROVED' WHERE code='TEST-BOOK'").run();
    // The columns may stand in another order next year.
    const next = upload(Buffer.concat(toWorkbook([{ name: "New", columns: ["Code", "Completed figure", "Description", "Unit"].map((label) => ({ label })), rows: rows.map(([c, d, u, n]) => [c, n + 10, d, u]) }]).map((x) => Buffer.from(x))), { year_label: "2027-28", effective_from: "2026-12-01" }),
      again = readImport(now, maker, next);
    assert.equal(again.mappedFrom, "2026-27");
    assert.deepEqual(again.sheets[0].columns.map((c) => c.as), ["CODE", "RATE", "DESCRIPTION", "UNIT"]);
  }));

test("the demo: 2025-26 against 2024-25, with the six large changes first", () => {
  const id = one("SELECT id FROM ra_sor_imports WHERE year_label='2025-26'").id,
    x = previewImport(now, maker, id),
    c = compareImport(now, maker, id);
  assert.deepEqual([x.counts.chapters, x.counts.items, x.counts.heads, x.counts.errors, x.counts.warnings, x.counts.joined], [6, 56, 9, 0, 2, 14]);
  assert.deepEqual(x.warnings.map((w) => [w.kind, w.value]), [["ZERO", "8.08.1 · as per actual"], ["ZERO", "12.11.1 · as per actual"]]);
  assert.deepEqual(x.unitsChanged, [{ from: "Cu.m", to: "cum", n: 21 }, { from: "Sq.m", to: "sqm", n: 8 }]);
  assert.deepEqual(c.changes, { NEW: 4, CHANGED: 31, DELETED: 1, SAME: 20, alerts: 6 });
  assert.deepEqual([c.last.year, c.alertPercent, c.rows[0].percent, c.rows[5].alert, c.rows[6].alert], ["2024-25", 10, 14.2, true, false]);
  assert.deepEqual(compareImport(now, maker, id, { kind: "DELETED" }).rows.map((r) => [r.code, r.oldRate]), [["2.07", 16455]]);
  // Every rate of the edition is the rate of its row in the file.
  const book = readWorkbook(roadsFile("2025-26").bytes);
  for (const i of db.prepare("SELECT * FROM ra_sor_items WHERE book_id=(SELECT book_id FROM ra_sor_imports WHERE id=?) AND rate_kind='RATE' AND is_deleted_in_edition=0").all(id)) {
    const row = book.find((s) => s.name === i.source_sheet).rows.find((r) => r.n === i.source_row);
    assert.deepEqual([row.cells[0].t, rateOf(row.cells[3]).paise], [i.code, i.rate_paise]);
  }
  assert.equal(listImports(now, maker).rows[0].code, "APRB-SSR-RB");
  assert.equal(bookRecord(now, maker, x.book.id).source.name, "AP_SSR_2025-26_RB_demo.xlsx");
});

test("one file makes one draft, a corrected file takes its place, and a tender uses it after the release only", () =>
  aside(() => {
    const id = upload(sheetOf([["1.01", "Excavation in soil", "cum", 200], ["1.02", "Excavation in rock", "cum", 500]])),
      book = applyImport(now, maker, id).id,
      books = () => one("SELECT count(*) n FROM ra_sor_books WHERE code='TEST-BOOK'").n,
      row = (code) => one("SELECT * FROM ra_sor_items WHERE book_id=? AND code=?", book, code),
      offered = () => pick(now, maker, { state: "TS", discipline: "CIVIL" }).rows.some((b) => b.code === "TEST-BOOK");
    assert.equal(applyImport(now, maker, id).id, book);
    assert.equal(books(), 1);
    fails(409, () => putMap(now, maker, id, { version: 2, units: {} }), "saved already");
    // The corrected file: one rate moved, one item new, one gone.
    const second = upload(sheetOf([["1.01", "Excavation in soil", "cum", 210], ["1.03", "Excavation in hard soil", "cum", 300]]));
    assert.equal(applyImport(now, maker, second).id, book);
    assert.equal(books(), 1);
    assert.deepEqual([row("1.01").rate_paise, !!row("1.02").deleted_at, row("1.03").rate_paise], [21000, true, 30000]);
    assert.deepEqual(bookItems(now, maker, book).rows.map((r) => r.code), ["1.01", "1.03"]);
    // The draft of one person is not replaced by another, and the Estimation Manager makes books too.
    fails(403, () => upload("a-one-sheet.xlsx", {}, now, actor("prasad.v")), "Only the maker");
    fails(409, () => upload("a-one-sheet.xlsx", { year_label: "2027-28" }), "is open");
    assert.ok(applyImport(now, actor("prasad.v"), upload("a-one-sheet.xlsx", { code: "TEST-TWO" }, now, actor("prasad.v"))).id);
    // An item that comes back is the same row again.
    const was = row("1.02").id;
    applyImport(now, maker, upload(sheetOf([["1.01", "Excavation in soil", "cum", 210], ["1.02", "Excavation in rock", "cum", 510]])));
    assert.deepEqual([row("1.02").id, row("1.02").deleted_at, row("1.02").rate_paise], [was, null, 51000]);
    assert.equal(offered(), false);
    submitBook(now, maker, book, randomUUID());
    // While it waits for its release, and after that, the edition does not change.
    fails(409, () => upload(sheetOf([["1.01", "Excavation in soil", "cum", 1]])), "Edition already exists");
    assert.equal(offered(), false);
    // The first book of this authority, so the Director joins.
    for (const who of ["prasad.v", "anil.m", "ravi.s"]) {
      const flow = workflow(now),
        { taskId } = flow.protocol(actor(who), { docType: "SOR_EDITION", docId: book });
      flow.transition(actor(who), taskId, "act", { action: "approve" }, randomUUID());
    }
    assert.equal(offered(), true);
  }));

test("labour and material above the rate, a used code of another book and a wrong day are refused", () =>
  aside(() => {
    const parts = Buffer.concat(toWorkbook([{ name: "S", columns: ["Code", "Description", "Unit", "Rate", "Labour", "Material"].map((label) => ({ label })), rows: [["1.01", "Concrete in floors", "cum", 100, 60, 50], ["1.02", "Concrete in walls", "cum", 100, 40, 50]] }]).map((x) => Buffer.from(x))),
      x = previewImport(now, maker, upload(parts));
    assert.deepEqual(x.errors.map((e) => [e.row, e.kind]), [[2, "PARTS"]]);
    assert.deepEqual([x.rows[0].labour, x.rows[0].material], [4000, 5000]);
    fails(422, () => upload("a-one-sheet.xlsx", { code: "CPWD-DSR-CIV" }), "another book");
    fails(422, () => upload("a-one-sheet.xlsx", { effective_from: "2026-02-31" }));
    fails(422, () => upload("a-one-sheet.xlsx", { fileName: "../a.xlsx" }));
  }));

test("a file that was refused leaves nothing behind", () => {
  const count = () => readdirSync(fileRoot).length,
    before = count();
  fails(422, () => upload("a-one-sheet.xlsx", { authority_id: "NOBODY" }));
  aside(() => {
    db.exec("CREATE TEMP TRIGGER stop_import BEFORE INSERT ON ra_sor_imports BEGIN SELECT RAISE(ABORT,'stop'); END");
    try {
      assert.throws(() => upload("a-one-sheet.xlsx"), /stop/);
    } finally {
      db.exec("DROP TRIGGER stop_import");
    }
  });
  assert.equal(count(), before);
});

test("a book goes out to Excel in columns that the import reads back as the same book", () => {
  const book = one("SELECT * FROM ra_sor_books WHERE company_wide=1 AND code='CPWD-DSR-CIV' AND year_label='2023'"),
    { fileName, bytes } = exportBook(now, maker, book.id),
    again = readWorkbook(bytes),
    h = headingOf(again[0]),
    x = readSheets(again, [{ name: again[0].name, use: true, header: h.row, last: h.last, columns: columnsOf(again[0], h) }]),
    rows = bookItems(now, maker, book.id, { chapter: "5" }).rows;
  assert.equal(fileName, "CPWD-DSR-CIV-2023.xlsx");
  assert.deepEqual(x.errors, []);
  for (const r of rows) {
    const i = x.items.find((n) => n.code === r.code);
    assert.deepEqual([i.words, i.unit, i.rate, i.labour], [r.words, r.unit, r.deleted ? 0 : r.rate, r.labour], r.code);
  }
});

test("the routes: the right, the binary body, a repeated request, and the whole way to the draft", async () => {
  const get = await login("lakshmi.k"),
    site = await login("kiran.j");
  for (const path of ["imports", "imports/x", "imports/x/preview", "imports/x/compare"]) await site("mdm/sor/" + path, "GET", undefined, 403);
  await site("mdm/sor/imports/x/map", "PUT", {}, 403);
  await site("mdm/sor/imports/x/apply", "POST", {}, 403);
  await site("mdm/sor/imports", "POST", {}, 403);
  await get("mdm/sor/imports", "POST", {}, 415);
  await get("mdm/sor/imports/x", "GET", undefined, 404);
  const list = await get("mdm/sor/imports"),
    id = list.rows.find((r) => r.year === "2025-26").id;
  assert.ok(list.choices.books.some((b) => b.code === "APRB-SSR-RB"));
  assert.equal((await get("mdm/sor/imports/" + id + "/compare?kind=NEW")).rows.length, 4);
  await get("mdm/sor/imports/" + id + "/compare?kind=ODD", "GET", undefined, 422);
  const { id: book } = await get("mdm/sor/imports/" + id + "/apply", "POST", {}, 201);
  assert.equal(book, one("SELECT book_id b FROM ra_sor_imports WHERE id=?", id).b);
});

test("the flag closes the page, and the way back takes the tables away", () => {
  aside(() => {
    db.prepare("UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.mdm.p0651'").run();
    fails(404, () => listImports(now, maker));
  });
  const own = openDatabase(":memory:");
  migrateUp(own);
  const has = () => own.prepare("SELECT count(*) n FROM sqlite_master WHERE name='ra_sor_imports'").get().n;
  for (let i = 0; has() && i < 400; i++) migrateDown(own);
  assert.equal(own.prepare("SELECT count(*) n FROM pragma_table_info('ra_sor_items') WHERE name='source_row'").get().n, 0);
  migrateUp(own);
  assert.equal(has(), 1);
  own.close();
});
