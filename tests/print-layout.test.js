import {say} from "../src/shared/words/say.js";
import test from "node:test";
import assert from "node:assert/strict";
import * as lib from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { printFonts } from "../src/server/platform/print/fonts.js";
import { defaultLayout } from "../src/shared/print/formats.js";
import { builders, makePaper, marks } from "../src/shared/print/paper.js";
import { sampleData } from "../src/shared/print/samples.js";
import { createFaces } from "../src/shared/print/renderPdf.js";
import { printWords } from "../src/shared/i18n/print.js";
import { clean } from "../src/shared/print/layout.js";
const fonts = await printFonts(),
  faces = createFaces(fontkit, fonts);
const order = async (options = {}, layout = {}, change = {}) => {
  const made = await makePaper(
    {
      format: {
        no: "CLS/PUR/F-01",
        rev: "R0",
        date: "23 Dec 2026",
        orientation: "portrait",
      },
      layout: { ...defaultLayout, ...layout },
      data: { ...sampleData("CLS/PUR/F-01", options), ...change },
      words: printWords(layout.secondLanguage),
    },
    { lib, fontkit, fonts, faces, pdf: false },
  );
  assert.deepEqual(made.faults, []);
  return made.pages;
};
const texts = (page) => page.ops.filter((o) => o.t === "text"),
  has = (page, name) => page.regions.some((r) => r.name === name),
  says = (page, s) => texts(page).some((o) => o.s.includes(s));
test("a long text wraps, is not cut and is never under 7 pt", async () => {
  const pages = await order({ lines: 6, long: true }),
    detail = sampleData("CLS/PUR/F-01", { long: true }).lines[0].detail,
    all = pages.flatMap(texts);
  assert.ok(all.every((o) => o.pt >= 7));
  const printed = all
    .map((o) => o.s)
    .join("")
    .replace(/\s/g, "");
  assert.ok(printed.includes(clean(detail).replace(/\s/g, "")));
  assert.ok(!printed.includes("…"));
});
test("120 lines: the header, the carried and the brought amount on every page", async () => {
  const pages = await order({ lines: 120 }),
    rows = pages.filter((p) => p.regions.some((r) => r.name === "items-rows"));
  assert.ok(rows.length > 3);
  rows.forEach((p, i) => {
    assert.ok(says(p, "Item description"));
    if (i) assert.ok(says(p, "Brought from page " + rows[i - 1].n));
    if (i < rows.length - 1) assert.ok(says(p, "Carried to page " + (p.n + 1)));
  });
  // The totals stand under the last rows of the table.
  assert.ok(
    pages.filter((p) => has(p, "totals")).every((p) => rows.includes(p)),
  );
  pages.forEach((p, i) => assert.ok(says(p, `${i + 1} of ${pages.length}`)));
});
test("a row that is longer than a page goes on, line by line", async () => {
  const [line] = sampleData("CLS/PUR/F-01").lines;
  const pages = await order(
    { clauses: 0 },
    {},
    {
      lines: [
        {
          ...line,
          detail: Array.from({ length: 900 }, (_, i) => "word" + i).join(" "),
        },
      ],
    },
  );
  assert.ok(pages.length > 1);
  assert.ok(says(pages[1], "Item description"));
});
test("wide amounts keep one line, make the table smaller or turn the page", async () => {
  const pages = await order({ lines: 4, big: true });
  assert.ok(pages.every((p) => texts(p).every((o) => o.pt >= 7)));
  // Ten columns of money need the wide page.
  const { pages: wide, faults } = await makePaper(
    {
      format: {
        no: "CLS/PUR/F-05",
        rev: "R0",
        date: "23 Dec 2026",
        orientation: "portrait",
      },
      layout: defaultLayout,
      data: {
        ...sampleData("CLS/PUR/F-05"),
        columns: [
          { k: "item", label: "Item", min: 40 },
          ...Array.from({ length: 9 }, (_, i) => ({
            k: "m" + i,
            label: "Amount " + i,
            type: "money",
          })),
        ],
        lines: [
          {
            item: "Cement",
            ...Object.fromEntries(
              Array.from({ length: 9 }, (_, i) => ["m" + i, 98765432100]),
            ),
          },
        ],
        sum: undefined,
      },
    },
    { lib, fontkit, fonts, faces, pdf: false },
  );
  assert.deepEqual(faults, []);
  assert.ok(wide[0].w > wide[0].h);
});
test("signatures: one row, on the order or after the terms, three or four in a row", async () => {
  const place = async (layout) => {
    const pages = await order({ clauses: 40 }, layout),
      found = pages.filter((p) => has(p, "signatures"));
    assert.equal(found.length, 1);
    return [found[0].n, pages.length];
  };
  const [first] = await place({ signaturesAt: "order" }),
    [last, count] = await place({ signaturesAt: "end" });
  assert.ok(first < last);
  assert.equal(last, count);
  await place({ signPerRow: 3 });
});
test("Telugu and Hindi print whole, with the words of the form beside the English", async () => {
  for (const [language, word] of [
    ["te", say("te","PURCHASE ORDER")],
    ["hi", say("hi","PURCHASE ORDER")],
  ]) {
    const pages = await order({ language }, { secondLanguage: language });
    assert.ok(says(pages[0], "PURCHASE ORDER"));
    assert.ok(says(pages[0], word));
  }
});
test("a black and white print has no blue, and a sign without a letter is replaced", async () => {
  const pages = await order({}, { mono: true });
  const grey = (c) =>
    !c || (c.slice(1, 3) === c.slice(3, 5) && c.slice(3, 5) === c.slice(5, 7));
  assert.ok(
    pages[0].ops
      .filter((o) => o.t !== "text")
      .every((o) => grey(o.fill) && grey(o.line ?? o.color)),
  );
  assert.equal(clean("≤ φ 2½ m³"), "<= Ø 2 1/2 m3");
});
test("every format of the register makes a PDF with its mark across the page", async () => {
  for (const no of Object.keys(builders)) {
    const { bytes, pages } = await makePaper(
      {
        format: { no, rev: "R0", date: "23 Dec 2026", orientation: "portrait" },
        layout: defaultLayout,
        data: sampleData(no),
        marks: [marks.sample],
      },
      { lib, fontkit, fonts, faces },
    );
    assert.equal(
      (await lib.PDFDocument.load(bytes)).getPageCount(),
      pages.length,
    );
    assert.ok(
      pages.every((p) => p.marks[0].s === "SAMPLE"),
      no,
    );
  }
});
