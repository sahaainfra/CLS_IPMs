// The share of the head office cost in a project: a cost of the project, taken
// from the cost of the head office. One entry for each project of a run.
import { definePostingEvent } from "../fin/posting/registry.js";
definePostingEvent("bud.overhead.allocated", {
  module: "bud",
  step: 12,
  label: "Head office cost shared with the projects",
  read({ s, row }) {
    const run = s.find("bud_documents", row.doc_id),
      common = {
        costCode: row.cost_code,
        reference: (run && JSON.parse(run.payload).month) || null,
      };
    return {
      common,
      parts: [
        { figure: "share", amountPaise: row.amount_paise },
        { figure: "shared", amountPaise: row.amount_paise, project: null },
      ],
    };
  },
});
