import { drawingRefsBlock } from "../engg/drawingRefs.js";
import { printPaper } from "../core/documentFormats.js";
import { files } from "../core/files/service.js";
import { reviewedSheet } from "./jmsReview.js";
import { context } from "./measurements.js";
import { longDay } from "../proc/print.js";
import { signPeople } from "./protocolPrint.js";
export async function measurementSheet(d, r) {
  const m = reviewedSheet(d, r.actor, r.params.id);
  check(!m.blind, 403, "Complete the test-check");
  const pictures = {},
    photos = [];
  for (const f of m.files.filter((f) => f.photo)) {
    const name = "site" + photos.length;
    const { bytes } = files(d).download(
      r.actor,
      f.id,
      Object.fromEntries(new URL(f.previewUrl, "http://erp").searchParams),
    );
    pictures[name] = new Uint8Array(bytes);
    photos.push({
      name,
      label:
        longDay(f.taken_at.slice(0, 10)) +
        (f.away ? " · Taken away from site" : ""),
    });
  }
  const lines = m.lines.flatMap((l) => {
    const rows = l.working.rows || [];
    return [
      ...rows.map((x) => ({
        item: x.description || x.mark || x.marks?.join(", ") || l.description,
        place: l.location,
        n: x.bars ?? x.number ?? "",
        length: x.length ?? x.bored ?? "",
        breadth: x.breadth ?? x.diameter ?? "",
        depth: x.depth ?? x.rock ?? "",
        deduct: x.deduct ? "Yes" : "",
        qty: "",
      })),
      {
        item: l.correction_of
          ? l.description + " · " + l.working.reason
          : l.description,
        place: l.location,
        qty:
          (((l.correction_of ? -1 : 1) * l.quantity_milli) / 1000).toFixed(3) +
          " " +
          l.unit,
      },
    ];
  });
  return printPaper(d, r.actor, {
    formatNo: "CLS/SUB/F-02",
    docType: "CTR_JMS",
    docId: m.id,
    projectId: m.project_id,
    issued: ["APPROVED", "BILLED"].includes(m.state),
    q: r.query,
    pictures,
    data: {
      ...drawingRefsBlock({
        deps: d,
        actor: r.actor,
        projectId: m.project_id,
        refs: m.lines.flatMap((l) => l.drawingRefs),
      }),
      number: m.reference,
      date: longDay(m.measured_to),
      party: m.name,
      photos,
      boxes: [
        [
          {
            title: "SUBCONTRACTOR",
            name: m.name,
            rows: [
              ["Order", m.order_no],
              [
                "Period",
                longDay(m.measured_from) + " – " + longDay(m.measured_to),
              ],
            ],
          },
          {
            title: "DETAILS",
            region: "number",
            rows: [
              ["Book", m.book_no + " · " + m.book_page + "–" + m.page_end],
              ["Drawing", m.drawingText || "—"],
            ],
          },
        ],
      ],
      columns: [
        ["item", "Item", 45],
        ["place", "Location", 32],
        ["n", "No.", 12],
        ["length", "Length", 20],
        ["breadth", "Breadth / dia", 22],
        ["depth", "Depth / rock", 23],
        ["deduct", "Deduct", 19],
        ["qty", "Quantity", 29],
      ].map(([k, label, min]) => ({ k, label, min })),
      lines,
      people: signPeople(d, r.actor, "CTR_JMS", m.id, {
        name: m.signed_by || "",
        designation: m.name,
        state: m.signed_by ? "signed" : "outside",
        at: m.signed_at ? longDay(m.signed_at.slice(0, 10)) : "",
      }),
    },
  });
}

// Serve the validated schedule, without retaining macros or unmeasured workbook columns.
import { toWorkbook } from "../../../client/platform/print/toXlsx.js";
import { check } from "../eng/validators.js";
import { linesOf } from "./measurements.js";
export function barSchedule(d, r) {
  check(
    !reviewedSheet(d, r.actor, r.params.id).blind,
    403,
    "Complete the test-check",
  );
  const g = context(d, r.actor, r.params.id);
  const l = linesOf(g).find((l) => l.id === r.params.lineId);
  const working = JSON.parse(l?.working || "{}");
  check(
    working.kind === "steel" && working.rows?.length,
    404,
    "Measurement unavailable",
  );
  const parts = toWorkbook([
    {
      name: "BBS",
      columns: ["Bar mark", "Diameter", "Number of bars", "Cutting length"].map(
        (label) => ({ label, type: "" }),
      ),
      rows: working.rows.map((x) => [x.mark, x.diameter, x.bars, x.length]),
    },
  ]);
  return Buffer.concat(parts.map((x) => Buffer.from(x)));
}
