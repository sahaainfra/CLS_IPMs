// The loads of a pour. They are the delivery tickets of the batching plant: the receipt at
// the site writes the slump, the temperature, the times and the photos once, and the pour
// card reads them here.
import { pourGate } from "../core/pourGate.js";
const stateOf = (t) =>
  t.state === "REJECTED"
    ? "Sent back"
    : t.state === "RECEIVED"
      ? "Received"
      : t.state === "ARRIVED"
        ? "At site"
        : t.departed_at
          ? "On the way"
          : "At the plant";
export function loadsOf(g, card) {
  if (!card.rmc_requisition_id) return null;
  const rows = g.s.all(
      `SELECT t.*,(SELECT count(*) FROM qa_cube_samples c WHERE c.company_id=t.company_id AND c.ticket_id=t.id AND c.deleted_at IS NULL) cube_sets FROM rmc_tickets t
       WHERE t.company_id=? AND t.pour_id=? AND coalesce(t.state,'')<>'CANCELLED' AND t.deleted_at IS NULL ORDER BY coalesce(t.departed_at,t.created_at),t.source_code`,
      g.s.c,
      card.rmc_requisition_id,
    ),
    received = rows.filter((t) => t.state === "RECEIVED"),
    slumps = received.map((t) => t.slump_milli).filter((x) => x !== null);
  return {
    rows,
    received: received.length,
    rejected: rows.filter((t) => t.state === "REJECTED").length,
    open: rows.filter((t) => ["DISPATCHED", "ARRIVED"].includes(t.state)).length,
    acceptedMilli: received.reduce((n, t) => n + (t.accepted_milli ?? 0), 0),
    slumpLeast: slumps.length ? Math.min(...slumps) : null,
    slumpMost: slumps.length ? Math.max(...slumps) : null,
  };
}
// A card waits for a request: it has none, or the one that it had was refused, taken back
// or closed before the pour began.
export function waitsForRequest(g, card) {
  if (["POURING", "POURED"].includes(card.state)) return !card.rmc_requisition_id && card.state === "POURING";
  if (!card.rmc_requisition_id) return true;
  const r = g.s.one(
    `SELECT r.production_state state,(SELECT w.status FROM wf_instances w WHERE w.company_id=r.company_id AND w.doc_id=r.id AND w.doc_type IN ('RMC_REQUISITION','RMC_POUR') AND w.deleted_at IS NULL LIMIT 1) status
     FROM rmc_pours r WHERE r.company_id=? AND r.id=? AND r.deleted_at IS NULL`,
    g.s.c,
    card.rmc_requisition_id,
  );
  return !r || r.state === "CLOSED" || ["REJECTED", "WITHDRAWN"].includes(r.status);
}
const plantStates = {
  PENDING: "Not released to batching",
  SCHEDULED: "Released to batching",
  IN_PROGRESS: "Being batched",
  FULFILLED: "All concrete delivered",
  CLOSED: "Closed",
};
// The concrete request of a card: where it stands at the plant, or what locks it there.
export function requestOf(g, card) {
  const r = card.rmc_requisition_id && g.s.find("rmc_pours", card.rmc_requisition_id);
  if (!r) return null;
  const waits = ["PENDING", "SCHEDULED", "IN_PROGRESS"].includes(r.production_state),
    { stop } = waits ? pourGate.gate(g, r) : { stop: null };
  return {
    id: r.id,
    reference: r.source_code ?? r.number,
    title: r.title,
    day: r.day,
    time: r.slot || r.pour_time,
    quantityMilli: r.quantity_milli,
    loadsPlanned: r.trucks,
    productionState: r.production_state,
    word: stop ? "Locked at the plant" : (plantStates[r.production_state] ?? "Not released to batching"),
    stop,
    slump: pourGate.limits(g, r),
  };
}
export const loadRow = (t, limits) => ({
  id: t.id,
  number: t.source_code ?? t.number,
  truck: t.truck_no ?? t.mixer,
  state: t.state,
  word: stateOf(t),
  quantityMilli: t.quantity_milli,
  acceptedMilli: t.accepted_milli,
  slumpMilli: t.slump_milli,
  slumpOut:
    t.slump_milli !== null &&
    limits.least !== null &&
    (t.slump_milli < limits.least || t.slump_milli > limits.most),
  temperatureMilli: t.temperature_milli,
  arrivedAt: t.arrived_at,
  doneAt: t.received_at ?? t.rejected_at,
  reason: t.reason,
  cubeSets: t.cube_sets,
});
