// The events of Shuttering that enter the books.
import {
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import { partnerOf } from "../fin/posting/parts.js";
const module = "shut",
  step = 9;
definePostingEvent("shut.pieces.taken", {
  module,
  step,
  label: "Stock taken as shuttering",
  read: ({ row }) => ({
    parts: [{ figure: "value", amountPaise: row.amount_paise }],
  }),
});
definePostingEvent("shut.transfer.dispatched", {
  module,
  step,
  label: "Shuttering sent to another project",
  read: ({ row, payload }) => ({
    parts: [
      {
        figure: "sent",
        project: row.project_id,
        amountPaise: row.amount_paise,
      },
      {
        figure: "received",
        project: payload.toProjectId,
        amountPaise: row.amount_paise,
      },
    ],
  }),
});
definePostingEvent("shut.loss.valued", {
  module,
  step,
  label: "Loss of own shuttering",
  read: ({ s, row }) => ({
    common: { partner: partnerOf(s, row.party) },
    parts: [{ figure: "value", amountPaise: row.amount_paise }],
  }),
});
// The bill of a hirer: rent, or damage and loss, with the tax of what is passed.
definePostingEvent("shut.hire_bill.passed", {
  module,
  step,
  label: "Hire bill of shuttering approved",
  read({ s, row }) {
    const bill = s.find("shut_hire_bills", row.doc_id);
    return {
      common: {
        wbs: row.wbs_code,
        costCode: row.cost_code,
        partner: partnerOf(s, row.party),
        reference: bill?.bill_no,
      },
      parts: [
        {
          figure: bill?.kind === "CLAIM" ? "damage" : "rent",
          amountPaise: bill?.passed_paise ?? row.amount_paise,
        },
        { figure: "cgst", amountPaise: bill?.passed_cgst_paise ?? 0 },
        { figure: "sgst", amountPaise: bill?.passed_sgst_paise ?? 0 },
        { figure: "igst", amountPaise: bill?.passed_igst_paise ?? 0 },
        { figure: "credit", amountPaise: row.amount_paise - (bill?.tds_paise ?? 0) },
        { figure: "tds", amountPaise: bill?.tds_paise ?? 0 },
      ],
    };
  },
});
definePostingCheck({
  module,
  label: "Hire bill of shuttering approved",
  sql: `SELECT id,reference no,project_id project,total_paise-tds_paise amount FROM shut_hire_bills WHERE company_id=?1 AND state='APPROVED' AND total_paise>0
   AND approved_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["shut.hire_bill.passed"],
  figures: ["credit"],
  side: "CR",
});
definePostingCheck({
  module,
  label: "Shuttering sent to another project",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM shut_moves WHERE company_id=?1 AND kind='TRANSFER' AND amount_paise>0
   AND dispatched_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["shut.transfer.dispatched"],
  figures: ["sent"],
  side: "CR",
});
