import { randomUUID } from "node:crypto";
import { toPdf } from "../../../client/platform/print/toPdf.js";
import { toXlsx } from "../../../client/platform/print/toXlsx.js";
import { reportFonts } from "../../platform/print/fonts.js";
import { fullDate } from "../../../shared/longDate.js";
import { dress } from "./documentFormats.js";
import { reports } from "./reports.js";
// A report as a file of the print kit: letterhead, totals, pages and sign-off.
// `data` is what the report's own module answers. With `view=pages` it is the
// preview, and the download log stays as it was.
export async function reportPaper(deps, actor, data, q, short = data.key) {
  // A report may set its own period, and narrow itself to one store.
  const { format, id, storeId } = q,
    { from = q.from, to = q.to } = data,
    preview = q.view === "pages";
  const project = data.projectId;
  const signed = reports(deps, actor).create(
    {
      reportKey: data.logKey,
      projectId: project,
      period:
        from || to
          ? [from, to].map((d) => (d ? fullDate(d) : "…")).join(" – ")
          : fullDate(data.asOf),
      filters: { digest: data.digest, from, to, id, storeId, ...data.filters },
      fileName: [data.logKey, data.asOf, project].join("-") + "." + format,
      rowCount: data.rows.length,
      ...data.single,
    },
    randomUUID(),
    undefined,
    !preview,
  );
  const money = data.columns.filter((c) => c.type === "money"),
    rupees = (row) => ({
      ...row,
      ...Object.fromEntries(
        money
          .filter((c) => row[c.key] != null)
          .map((c) => [c.key, row[c.key] / 100]),
      ),
    });
  const { images } = await dress(deps, actor),
    doc = {
      ...signed,
      title: data.title + (data.name ? " · " + data.name : ""),
      project: project === "all" ? "All" : project,
      generatedAt: new Date(signed.generatedAt).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
      }),
      filters: "",
      orientation: "landscape",
      paper: signed.printSettings.paper,
      paise: true,
      columns: data.columns,
      rows: data.rows.map(rupees),
      totals: rupees(data.totals),
      notes: data.notes,
      // What drawingRefsBlock of the Drawings module answers.
      drawings: data.drawings,
      qrs: data.qrs,
      // More tables after the first one, and the photos that they show by name.
      sections: data.sections,
      photos: data.photos,
      logoBytes: images.logo,
      reportKey: short,
    };
  const { fileName } = signed;
  if (format === "xlsx")
    return {
      fileName,
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      bytes: Buffer.from(await toXlsx(doc).arrayBuffer()),
    };
  const file = await toPdf(doc, await reportFonts());
  return preview
    ? {
        pages: file.pages.map(({ w, h, ops, marks }) => ({ w, h, ops, marks })),
        faults: file.faults.length,
        copyMarks: [],
        logo: images.logo ? Buffer.from(images.logo).toString("base64") : null,
        images: Object.fromEntries(
          Object.entries(data.photos ?? {}).map(([name, bytes]) => [name, Buffer.from(bytes).toString("base64")]),
        ),
      }
    : {
        fileName,
        bytes: Buffer.from(await file.arrayBuffer()),
        faults: file.faults,
      };
}
