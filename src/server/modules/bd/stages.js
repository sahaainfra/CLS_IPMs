import { stageMoves } from "../../../shared/tenders.js";
import { check } from "../eng/validators.js";
// Every move of a lead, an opportunity and a tender leaves a line.
export const logStage = (s, entity, id, from, to, reason = null) =>
  s.save("bd_stage_log", {
    entity,
    record_id: id,
    from_stage: from,
    to_stage: to,
    reason,
  });
// The opportunity behind a tender goes with it.
const follows = { COSTING: "PROPOSAL", WON: "WON", LOST: "LOST" };
export function moveTender(s, id, to, { reason = null, ...more } = {}) {
  const tender = s.find("tdr_tenders", id);
  check(
    stageMoves[tender.stage].includes(to),
    409,
    "The tender is at another stage",
  );
  s.save("tdr_tenders", { ...more, stage: to }, tender);
  logStage(s, "TENDER", id, tender.stage, to, reason);
  if (tender.opportunity_id && follows[to])
    moveOpportunity(s, tender.opportunity_id, follows[to], reason);
}
export function moveOpportunity(s, id, to, reason = null) {
  const row = s.find("bd_opportunities", id);
  if (row.stage === to || ["WON", "LOST"].includes(row.stage)) return;
  s.save("bd_opportunities", { stage: to }, row);
  logStage(s, "OPPORTUNITY", id, row.stage, to, reason);
}
