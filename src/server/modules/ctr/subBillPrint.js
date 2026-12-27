import { printPaper } from "../core/documentFormats.js";
import { longDay } from "../proc/print.js";
import { scope, detail } from "./subBills.js";
import { type } from "./billFigures.js";
const money = (n) =>
  (n / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export function billPrint(d, r) {
  const g = scope(d, r.actor, r.params.id),
    b = detail(g),
    f = b.figures;
  const lines = f.items.map((l, i) => ({
    part: b.order,
    no: String(i + 1),
    name: l.description,
    refs:
      l.wbs +
      " · " +
      l.code +
      " · " +
      f.chosen
        .filter((x) => x.itemId === l.id)
        .map((x) => x.reference + (x.reason ? " " + x.reason : ""))
        .join(", "),
    unit: l.unit,
    contract: l.contract,
    rate: l.rate,
    prev: l.previous,
    now: l.quantity,
    previousValue: l.previousAmount,
    billValue: l.amount,
  }));
  if (f.variation)
    lines.push({
      part: b.order,
      no: "PV",
      name: "Price variation",
      unit: "lot",
      contract: 1000,
      rate: f.variation.amountPaise,
      prev: 0,
      now: 1000,
    });
  const totals = (kind) =>
    f.rows
      .filter((x) => x.kind === kind)
      .map((x) => ({
        name:
          x.name + " · " + x.source + " · cumulative " + money(x.cumulative),
        amount: x.amount,
      }));
  const adds = totals("ADD");
  if (f.carry)
    adds.push({ name: "Brought forward to next bill", amount: f.carry });
  const people = [
    {
      role: "Prepared by",
      name: b.protocol?.generatedBy.name || g.s.person(g.bill.created_by).name,
      designation: "Quantity Surveyor",
      state: "signed",
      at: longDay(b.day),
    },
    ...(b.protocol?.steps || [])
      .filter((x) => x.state !== "SKIPPED")
      .map((x) => ({
        role: x.label,
        name: x.by || "",
        designation: x.role,
        state: x.state === "APPROVED" ? "signed" : "outside",
        at: x.at ? longDay(x.at.slice(0, 10)) : "",
      })),
  ];
  return printPaper(d, r.actor, {
    formatNo: "CLS/SUB/F-03",
    docType: type,
    docId: b.id,
    projectId: g.projectId,
    issued: b.state === "APPROVED",
    q: r.query,
    data: {
      number: b.reference,
      date: longDay(b.day),
      client: {
        name: b.party,
        state: g.firm.state_name,
        address: g.firm.city,
        gstin: g.firm.gstin || "",
        contact: "",
      },
      clientLabel: "SUBCONTRACTOR",
      details: [
        ["Date", longDay(b.day)],
        ["Invoice", g.bill.invoice_no || "—"],
        ["Due", b.due ? longDay(b.due) : "—"],
      ],
      contract: [
        ["Work order", b.order],
        ["Bill", "RA " + b.running],
      ],
      lines,
      adds,
      cuts: totals("DEDUCT"),
      people,
      totalsNotes: [
        "Tax settings: to be confirmed by the tax adviser",
        f.gstNote,
        b.hold ? "Payment on hold: " + b.hold : "",
      ].filter(Boolean),
    },
  });
}
