// A cost that moves from one project to another: a machine that was moved, or
// people who worked for the other one. Both sides are one journal, so the
// clearing account between the projects comes to zero.
import { transferEvent } from "../../../../shared/finCentres.js";
import { definePostingEvent } from "../posting/registry.js";
definePostingEvent(transferEvent, {
  module: "fin",
  step: 23,
  label: "Cost moved from one project to another",
  read({ s, row }) {
    const t = s.find("fin_centre_transfers", row.doc_id),
      amountPaise = t.amount_paise,
      from = {
        amountPaise,
        project: t.project_id,
        wbs: t.wbs_code,
        costCode: t.cost_code,
      },
      to = {
        amountPaise,
        project: t.to_project_id,
        wbs: t.to_wbs_code,
        costCode: t.cost_code,
      };
    return {
      common: { machine: t.machine_id, reference: t.month },
      parts: [
        { figure: "sent", ...from },
        { figure: "given", ...from },
        { figure: "taken", ...to },
        { figure: "received", ...to },
      ],
    };
  },
});
