// The events of supplier bills: how the figures of a bill enter the books.
import { definePostingCheck, definePostingEvent } from "./posting/registry.js";
const module = "fin",
  step = 23,
  gst = ["cgst", "sgst", "igst"];
const partnerOfBill = (b) => ({ code: b.partner_code, name: b.partner_name });
// The account of the party: a supplier, a supplier that is an MSME, or the
// owner of a hired machine.
export const creditor = (s, b) => {
  const msme = s
    .all(
      "SELECT details FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=? AND state='APPROVED' AND deleted_at IS NULL",
      s.c,
      b.partner_code,
    )
    .some((r) => JSON.parse(r.details).statutory?.msme);
  return {
    accounts: {
      PARTY: b.kind === "HIRE" ? "230004" : msme ? "230002" : "230001",
    },
  };
};
const linesOf = (s, b) =>
  s.all(
    "SELECT * FROM fin_ap_bill_lines WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY position",
    s.c,
    b.id,
  );
const placeOf = (b, l) =>
  b.place === "HO"
    ? { project: null, department: b.department, costCode: l.cost_code }
    : {
        wbs: l.wbs_code,
        costCode: l.cost_code,
        budgetLine: l.budget_line_id,
        machine: l.machine_id,
      };
function read({ s, row }) {
  const b = s.find("fin_ap_bills", row.doc_id),
    lines = linesOf(s, b),
    parts = [];
  for (const [i, l] of lines.entries()) {
    const place = placeOf(b, l),
      add = (figure, amountPaise, more = place) =>
        parts.push({ ...more, figure, amountPaise }),
      // GST that is no credit is a cost. What was rounded stays with the last line.
      cost =
        l.taxable_paise -
        l.claim_paise +
        (l.itc_blocked
          ? l.cgst_paise + l.sgst_paise + l.igst_paise + l.reverse_paise
          : 0) +
        (i === lines.length - 1 ? b.rounding_paise : 0);
    if (b.kind === "GOODS") {
      add("invoiced", l.received_paise);
      add("price", cost - l.received_paise);
    } else add("works", cost);
    add("claim", l.claim_paise);
    if (!l.itc_blocked) for (const k of gst) add(k, l[k + "_paise"], {});
  }
  const net = b.total_paise - b.tds_paise,
    free = lines
      .filter((l) => !l.itc_blocked)
      .reduce((n, l) => n + l.reverse_paise, 0);
  return {
    common: { partner: partnerOfBill(b), reference: b.invoice_no },
    parts: [
      ...parts,
      { figure: "reverse", amountPaise: free },
      // The tax under reverse charge of a blocked line is owed and is a cost.
      { figure: "reverse_cost", amountPaise: b.reverse_paise - free },
      { figure: "payable", amountPaise: net, ...creditor(s, b) },
      { figure: "tds", amountPaise: b.tds_paise },
    ],
  };
}
definePostingEvent("ap.invoice.matched", {
  module,
  step,
  label: "Supplier bill matched",
  read,
});
definePostingEvent("ap.expense.approved", {
  module,
  step,
  label: "Bill without an order",
  read,
});
definePostingEvent("ap.debit_note.approved", {
  module,
  step,
  label: "Debit note to a supplier",
  read({ s, row }) {
    const n = s.find("fin_ap_debit_notes", row.doc_id),
      b = s.find("fin_ap_bills", n.bill_id),
      blocked = new Set(
        linesOf(s, b)
          .filter((l) => l.itc_blocked)
          .map((l) => l.id),
      );
    return {
      common: { partner: partnerOfBill(b), reference: b.invoice_no },
      parts: [
        { figure: "payable", amountPaise: n.total_paise, ...creditor(s, b) },
        ...JSON.parse(n.lines_json).flatMap((l) => {
          const tax = gst.map((k) => ({
            figure: k,
            amountPaise: l[k + "Paise"],
          }));
          return [
            { figure: "claim", amountPaise: l.taxablePaise },
            ...(blocked.has(l.lineId)
              ? tax.map((t) => ({ ...t, figure: "price" }))
              : tax),
          ];
        }),
      ],
    };
  },
});
const bills = (kinds) =>
  `SELECT id,number no,project_id project,total_paise amount FROM fin_ap_bills WHERE company_id=?1 AND state='APPROVED' AND kind ${kinds} AND approved_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`;
definePostingCheck({
  module,
  label: "Supplier bill matched",
  sql: bills("<>'DIRECT'"),
  events: ["ap.invoice.matched"],
  figures: ["payable", "tds"],
  side: "CR",
});
definePostingCheck({
  module,
  label: "Bill without an order",
  sql: bills("='DIRECT'"),
  events: ["ap.expense.approved"],
  figures: ["payable", "tds"],
  side: "CR",
});
definePostingCheck({
  module,
  label: "Debit note to a supplier",
  sql: `SELECT id,number no,project_id project,total_paise amount FROM fin_ap_debit_notes WHERE company_id=?1 AND state='APPROVED' AND approved_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["ap.debit_note.approved"],
  figures: ["payable"],
  side: "DR",
});
