import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { reports } from "../core/reports.js";
import { estimateReport } from "./reports.js";
import { check } from "../eng/validators.js";
import { toPdf } from "../../../client/platform/print/toPdf.js";
import { toXlsx } from "../../../client/platform/print/toXlsx.js";
export async function download(res, g, r, b, key) {
  const { format, withWbs = "true", from = r.basis_day, to = r.basis_day } = b;
  check(["pdf", "xlsx", "csv"].includes(format));
  const filters = { estimateId: r.id, withWbs, from, to };
  const project = r.project_id;
  const report = estimateReport(g.deps, g.actor, "priced-boq", {
    ...filters,
    projectId: project,
  });
  const { rows, columns, single } = report;
  check(rows.length, 422, "No BOQ items");
  if (b.digest)
    check(
      b.digest === report.digest,
      409,
      "Report changed, refresh before printing",
    );
  const fileName =
    ["priced-boq", to.slice(0, 7), project].join("-") + "." + format;
  res.attachment(fileName);
  if (format === "csv")
    return res.send(
      [columns.map((x) => x.label), ...rows.map((x) => Object.values(x))]
        .map((row) =>
          row
            .map(
              (x) =>
                '"' +
                String(x ?? "")
                  .replace(/^[=+@-]/, "'$&")
                  .replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n"),
    );
  const signed = reports(g.deps, g.actor).create(
    {
      reportKey: report.key,
      period: from + " – " + to,
      projectId: project,
      fileName,
      rowCount: rows.length,
      filters: { ...filters, digest: report.digest },
      docId: single?.docId,
      docType: single?.docType,
    },
    key || randomUUID(),
  );
  const doc = {
    ...report,
    ...signed,
    project,
    title: "Priced BOQ · " + r.source_code + " v" + r.revision,
    filters: r.title,
    notes: "Amounts in INR",
  };
  if (format === "xlsx")
    return res.send(Buffer.from(await toXlsx(doc).arrayBuffer()));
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
  return res.send(Buffer.from(await (await toPdf(doc, fonts)).arrayBuffer()));
}
