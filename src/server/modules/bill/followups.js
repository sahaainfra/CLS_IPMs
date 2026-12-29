// The steps of the client on a bill: when each is expected and when it came.
// ERP-138 builds the tracker on these rows.
import { offset } from "../updates/store.js";
export function openStep(g, bill, step, { expectedOn, doneOn, withWhom } = {}) {
  const old = g.s.one(
    "SELECT * FROM bill_followups WHERE company_id=? AND bill_id=? AND step=? AND deleted_at IS NULL",
    g.s.c,
    bill.id,
    step,
  );
  return g.s.save(
    "bill_followups",
    {
      ...(!old && { project_id: g.projectId, bill_id: bill.id, step }),
      ...(expectedOn !== undefined && { expected_on: expectedOn }),
      ...(doneOn !== undefined && { done_on: doneOn }),
      ...(withWhom !== undefined && { with_whom: withWhom }),
    },
    old,
  );
}
export const daysAfter = (day, due) =>
  Math.round((Date.parse(day) - Date.parse(due)) / 86400000);
// What is due with the client up to a day, the oldest first.
export const dueSteps = (g, until = offset(g.day, 7)) =>
  g.s.all(
    `SELECT f.step,f.expected_on AS dueOn,b.id AS billId,b.reference,b.gross_paise AS grossPaise,b.submitted_on AS submittedOn,b.certified_on AS certifiedOn
     FROM bill_followups f JOIN bill_bills b ON b.id=f.bill_id
     WHERE f.company_id=? AND f.project_id=? AND f.done_on IS NULL AND f.expected_on<=? AND f.deleted_at IS NULL AND b.deleted_at IS NULL
      AND b.state IN ('SUBMITTED','CERTIFIED') ORDER BY f.expected_on,b.reference LIMIT 200`,
    g.s.c,
    g.projectId,
    until,
  );
