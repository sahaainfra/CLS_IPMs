import { printPaper } from "../core/documentFormats.js";
import { files } from "../core/files/service.js";
import { longDay } from "../proc/print.js";
import { debitNoteType } from "../../../shared/subcontracts.js";
import { detail, noteScope } from "./debitNotes.js";
import { tax } from "./workTerms.js";
const dayOf = (at) => (at ? longDay(at.slice(0, 10)) : "");
export async function notePrint(d, r) {
  const g = noteScope(d, r.actor, r.params.id),
    n = detail(g),
    { s, firm } = g;
  const pictures = {},
    photos = [];
  for (const f of n.photos.filter((x) => x.photo).slice(0, 8)) {
    const name = "note" + photos.length,
      { bytes } = files(d).download(
        r.actor,
        f.id,
        Object.fromEntries(new URL(f.url, "http://erp").searchParams),
      );
    pictures[name] = new Uint8Array(bytes);
    photos.push({
      name,
      label:
        dayOf(f.takenAt) +
        (f.lat == null
          ? ""
          : " · " + f.lat.toFixed(5) + ", " + f.lng.toFixed(5)),
    });
  }
  const order = g.o,
    split = tax(g, firm, n.day).gstSplit,
    project = s.one(
      "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      n.projectId,
    ),
    // One rate for the whole note. The setting is off until the tax adviser
    // confirms it.
    gstBp = n.tax ? Math.round((n.tax * 10000) / n.amount) : 0;
  const reduced = n.asked - n.amount;
  const steps = n.protocol?.steps ?? [];
  return printPaper(d, r.actor, {
    formatNo: "CLS/SUB/F-05",
    docType: debitNoteType,
    docId: n.id,
    projectId: n.projectId,
    issued: n.state === "APPROVED",
    q: r.query,
    pictures,
    data: {
      number: n.reference,
      date: longDay(n.day),
      labels: {
        to: "SUBCONTRACTOR",
        details: "NOTE DETAILS",
        ship: "PROJECT",
        contract: "AGAINST",
        bank: "ANSWER OF THE SUBCONTRACTOR",
        terms: "REASON AND DECISION",
      },
      client: {
        name: n.firm,
        address: firm.city ?? "",
        gstin: firm.gstin ?? "",
        state: firm.gst_state ?? "",
        contact: n.sent?.to ?? "",
      },
      shipTo: {
        name: n.projectId + (project ? " · " + project.name : ""),
        address: "",
        gstin: "",
        state: "",
        contact: "",
      },
      details: [
        ["Date of the event", longDay(n.day)],
        ["Kind", n.kindLabel],
        ["State", n.status],
        ["Cost code", n.costCode ? n.costCode.code + " " + n.costCode.name : "—"],
      ],
      contract: [
        ["Work order", n.order + (order.paper_no ? " · " + order.paper_no : "")],
        ["Bill", n.bill?.reference ?? "The next bill"],
        ...(n.source ? [["Record", n.source.reference]] : []),
      ],
      interState: split === "IGST",
      lines: [
        ...n.lines.map((l) => ({
          name: l.name,
          detail: l.about ?? n.words,
          refs: l.people
            ? l.people + " people × " + l.daysMilli / 1000 + " days"
            : "",
          hsn: "",
          qty: l.quantityMilli,
          unit: l.unit,
          rate: l.ratePaise,
          gstBp,
          amount: l.amountPaise,
        })),
        ...(reduced > 0
          ? [
              {
                name: "Reduced by the decision",
                detail: n.decision?.words ?? "",
                hsn: "",
                qty: 1000,
                unit: "lump sum",
                rate: -reduced,
                gstBp,
                amount: -reduced,
              },
            ]
          : []),
      ],
      photos,
      bank: n.answer
        ? [
            ["Answer", n.answer.word],
            ["By", n.answer.by],
            ["Date", dayOf(n.answer.at)],
            ...(n.answer.words ? [["Remark", n.answer.words]] : []),
          ]
        : [["Answer", n.status]],
      declaration: [
        n.words,
        n.decision &&
          n.decision.word +
            " by " +
            n.decision.by +
            (n.decision.words ? ": " + n.decision.words : ""),
        "GST on a recovery: to be confirmed by the tax adviser.",
      ]
        .filter(Boolean)
        .join("\n"),
      people: [
        {
          role: "Prepared by",
          name: n.sent?.by || n.maker,
          designation: "",
          state: "signed",
          at: dayOf(n.sent?.at ?? n.madeAt),
        },
        {
          role: "Subcontractor",
          name: n.answer?.by ?? "",
          designation: n.firm,
          state: n.answer?.word === "Acknowledged" ? "signed" : "outside",
          at: dayOf(n.answer?.at),
        },
        ...steps
          .filter((x) => x.state !== "SKIPPED")
          .map((x) => ({
            role: x.label,
            name: x.by || "",
            designation: x.role,
            state: x.state === "APPROVED" ? "signed" : "outside",
            at: dayOf(x.at),
          })),
      ],
    },
  });
}
