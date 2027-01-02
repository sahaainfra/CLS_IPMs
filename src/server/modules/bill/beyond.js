// The quantity past the deviation limit of the contract (ERP-137). Up to the limit an item
// is paid at its rate. What lies beyond waits for the statement: the client accepts a
// quantity and the rate that the clause gives for it, and only that much is billed.
import { shareOf, sum } from "./calc.js";
import { contractOf } from "./service.js";
// The most of an item that its own rate covers.
export const mostOf = (g, contractMilli) =>
  contractMilli + shareOf(contractMilli, contractOf(g).deviation_bp ?? 0);
// The entries of an item in the order of the work. What was taken back never counts.
const workOf = (g, boqLineId) =>
  g.s.all(
    "SELECT id,quantity_milli FROM bill_mb_entries WHERE company_id=? AND boq_line_id=? AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY measured_on,reference",
    g.s.c,
    boqLineId,
  );
// How much of every entry of an item is within the limit: id -> thousandths.
export function withinLimit(g, boqLineId) {
  const boq = g.s.find("proj_boq_lines", boqLineId);
  let room = mostOf(g, boq.quantity_milli);
  return new Map(
    workOf(g, boqLineId).map((e) => {
      const within = Math.max(0, Math.min(room, e.quantity_milli));
      room -= within;
      return [e.id, within];
    }),
  );
}
// The newest statement of an item that the client has or has answered.
export const statementOf = (g, { boqLineId, code }) =>
  g.s.one(
    `SELECT * FROM bill_deviation_statements WHERE company_id=? AND contract_id=? AND state<>'WITHDRAWN' AND (boq_line_id=? OR boq_line_id IS NULL AND item_code=?) AND deleted_at IS NULL
     ORDER BY state='CLOSED' DESC,statement_on DESC,created_at DESC LIMIT 1`,
    g.s.c,
    contractOf(g).id,
    boqLineId ?? null,
    code ?? null,
  );
const accepts = (d) => d?.state === "CLOSED" && ["ACCEPTED", "PART"].includes(d.answer);
export const beyondRate = (d, ratePaise) => (accepts(d) && d.beyond_rate_paise) || ratePaise;
// What the client accepted past the limit and no bill has yet.
export function beyondLeft(g, d, boqLineId, exceptId = "") {
  if (!accepts(d)) return 0;
  const { milli } = g.s.one(
    `SELECT coalesce(sum(coalesce(i.certified_milli,i.this_milli)),0) milli FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
     WHERE i.company_id=? AND i.boq_line_id=? AND i.rate_rule='BEYOND' AND i.held=0 AND b.id<>? AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED') AND i.deleted_at IS NULL AND b.deleted_at IS NULL`,
    g.s.c,
    boqLineId,
    exceptId,
  );
  return Math.max(0, (d.accepted_milli ?? 0) - milli);
}
// The gate of a line past the limit.
export function beyondGate(g, line, words) {
  const d = statementOf(g, { boqLineId: line.entries?.[0]?.boq_line_id ?? line.boqLineId, code: line.code }),
    quantity = sum(line.entries ?? [], "quantity_milli");
  if (accepts(d) && quantity <= beyondLeft(g, d, line.entries?.[0]?.boq_line_id, line.billId))
    return { word: "ELIGIBLE", id: d.id, no: d.reference, reason: words };
  return {
    id: d?.id ?? line.boqLineId ?? null,
    no: d?.reference ?? null,
    reason:
      words +
      ". " +
      (!d || !["WITH_CLIENT", "CLOSED"].includes(d.state)
        ? "Send the deviation statement to the client"
        : d.state === "WITH_CLIENT"
          ? "The client has not answered the deviation statement"
          : "The client did not accept this quantity"),
  };
}
