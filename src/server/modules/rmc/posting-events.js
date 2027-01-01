// The events of the concrete plant that enter the books.
import {
  awaitPostingEvent,
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
const module = "rmc",
  step = 8;
definePostingEvent("rmc.batch.approved", {
  module,
  step,
  label: "Batch of concrete approved",
  memo: "Its materials are in the cost of the plant since their issue, and the concrete is charged at its delivery",
});
// A load that the site received, at the cost of 1 m³ of the last closed month of
// the plant, by the works of its pour (ERP-177).
definePostingEvent("rmc.delivery.accepted", {
  module,
  step,
  label: "Concrete delivered to the works",
  read({ s, row }) {
    const c = s.find("fin_concrete_charges", row.doc_id),
      works = c
        ? JSON.parse(c.works_json)
        : [{ wbs: row.wbs_code, paise: row.amount_paise }];
    return {
      common: { reference: row.doc_no },
      parts: works.map((w) => ({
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
  label: "Concrete delivered to the works",
  sql: `SELECT id,number no,project_id project,amount_paise amount FROM fin_concrete_charges WHERE company_id=?1 AND day BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["rmc.delivery.accepted"],
  figures: ["amount"],
  side: "CR",
});
awaitPostingEvent("rmc.month.closed", {
  module,
  step,
  label: "Month of the concrete plant closed",
  act: "Accounts names the accounts that the power, the staff and the machines of the plant are taken from",
});
