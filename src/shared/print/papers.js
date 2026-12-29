// Papers that are a few boxes, one table and signatures. Each format names its parts here.
import { approvalLines, clauseParts } from "./documents.js";
import { drawingRefsBlocks } from "./drawingRefs.js";
import { amountInWords, inr, qty } from "./format.js";
const show = { money: inr, qty, num: (v) => (v == null ? "" : String(v)) };
const total = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
// d.boxes: rows of boxes. d.columns and d.lines: the table with raw numbers.
// d.sum: the money column that is added, written in words and carried over pages.
export function slip(d) {
  return {
    ...d,
    sections: (B) => {
      const cell = (row, c) =>
        c.type ? show[c.type](row[c.k]) : (row[c.k] ?? "");
      const make = (rows) =>
        rows.map((row) => ({
          ...Object.fromEntries(d.columns.map((c) => [c.k, cell(row, c)])),
          value: d.sum ? (row[d.sum] ?? 0) : 0,
        }));
      const amount = d.sum ? total(d.lines, d.sum) : 0,
        first = d.columns.find((c) => !c.type);
      const table = B.table({
        region: "items",
        carry: d.sum,
        keepWithNext: true,
        columns: d.columns,
        rows: make(d.lines),
        totals: (d.totals ?? []).map((row) => ({
          [first.k]: "Total",
          ...Object.fromEntries(
            d.columns
              .filter((c) => row.includes(c.k))
              .map((c) => [c.k, show[c.type](total(d.lines, c.k))]),
          ),
        })),
      });
      if (table.wide) return [{ blocks: table }];
      const blocks = [
        ...d.boxes.map((row, i) =>
          B.boxRow(row, {
            gap: B.st.grid && i < d.boxes.length - 1 ? 0 : undefined,
          }),
        ),
        ...(d.before ?? []).flatMap((p) => [
          B.heading(p.title, { region: "scope" }),
          ...B.para(p.text, B.BW, { after: B.st.gap, region: "scope" }),
        ]),
        ...table,
        ...(d.photos ?? []).flatMap((p,i)=> i%4 ? [] : B.table({region:"photos", columns:d.photos.slice(i,i+4).map(x=>({k:x.name,label:x.label,min:30})),rows:[Object.fromEntries(d.photos.slice(i,i+4).map(x=>[x.name,{image:x.name,h:32}]))]})),
        ...(d.sum && !d.noWords
          ? [
              B.totalsBlock({
                rows: [[d.sumLabel ?? "Total ₹", inr(amount), true]],
                words: amountInWords(amount),
                left: d.totalsNotes ?? [],
              }),
            ]
          : []),
        ...(d.after ?? []).flatMap((p) => [
          B.heading(p.title, { region: "narration" }),
          ...B.para(p.text, B.BW, { after: B.st.gap, region: "narration" }),
        ]),
        ...drawingRefsBlocks(B, d.drawings),
        ...approvalLines(B, d),
      ];
      const sign = B.signatures({
        people: d.people,
        perRow: d.signPerRow,
        note: d.signNote,
      });
      if (!d.terms?.length) return [{ blocks: [...blocks, sign] }];
      const clauses = (w) =>
        d.terms.flatMap((g, i) => [
          B.heading(i + 1 + ". " + g.title, { width: w, region: "terms" }),
          ...g.clauses.flatMap((c, j) =>
            B.para(clauseParts(c), w, {
              indent: 8.5,
              label: i + 1 + "." + (j + 1),
              region: "terms",
            }),
          ),
        ]);
      return [
        { blocks },
        {
          title: B.heading("Terms and conditions", { region: "terms" }),
          cols: d.termsColumns ?? 2,
          make: clauses,
        },
        { blocks: [B.space(2), sign] },
      ];
    },
  };
}
