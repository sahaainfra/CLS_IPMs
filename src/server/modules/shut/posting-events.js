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
definePostingCheck({
  module,
  label: "Shuttering sent to another project",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM shut_moves WHERE company_id=?1 AND kind='TRANSFER' AND amount_paise>0
   AND dispatched_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["shut.transfer.dispatched"],
  figures: ["sent"],
  side: "CR",
});
