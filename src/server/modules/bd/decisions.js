import { tenderFlag as flag } from "../../../shared/bd.js";
import { goLine, scoreOf, scoreWeights } from "../../../shared/tenders.js";
import { check } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import { bdPaper, numbered, openTender } from "./access.js";
import { amount, note, orNull, text } from "./fields.js";
import { paperOfTender, send } from "./papers.js";
import { moveTender } from "./stages.js";
// The go or no-go. No money is spent on a bid before its last yes.
const right = "bd.bid_decision.create";
function readScores(v) {
  if (v === undefined || v === null) return null;
  check(
    typeof v === "object" &&
      Object.keys(v).length === Object.keys(scoreWeights).length &&
      Object.keys(scoreWeights).every(
        (k) => Number.isSafeInteger(v[k]) && v[k] >= 1 && v[k] <= 5,
      ),
    422,
    "Give 1 to 5 for each question",
  );
  return v;
}
export function createDecision(deps, a, id, b, key) {
  const { s, tender } = openTender(deps, a, id, right);
  check(tender.state === "APPROVED", 409, "The tender is not approved yet");
  check(
    ["OPEN", "GO_NO_GO"].includes(tender.stage),
    409,
    "The tender is at another stage",
  );
  check(["GO", "NO_GO"].includes(b?.decision), 422, "Choose go or no-go");
  const scores = readScores(b.scores),
    fields = {
      tender_id: tender.id,
      decision: b.decision,
      reasons: text(b.reasons, "Give the reasons", 1000),
      risks: note(b.risks),
      bid_cost_budget_paise: orNull(amount, b.bidCostBudgetPaise),
      scores: scores && JSON.stringify(scores),
      score: scores && scoreOf(scores),
    };
  return atomic(deps.db, () => {
    check(
      !s.one(
        "SELECT 1 FROM tdr_bid_decisions WHERE company_id=? AND tender_id=? AND state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED') AND deleted_at IS NULL",
        s.c,
        tender.id,
      ),
      409,
      "A decision of this tender is there already",
    );
    const { reference } = numbered(deps, a, "BD", key, right),
      row = s.save("tdr_bid_decisions", { ...fields, reference });
    return { id: row, reference, score: fields.score, state: "DRAFT" };
  });
}
export function submitDecision(deps, a, id, key) {
  const { s, row, tender } = paperOfTender(
    deps,
    a,
    { table: "tdr_bid_decisions", right, flag, words: "Decision not found" },
    id,
  );
  return send(
    deps,
    a,
    {
      type: "TDR_BID_DECISION",
      row,
      projectId: tender.filed_under,
      before() {
        if (tender.stage === "OPEN")
          moveTender(s, tender.id, "GO_NO_GO", { reason: row.reference });
      },
    },
    key,
  );
}
export const adviceOf = (score) =>
  score === null ? null : score >= goLine ? "GO" : "NO_GO";
export const decisionPaper = (deps) =>
  bdPaper(deps, {
    type: "TDR_BID_DECISION",
    table: "tdr_bid_decisions",
    right: "bd.bid_decision.view",
    tender: (row) => row.tender_id,
    flag,
    onApproved(s, row) {
      const go = row.decision === "GO";
      moveTender(s, row.tender_id, go ? "COSTING" : "CANCELLED", {
        reason: row.reference,
        ...(go && { bid_cost_budget_paise: row.bid_cost_budget_paise }),
      });
    },
  });
export const decisionRoutes = [
  [
    "post",
    "/bd/tenders/:id/decisions",
    right,
    (d, a, r, key) => createDecision(d, a, r.params.id, r.body, key),
    201,
  ],
  [
    "post",
    "/bd/decisions/:id/submit",
    right,
    (d, a, r, key) => submitDecision(d, a, r.params.id, key),
    202,
  ],
];
