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
        // What a later document took is not counted twice.
        `SELECT e.kind,sum(e.amount_paise-coalesce((SELECT sum(x.amount_paise) FROM bud_cost_entries x WHERE x.company_id=e.company_id AND x.consumes=e.event_id AND x.deleted_at IS NULL AND substr(x.created_at,1,7)<=?),0)) amount
         FROM bud_cost_entries e WHERE e.company_id=? AND e.project_id=? AND e.kind NOT IN ('RELEASED','REPLACED') AND e.deleted_at IS NULL AND substr(e.created_at,1,7)<=? GROUP BY e.kind`,
      )
      .all(period, c, project, period);
    if (!entries.length) lines.push("Committed and actual cost review missing");
    return {
      lines,
      approvedPaise: budget?.amount_paise,
      revision: budget?.revision,
      entries,
    };
  },
});
