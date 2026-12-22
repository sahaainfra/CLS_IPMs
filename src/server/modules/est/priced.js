import { readFile } from "node:fs/promises";
import { letterhead } from "../core/reports.js";
import { grid } from "./boq.js";
import { check } from "../eng/validators.js";
import { instant } from "../updates/store.js";
import { toPdf } from "../../../client/platform/print/toPdf.js";
import { toXlsx } from "../../../client/platform/print/toXlsx.js";
import { reportEntries } from "../../../shared/reportSignOff.js";
export async function download(res, g, r, format) {
  check(["pdf", "xlsx", "csv"].includes(format));
  const rows = grid(g, r, false)
    .sections.flatMap((x) => x.items)
    .sort((a, b) => a.position - b.position)
    .map((x) => ({
      code: x.code,
      wbs: x.wbs,
      title: x.title,
      unit: x.unit,
      quantity: x.quantity / 1000,
      rate: x.rate == null ? null : x.rate / 100,
      amount: x.rate == null ? null : x.amount / 100,
    }));
  const columns = Object.keys(rows[0] || {}).map((key) => ({
    key,
    label: key === "wbs" ? "WBS" : key,
    type: ["amount", "rate"].includes(key) ? "money" : "text",
    width: key === "title" ? 33 : key === "wbs" ? 21 : 14,
  }));
  check(rows.length, 422, "No BOQ items");
  const { s } = g;
  const approvals = s.all(
    "SELECT h.actor_name name,h.created_at at,h.role designation FROM wf_history h JOIN wf_instances w ON w.id=h.instance_id AND w.cycle=h.cycle WHERE w.company_id=? AND w.doc_id=? AND h.action='approve' ORDER BY h.seq",
    s.c,
    r.id,
  );
  const at = instant(g.deps),
    approved = r.state === "RELEASED";
  const doc = {
    company: letterhead(g.deps.db, s.c),
    key: "priced-boq",
    project: r.project_id,
    title: "Priced BOQ · " + r.source_code,
    period: "v" + r.revision,
    filters: r.title,
    approved,
    generatedAt: at,
    notes: "Amounts in INR",
    signOff: reportEntries(
      { ...g.actor, at },
      {
        status: approved ? "APPROVED" : r.state,
        approvedBy: approvals.slice(0, -1),
        authorisedBy: approvals.at(-1),
      },
      ["Estimation Engineer", "Commercial Manager", "Director"],
    ),
    columns,
    rows,
    totals: {
      title: "Total",
      amount: rows.reduce((n, x) => n + (x.amount || 0), 0),
    },
  };
  res.attachment(
    "priced-boq-" + r.project_id + "-v" + r.revision + "." + format,
  );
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
