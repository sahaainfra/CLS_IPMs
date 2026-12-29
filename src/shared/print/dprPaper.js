// @ts-nocheck
// The daily progress report on A4: a few boxes, one table for each section, the
// remarks of the site, the photos two in a row and the sign-off.
import { drawingRefsBlocks } from "./drawingRefs.js";
// d.parts: { title, columns, lines, text, remarks }. `text` stands where a
// section has no rows. d.photos: { name, caption, when }.
export function dailyReport(d) {
  return {
    title: "DAILY PROGRESS REPORT",
    ...d,
    sections: (B) => {
      const blocks = d.boxes.map((row, i) =>
        B.boxRow(row, {
          gap: B.st.grid && i < d.boxes.length - 1 ? 0 : undefined,
        }),
      );
      for (const p of d.parts) {
        blocks.push(B.heading(p.title, { region: "narration" }));
        if (p.lines?.length) {
          const table = B.table({
            region: "items",
            columns: p.columns,
            rows: p.lines,
          });
          if (table.wide) return [{ blocks: table }];
          blocks.push(...table);
        }
        for (const text of [p.text, ...(p.remarks ?? [])].filter(Boolean))
          blocks.push(...B.para(text, B.BW, { region: "narration" }));
        blocks.push(B.space(B.st.gap));
      }
      if (d.photos?.length) {
        blocks.push(B.heading("Photos", { region: "photos" }));
        for (let i = 0; i < d.photos.length; i += 2) {
          const two = d.photos.slice(i, i + 2);
          blocks.push(
            ...B.table({
              region: "photos",
              columns: [0, 1].map((n) => ({
                k: "p" + n,
                label: two[n]?.caption ?? "",
                min: 70,
              })),
              // The picture and its time and place stay in one row.
              rows: [
                Object.fromEntries(
                  two.map((x, n) => [
                    "p" + n,
                    [{ image: x.name, h: 56 }, { t: x.when }],
                  ]),
                ),
              ],
            }),
            B.space(1.5),
          );
        }
        blocks.push(B.space(B.st.gap));
      }
      return [
        {
          blocks: [
            ...blocks,
            ...drawingRefsBlocks(B, d.drawings),
            B.signatures({
              people: d.people,
              perRow: d.signPerRow,
              note: d.signNote,
            }),
          ],
        },
      ];
    },
  };
}
