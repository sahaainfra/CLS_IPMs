// The events of Machinery that enter the books.
import {
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import { partnerOf } from "../fin/posting/parts.js";
import { hireParts } from "./works.js";
const module = "plant",
  step = 7;
definePostingEvent("plant.hire.approved", {
  module,
  step,
  label: "Hire bill of a machine approved",
  read({ s, row }) {
    const bill = s.find("plant_actions", row.doc_id),
      agreement =
        bill?.agreement_id && s.find("plant_actions", bill.agreement_id);
    return {
      common: {
        machine: bill?.machine_id,
        partner: partnerOf(s, row.party ?? agreement?.note),
        reference: agreement?.number,
      },
      // By the works where it worked. Diesel of our store that the owner bears is
      // taken back from him.
      parts: hireParts(s, bill),
    };
  },
});
// The parts of the repair by machine, the tax, and who is owed: the firm of the
// bill, or the site cash that paid it.
definePostingEvent("plant.service_bill.approved", {
  module,
  step,
  label: "Repair or service bill of a machine approved",
  read({ s, row }) {
    const bill = s.find("plant_service_bills", row.doc_id),
      lines = s.all(
        "SELECT machine_id,labour_paise+parts_paise+travel_paise n FROM plant_service_bill_lines WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY position",
        s.c,
        row.doc_id,
      ),
      tax = bill.cgst_paise + bill.sgst_paise + bill.igst_paise,
      sum = lines.reduce((n, l) => n + l.n, 0),
      // What the bill rounded stays with its last line.
      rest = row.amount_paise - tax - sum;
    return {
      common: {
        partner: bill.kind === "CASH" ? null : partnerOf(s, bill.firm_name),
        reference: bill.invoice_no,
      },
      parts: [
        ...lines.map((l, i) => ({
          figure: "works",
          machine: l.machine_id,
          amountPaise: l.n + (i === lines.length - 1 ? rest : 0),
        })),
        { figure: "cgst", amountPaise: bill.cgst_paise },
        { figure: "sgst", amountPaise: bill.sgst_paise },
        { figure: "igst", amountPaise: bill.igst_paise },
        {
          figure: bill.kind === "CASH" ? "cash" : "credit",
          amountPaise: row.amount_paise,
        },
      ],
    };
  },
});
// The month of an own machine on a project: a cost of the works, and what the
// machine earned (ERP-163).
definePostingEvent("plant.internal_hire.month", {
  module,
  step,
  label: "Own machines charged to the works",
  read({ s, row }) {
    const charge = s.find("fin_machine_charges", row.doc_id);
    return {
      common: {
        machine: charge?.machine_id,
        reference: charge?.month,
      },
      // A charge of before ERP-177 has no works: the project alone.
      parts: (JSON.parse(charge?.works_json || "[]").length
        ? JSON.parse(charge.works_json)
        : [{ wbs: null, paise: row.amount_paise }]
      ).map((w) => ({
        figure: "works",
        amountPaise: w.paise,
        wbs: w.wbs,
        costCode: row.cost_code,
      })),
    };
  },
});
definePostingCheck({
  module,
  label: "Own machines charged to the works",
  sql: `SELECT id,number no,project_id project,amount_paise amount FROM fin_machine_charges WHERE company_id=?1 AND month||'-28' BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["plant.internal_hire.month"],
  figures: ["amount"],
  side: "CR",
});
definePostingCheck({
  module,
  label: "Hire bill of a machine approved",
  sql: `SELECT a.id,a.number no,a.project_id project,a.amount_paise+coalesce((SELECT json_extract(d.calculation,'$.dieselPaise') FROM plant_rent_drafts d WHERE d.id=a.id),0) amount FROM plant_actions a JOIN wf_instances w ON w.company_id=a.company_id AND w.doc_id=a.id AND w.status='APPROVED' AND w.deleted_at IS NULL
   WHERE a.company_id=?1 AND a.kind='hire-bill' AND a.through_on BETWEEN ?2 AND ?3 AND a.deleted_at IS NULL`,
  events: ["plant.hire.approved"],
  figures: ["value", "amount"],
  side: "CR",
});
definePostingCheck({
  module,
  label: "Repair or service bill of a machine approved",
  sql: `SELECT id,number no,project_id project,total_paise amount FROM plant_service_bills WHERE company_id=?1 AND approved_at IS NOT NULL
   AND invoice_date BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["plant.service_bill.approved"],
  figures: ["credit", "cash", "amount"],
  side: "CR",
});
