// The events of Projects that enter the books: what a project brought with it,
// its advances, and the milestone money that a client holds.
import {
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import { partnerOf } from "../fin/posting/parts.js";
const module = "proj",
  step = 11,
  read = ({ s, row }) => ({
    common: { partner: partnerOf(s, row.party) },
    parts: [{ figure: "value", amountPaise: row.amount_paise }],
  });
for (const [name, label] of [
  ["proj.advance.received", "Mobilisation advance received"],
  ["proj.advance.recovered", "Mobilisation advance recovered"],
  ["proj.milestone.withheld", "Milestone money withheld by the client"],
  ["proj.milestone.released", "Milestone money released by the client"],
  ["bill.client.certified", "Certified bill of the project"],
])
  definePostingEvent(name, { module, step, label, read });
for (const [name, label] of [
  ["fin.receipt.posted", "Receipt from a client"],
  ["fin.payment.posted", "Payment to a supplier"],
])
  definePostingEvent(name, { module: "fin", step: 23, label, read });
definePostingCheck({
  module,
  label: "Mobilisation advance received",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM bill_advances WHERE company_id=?1 AND direction='received' AND activation_id IS NOT NULL
   AND received_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM bill_advance_receipts r WHERE r.advance_id=bill_advances.id)`,
  events: ["proj.advance.received"],
  figures: ["value", "amount"],
  side: "DR",
});
