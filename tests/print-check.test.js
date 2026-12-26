import test from "node:test";
import assert from "node:assert/strict";
import fontkit from "@pdf-lib/fontkit";
import { printFonts } from "../src/server/platform/print/fonts.js";
import { defaultLayout } from "../src/shared/print/formats.js";
import { paperDocument } from "../src/shared/print/paper.js";
import { sampleData } from "../src/shared/print/samples.js";
import { createFaces } from "../src/shared/print/renderPdf.js";
import { createLayout, layoutDocument } from "../src/shared/print/layout.js";
import { checkLayout } from "../src/shared/print/check.js";
const faces = createFaces(fontkit, await printFonts()),
  engine = createLayout({ measure: faces.measure }),
  data = sampleData("CLS/PUR/F-01", { lines: 25 }),
  doc = paperDocument({
    format: { no: "CLS/PUR/F-01", rev: "R0", date: "23 Dec 2026" },
    layout: defaultLayout,
    data,
  }),
  expect = data.lines.map((l) => l.name);
const codes = (spoil = () => {}, input = doc, missing = new Set()) => {
  const laid = layoutDocument(engine, input);
  spoil(laid, laid.pages);
  return new Set(
    checkLayout(laid, { expect, missing, doc: input }).map((f) => f.code),
  );
};
const texts = (p) => p.ops.filter((o) => o.t === "text");
const without = (p, name) => {
  p.regions = p.regions.filter((r) => !r.name.includes(name));
};
test("a good paper has no fault", () => assert.deepEqual([...codes()], []));
const detail = (pages) => texts(pages[0]).find((o) => o.s.startsWith("IS 269"));
const spoiled = {
  "a dropped line of a text": [
    "TEXT_CUT",
    (_, [p]) => p.ops.splice(p.ops.indexOf(detail([p])), 1),
  ],
  "dots in place of the end": [
    "TEXT_CUT",
    (_, pages) => {
      const o = detail(pages);
      o.s = o.s.slice(0, 12) + "…";
    },
  ],
  "a text that is lost": [
    "TEXT_LOST",
    (_, pages) => {
      for (const p of pages)
        p.ops = p.ops.filter((o) => !o.s?.startsWith("Cement OPC"));
    },
  ],
  "a text wider than its box": [
    "WIDER_THAN_BOX",
    (_, pages) => (detail(pages).w = 150),
  ],
  "a text taller than its box": [
    "TALLER_THAN_BOX",
    (_, pages) => (detail(pages).h = 60),
  ],
  "a text off the page": [
    "OUT_OF_MARGIN",
    (_, pages) => (detail(pages).x = 205),
  ],
  "smaller text": ["TOO_SMALL", (_, pages) => (detail(pages).pt = 5)],
  "two texts on each other": [
    "OVERLAP",
    (_, [p]) => p.ops.push({ ...detail([p]) }),
  ],
  "no table header": ["NO_TABLE_HEAD", (_, [p]) => (p.tables = [])],
  "no format box": ["NO_FORMAT_BOX", (_, [p]) => without(p, "format")],
  "no signatures": [
    "NO_SIGNATURES",
    (_, pages) => pages.forEach((p) => without(p, "signatures")),
  ],
  "signatures without the text above": [
    "SIGNATURE_ALONE",
    (_, pages) => {
      const p = pages.find((x) => x.regions.some((r) => r.name === "signrow")),
        row = p.regions.find((r) => r.name === "signrow");
      p.ops = p.ops.filter((o) => o.t !== "text" || o.top >= row.y);
    },
  ],
  "a signature row over the edge": [
    "SIGNATURE_CUT",
    (_, pages) => {
      for (const p of pages)
        for (const r of p.regions) if (r.name === "signrow") r.h += 300;
    },
  ],
  "totals without a line above": [
    "TOTALS_ALONE",
    (_, pages) =>
      pages
        .filter((p) => p.regions.some((r) => r.name === "totals"))
        .forEach((p) => without(p, "-rows")),
  ],
  "a heading at the foot": [
    "HEADING_ALONE",
    (_, [p]) => (detail([p]).kind = "heading") && (p.bottom = detail([p]).top),
  ],
  "an empty page": [
    "PAGE_NEARLY_EMPTY",
    (_, [p]) => Object.assign(p, { last: false, filled: 0.1 }),
  ],
};
for (const [name, [code, spoil]] of Object.entries(spoiled))
  test("the check finds " + name, () => assert.ok(codes(spoil).has(code)));
test("the check names a letter that no font holds", () => {
  assert.ok(codes(undefined, doc, new Set(["漢"])).has("NO_GLYPH"));
  faces.missing.clear();
  faces.shape("漢");
  assert.deepEqual([...faces.missing], ["漢"]);
});
test("a number that cannot stay on one line is a fault of its own", () => {
  const wide = paperDocument({
    format: { no: "CLS/PUR/F-05", rev: "R0", date: "23 Dec 2026" },
    layout: defaultLayout,
    data: {
      ...sampleData("CLS/PUR/F-05"),
      columns: Array.from({ length: 40 }, () => ({
        k: "amount",
        label: "Amount",
        type: "money",
      })),
    },
  });
  assert.ok(codes(undefined, wide).has("TOO_WIDE"));
});

test("landscape reconciliation keeps seven approval boxes with their context", () => {
  const no = "CLS/STR/F-07";
  const signer = (i) => ({
    name: ["Rajesh B", "Lakshmi V", "Venkata Subrahmanya Raghavendra K"][i % 3],
    designation: ["Procurement Manager", "Accounts Manager"][i % 2],
    forName: i === 1 ? "Mahesh R" : undefined,
    at: "24 Nov 2026, 10:30 am",
    image: "signature",
  });
  const signedBoxes = (count) =>
    Array.from({ length: count }, (_, i) => {
      const signers = i === 1 ? [signer(0), signer(1), signer(2)] : [signer(i)];
      return i === count - 1
        ? { role: "Authorised by", designation: "Director", state: "waiting" }
        : {
            role: i ? "Approved by" : "Generated by",
            name: signers.map((s) => s.name).join(" / "),
            state: "signed",
            signers,
          };
    });
  const people = signedBoxes(7);
  for (const style of ["boxes", "light"]) {
    const paper = paperDocument({
      format: { no, rev: "R0", date: "23 Dec 2026", orientation: "landscape" },
      layout: { ...defaultLayout, style },
      data: { ...sampleData(no, {}), people },
    });
    paper.check = "Scan to check this paper";
    const laid = layoutDocument(engine, paper);
    assert.equal(
      laid.pages
        .flatMap((p) => p.regions)
        .filter((r) => r.name === "signatures").length,
      7,
    );
    assert.deepEqual(checkLayout(laid, { doc: paper }), []);
  }
});
