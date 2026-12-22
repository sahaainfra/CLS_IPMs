import { registerCloseItem } from "../updates/close.js";
import { isEnabled } from "../core/flags.js";
import { flag } from "./service.js";
registerCloseItem({
  code: "bud.review",
  module: "bud",
  department: "Project controls",
  title: "Budget, variance and change review",
  ownerDesignation: "PCMGR",
  perProject: true,
  requiresComplete: true,
  enabled: ({ db, config }, c) => isEnabled(db, flag, config.mode, c),
  check(period, project, { db, c }) {
    const docs = db
      .prepare(
        "SELECT kind,state,due_on,amount_paise,revision FROM bud_documents WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND substr(created_at,1,7)<=? ORDER BY revision DESC",
      )
      .all(c, project, period);
    const budget = docs.find(
      (d) => d.kind === "BUDGET" && d.state === "APPROVED",
    );
    const lines = [];
    if (!budget) lines.push("Approved budget missing");
    if (
      docs.some(
        (d) =>
          ["DRAFT", "RETURNED", "SUBMITTED"].includes(d.state) &&
          (!d.due_on || d.due_on.slice(0, 7) <= period),
      )
    )
      lines.push("Budget or change awaiting review");
    const entries = db
      .prepare(
        "SELECT kind,sum(amount_paise) amount FROM bud_cost_entries WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND substr(created_at,1,7)<=? GROUP BY kind",
      )
      .all(c, project, period);
    if (!entries.length) lines.push("Committed and actual cost review missing");
    return {
      lines,
      approvedPaise: budget?.amount_paise,
      revision: budget?.revision,
      entries,
    };
  },
});
