// The events of Safety that enter the books, and the ones that the books wait for. A
// recovery from a subcontractor posts once, with the bill that takes its debit note.
import {
  awaitPostingEvent,
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import { partnerOf } from "../fin/posting/parts.js";
const module = "hse",
  step = 21;
definePostingEvent("hse.post.penalty_recovery", {
  module,
  step,
  label: "Safety penalty recovered",
  memo: "The debit note posts it once, with the bill that recovers it",
});
definePostingEvent("hse.post.safety_arrangement_recovery", {
  module,
  step,
  label: "Safety arrangement recovered",
  memo: "The debit note posts it once, with the bill that recovers it",
});
// The client of the contract takes it from what the client owes.
definePostingEvent("hse.post.client_penalty", {
  module,
  step,
  label: "Safety penalty of the client",
  read: ({ s, row }) => ({
    common: {
      partner: partnerOf(
        s,
        s.one(
          "SELECT client_code c FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY rowid LIMIT 1",
          s.c,
          row.project_id,
        )?.c,
      ),
      reference: row.doc_no,
    },
    parts: [],
  }),
});
definePostingEvent("hse.post.ppe_recovery", {
  module,
  step,
  label: "Safety equipment recovered",
  memo: "The bill of the subcontractor posts it once, with its material recovery",
});
definePostingEvent("hse.post.incident_cost", {
  module,
  step,
  label: "Cost of an incident",
});
for (const [name, label, act] of [
  ["safety_bonus", "Safety bonus of a subcontractor", "Safety approves the bonus"],
])
  awaitPostingEvent("hse.post." + name, { module, step, label, act });
definePostingCheck({
  module,
  label: "Cost of an incident",
  sql: `SELECT id,reference no,project_id project,posted_cost_paise amount FROM hse_incidents WHERE company_id=?1 AND state='CLOSED' AND posted_cost_paise>0
   AND date(closed_at,'+330 minutes') BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["hse.post.incident_cost"],
  figures: ["amount"],
  side: "DR",
});
definePostingCheck({
  module,
  label: "Safety penalty of the client",
  sql: `SELECT p.id,p.reference no,p.project_id project,p.amount_paise amount FROM hse_client_penalties p
   JOIN core_posting_queue q ON q.event_name='hse.post.client_penalty' AND q.doc_id=p.id AND q.deleted_at IS NULL
   WHERE p.company_id=?1 AND p.state IN ('ACCEPTED','DEDUCTED') AND q.posting_date BETWEEN ?2 AND ?3 AND p.deleted_at IS NULL`,
  events: ["hse.post.client_penalty"],
  figures: ["amount"],
  side: "DR",
});
