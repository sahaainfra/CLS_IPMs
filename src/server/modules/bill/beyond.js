// The quantity past the deviation limit of the contract (ERP-137). Up to the limit an item
// is paid at its rate. What lies beyond waits for the statement: the client accepts a
// quantity and the rate that the clause gives for it, and only that much is billed.
import { shareOf } from "./calc.js";
import { contractOf } from "./service.js";
import { knownOf, ofItem, sameItemJson } from "./types/boq/identity.js";
// The most of an item that its own rate covers.
export const mostOf = (g, contractMilli) =>
  contractMilli + shareOf(contractMilli, contractOf(g).deviation_bp ?? 0);
// The contract quantity of an item and what was done of it before the ERP; null when nobody
// wrote the quantity of the contract down.
export function contractedOf(g, { boqLineId, code }) {
  const known = knownOf(g, { boqLineId, code }),
    line = boqLineId && g.s.find("proj_boq_lines", boqLineId),
    contractMilli = line ? line.quantity_milli : known?.contract_milli;
  return contractMilli ? { contractMilli, earlierMilli: known?.earlier_milli ?? 0, unit: line ? line.unit : known.unit } : null;
}
// The entries of an item in the order of the work. What was taken back never counts.
export function workOf(g, item) {
  const [where, value] = ofItem(g, item);
  return g.s.all(
    `SELECT id,quantity_milli FROM bill_mb_entries WHERE company_id=? AND project_id=? AND ${where} AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY measured_on,reference`,
    g.s.c,
    g.projectId,
    value,
  );
}
// How much of every entry of an item is within the limit: id -> thousandths.
export function withinLimit(g, item) {
  const of = contractedOf(g, item);
  let room = of ? Math.max(0, mostOf(g, of.contractMilli) - of.earlierMilli) : Infinity;
  return new Map(
    workOf(g, item).map((e) => {
      const within = Math.max(0, Math.min(room, e.quantity_milli));
      room -= within;
      return [e.id, within];
    }),
  );
}
// The newest statement of an item that the client has or has answered.
export const statementOf = (g, { boqLineId, code }) =>
  g.s.one(
    `SELECT * FROM bill_deviation_statements WHERE company_id=? AND contract_id=? AND state<>'WITHDRAWN' AND (boq_line_id IN (SELECT value FROM json_each(?)) OR boq_line_id IS NULL AND item_code=?) AND deleted_at IS NULL
     ORDER BY state='CLOSED' DESC,statement_on DESC,created_at DESC LIMIT 1`,
    g.s.c,
    contractOf(g).id,
    sameItemJson(g, boqLineId),
    code ?? null,
  );
const accepts = (d) => d?.state === "CLOSED" && ["ACCEPTED", "PART"].includes(d.answer);
export const beyondRate = (d, ratePaise) => (accepts(d) && d.beyond_rate_paise) || ratePaise;
// What the client accepted past the limit and no other bill has yet.
export function beyondLeft(g, d, item, exceptId = "") {
  if (!accepts(d)) return 0;
  const [where, value] = ofItem(g, item, "i."),
    { milli } = g.s.one(
      `SELECT coalesce(sum(coalesce(i.certified_milli,i.this_milli)),0) milli FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
       WHERE i.company_id=? AND i.project_id=? AND ${where} AND i.rate_rule='BEYOND' AND i.held=0 AND b.id<>? AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED') AND i.deleted_at IS NULL AND b.deleted_at IS NULL`,
      g.s.c,
      g.projectId,
      value,
      exceptId,
    );
  return Math.max(0, (d.accepted_milli ?? 0) - milli);
}
// The quantity past the limit that this bill would have when these entries are in it: what
// was measured before them comes first, so that no two of them use the same acceptance.
function beyondUpTo(g, item, entries, exceptId) {
  const within = withinLimit(g, item),
    wanted = new Set(entries.map((e) => e.id)),
    [where, value] = ofItem(g, item, "e."),
    free = g.s.all(
      `SELECT e.id,e.quantity_milli FROM bill_mb_entries e LEFT JOIN bill_client_bill_items i ON i.id=CASE WHEN e.beyond_milli IS NOT NULL THEN e.beyond_item_id ELSE e.item_id END
       WHERE e.company_id=? AND e.project_id=? AND ${where} AND e.state='APPROVED' AND (i.id IS NULL OR i.bill_id=?) AND e.deleted_at IS NULL ORDER BY e.measured_on,e.reference`,
      g.s.c,
      g.projectId,
      value,
      exceptId,
    );
  let sum = 0;
  for (const e of free) {
    sum += e.quantity_milli - (within.get(e.id) ?? 0);
    wanted.delete(e.id);
    if (!wanted.size) break;
  }
  return sum;
}
// The gate of a line past the limit.
export function beyondGate(g, line, words) {
  const boqLineId = line.boqLineId ?? null,
    item = { boqLineId, code: line.code },
    exceptId = line.billId ?? "",
    d = statementOf(g, item);
  if (accepts(d) && beyondUpTo(g, item, line.entries ?? [], exceptId) <= beyondLeft(g, d, item, exceptId))
    return { word: "ELIGIBLE", id: d.id, no: d.reference, reason: words };
  return {
    id: d?.id ?? boqLineId,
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
