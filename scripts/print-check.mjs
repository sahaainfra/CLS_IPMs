// npm run erp:print-check · makes every registered format with short, long and full data and
// fails when a text is cut, lost, too small or runs over another. `--out folder` keeps the PDFs.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as lib from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { printFonts } from "../src/server/platform/print/fonts.js";
import { createFaces } from "../src/shared/print/renderPdf.js";
import { choices, defaultLayout } from "../src/shared/print/formats.js";
import { builders, makePaper, marks } from "../src/shared/print/paper.js";
import { sampleData } from "../src/shared/print/samples.js";
import { printWords } from "../src/shared/i18n/print.js";
const at = process.argv.indexOf("--out"),
  out = at > 0 ? process.argv[at + 1] : null;
// The papers of the register: the first revision of the migration.
const register = [
  ...(
    await readFile(
      new URL(
        "../migrations/20261224400000_print_formats.up.sql",
        import.meta.url,
      ),
      "utf8",
    )
  ).matchAll(/'(CLS\/\w+\/F-\d+)','[^']+',0,'[^']+','(\w+)','(\[[^']*\])'/g),
].map(([, no, orientation, copies]) => ({
  no,
  orientation,
  copies: JSON.parse(copies),
}));
const cases = {
  "demo record": { data: {}, pdf: true },
  "1 line": { data: { lines: 1 } },
  "25 lines": { data: { lines: 25 } },
  "120 lines": { data: { lines: 120 }, pdf: true },
  "long names": { data: { lines: 6, long: true }, pdf: true },
  "large amounts": { data: { lines: 6, big: true } },
  "12 tax lines": { data: { lines: 24, rates: 12 } },
  "40 clauses": { data: { clauses: 40 } },
  Telugu: {
    data: { language: "te" },
    layout: { secondLanguage: "te" },
    pdf: true,
  },
  Hindi: { data: { language: "hi" }, layout: { secondLanguage: "hi" } },
};
const looks = Object.keys(choices.style).flatMap((style) => [
  { style },
  { style, termsPlace: "same-page", termsColumns: 1 },
  { style, signaturesAt: "end", signPerRow: 3 },
]);
const names = Object.keys(builders);
if (register.length !== names.length)
  throw Error("The register and the builders do not hold the same papers");
const fonts = await printFonts(),
  faces = createFaces(fontkit, fonts);
if (out) await mkdir(out, { recursive: true });
let made = 0;
const found = [];
for (const { no, orientation, copies } of register)
  for (const [name, { data, layout = {}, pdf = false }] of Object.entries(
    cases,
  ))
    for (const [i, look] of looks.entries()) {
      // Place of the terms and the signatures matter where there are terms.
      if (
        Object.keys(look).length > 1 &&
        !["demo record", "40 clauses"].includes(name)
      )
        continue;
      const chosen = { ...defaultLayout, ...look, ...layout };
      const { faults, bytes } = await makePaper(
        {
          format: { no, rev: "R0", date: "23 Dec 2026", orientation },
          layout: chosen,
          data: sampleData(no, data),
          words: printWords(chosen.secondLanguage),
          copies: copies.slice(0, 1),
          marks: [marks.sample],
        },
        // The PDF itself is made for the default look only; the layout is the same code.
        { lib, fontkit, fonts, faces, pdf: pdf && !i && !!out },
      );
      made++;
      if (bytes)
        await writeFile(
          join(out, [no.replaceAll("/", "-"), name].join(" ") + ".pdf"),
          bytes,
        );
      for (const f of faults.slice(0, 3))
        found.push(
          [
            no,
            name,
            Object.values(look).join(" "),
            f.code,
            f.page && "page " + f.page,
            f.text,
          ]
            .filter(Boolean)
            .join(" · "),
        );
    }
for (const line of found) console.error(line);
console.log(
  `${register.length} formats, ${made} layouts, ${found.length} faults`,
);
process.exitCode = found.length ? 1 : 0;
