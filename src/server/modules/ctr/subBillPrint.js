import { drawingRefsBlock } from "../engg/drawingRefs.js";
import { printPaper } from "../core/documentFormats.js";
import { refsOf } from "./jmsDrawings.js";
import { longDay } from "../proc/print.js";
import { scope, detail } from "./subBills.js";
import { type } from "./billFigures.js";
import { signPeople } from "./protocolPrint.js";
const money = (n) =>
  (n / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
// The drawings of the measured lines that this bill takes.
const measuredFrom = (g, chosen) =>
  refsOf(
    g.s.all(
      "SELECT drawing_refs_json FROM ctr_measurement_lines WHERE company_id=? AND project_id=? AND id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      JSON.stringify(chosen.map((x) => x.id)),
    ),
  );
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
  return printPaper(d, r.actor, {
    formatNo: "CLS/SUB/F-03",
    docType: type,
    docId: b.id,
    projectId: g.projectId,
    issued: b.state === "APPROVED",
    q: r.query,
    data: {
      ...drawingRefsBlock({
        deps: d,
        actor: r.actor,
        projectId: g.projectId,
        refs: measuredFrom(g, f.chosen),
      }),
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
      people: signPeople(d, r.actor, type, b.id),
      totalsNotes: [
        ["Tax settings", "To be confirmed by the tax adviser"],
        ["GST", f.gstNote],
        ["Payment on hold", b.hold],
      ].filter(([, words]) => words),
    },
  });
}
