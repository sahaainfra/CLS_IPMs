import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { toPdf } from "../../../client/platform/print/toPdf.js";
import { reports } from "../core/reports.js";
import { today } from "../updates/store.js";
// One procurement paper from the report kit, with its sign-off block. A paper
// with an approval of its own names it with `docType` and `docId`.
export async function paper(
  g,
  { reportKey, period, filters, text, docType, docId, ...doc },
) {
  const signed = reports(g.deps, g.actor).create(
    {
      reportKey,
      period,
      projectId: g.projectId,
      fileName:
        [reportKey, today(g.deps).slice(0, 7), g.projectId].join("-") + ".pdf",
      rowCount: doc.rows.length,
      filters,
      docType,
      docId,
    },
    randomUUID(),
  );
  const fonts = await Promise.all(
    [
      import.meta
        .resolve("@fontsource/noto-sans-telugu/files/noto-sans-telugu-latin-400-normal.woff"),
      ...["telugu", "devanagari"].map(
        (x) =>
          new URL(
            "../../../client/platform/print/fonts/" + x + ".ttf",
            import.meta.url,
          ),
      ),
    ].map((path) => readFile(new URL(path))),
  );
  const file = await toPdf(
    { ...signed, project: g.projectId, filters: text, paper: "A4", ...doc },
    fonts,
  );
  return Buffer.from(await file.arrayBuffer());
}
