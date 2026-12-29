// @ts-nocheck
// The drawings behind a paper: a small table, and one code for each drawing that
// opens its file for a person who is signed in. The server makes `list` with
// drawingRefsBlock.
const SIZE = 20;
export function drawingRefsBlocks(B, list) {
  if (!list?.length) return [];
  const each = Math.max(1, Math.floor(B.BW / 44)),
    width = B.BW / each,
    out = [
      B.heading("Drawing references", { region: "drawings" }),
      ...B.table({
        region: "drawings",
        columns: [
          { k: "number", label: "Drawing number", nowrap: true },
          { k: "revision", label: "Revision", nowrap: true },
          { k: "title", label: "Title", min: 44, weight: 2 },
          { k: "status", label: "Status", min: 34 },
          { k: "issued", label: "Issued", nowrap: true },
        ],
        rows: list,
      }),
    ];
  for (let i = 0; i < list.length; i += each) {
    const row = list.slice(i, i + each).map((d) => ({
        code: d.code,
        words: B.lines(d.number + " · " + d.revision, { pt: 7 }, width - 3),
      })),
      h =
        SIZE +
        2.5 +
        Math.max(...row.map((d) => B.sumH(d.words)));
    out.push({
      h,
      draw(x, y) {
        row.forEach((d, n) => {
          B.P.qr(d.code, x + n * width + 1, y + 0.5, SIZE);
          B.P.text(d.words, x + n * width + 1, y + SIZE + 1.5, width - 3);
        });
        B.P.region("drawings", x, y, B.BW, h);
      },
    });
  }
  out.push(B.space(B.st.gap));
  return out;
}
