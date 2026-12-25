import { randomUUID } from "node:crypto";
import { toPdf } from "../../../client/platform/print/toPdf.js";
import { toXlsx } from "../../../client/platform/print/toXlsx.js";
import { reportFonts } from "../../platform/print/fonts.js";
import { fullDate } from "../../../shared/longDate.js";
import { dress } from "../core/documentFormats.js";
import { reports } from "../core/reports.js";
import { comparisonPdf } from "./comparisons.js";
import { orderPdf } from "./orders.js";
import { procReport } from "./reports.js";
const papers = {
  "order-print": orderPdf,
  "comparative-statement": comparisonPdf,
};
// The box at the top of a paper is narrow. A long key is shorter there.
const boxed = {
  "budget-vs-committed": "budget-committed",
  "material-budget-vs-ordered": "material-ordered",
  "savings-vs-budget-rate": "savings",
};
// A report as a file of the print kit: letterhead, totals, pages and sign-off.
// With `view=pages` it is the preview, and the download log stays as it was.
export async function reportFile(deps, actor, key, q) {
  const data = procReport(deps, actor, key, q),
    { format, from, to, id } = q,
    preview = q.view === "pages";
  // An order and a statement have a paper of their own.
  if (format === "pdf" && Object.hasOwn(papers, key))
    return papers[key](deps, actor, id, q);
  const project = data.projectId;
  const signed = reports(deps, actor).create(
    {
      reportKey: data.logKey,
      projectId: project,
      period:
        from || to
          ? [from, to].map((d) => (d ? fullDate(d) : "…")).join(" – ")
          : fullDate(data.asOf),
      filters: { digest: data.digest, from, to, id },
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
      logoBytes: images.logo,
      reportKey: boxed[key] ?? key,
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
        images: {},
      }
    : {
        fileName,
        bytes: Buffer.from(await file.arrayBuffer()),
        faults: file.faults,
      };
}
