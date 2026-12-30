// What a subcontractor owes for PPE. The work order says it: free of cost, recovered
// at the issue rate, or only when lost or damaged. Lost or damaged pieces are always
// recovered. The bill of the order reads the rows here with the material recovery of
// Subcontracts, so the money is taken once and posts once, with the bill.
import { ppeTerms, recoveryStates } from "../../../shared/hsePpe.js";
import { safetyHeads } from "../../../shared/hse.js";
import { registerRecovery } from "../ctr/materialClaims.js";
import { share } from "../inv/posting.js";
import { post } from "./events.js";
import { option } from "./options.js";
const recoveries = "hse_ppe_recoveries";
/** What the order says, or null where it says nothing. @param {any} order */
export function termOf(order) {
  const term = JSON.parse(order?.order_detail || "{}").terms?.ppeIssue;
  return Object.hasOwn(ppeTerms, term ?? "") ? term : null;
}
// An item that the order lists as material on charge comes back that way already, and
// one of its free-issue list with the material reconciliation.
const elsewhere = (g, orderId, itemId) =>
  ["ctr_wo_chargeable", "ctr_wo_free_issue"].some((table) =>
    g.s.one(
      `SELECT 1 FROM ${table} WHERE company_id=? AND work_order_id=? AND item_id=? AND deleted_at IS NULL`,
      g.s.c,
      orderId,
      itemId,
    ),
  );
function recover(g, kind, { order, line, piece = null, amount, number }) {
  if (!(amount > 0) || elsewhere(g, order, line.item_id)) return;
  const id = g.s.save(recoveries, {
    project_id: g.projectId,
    kind,
    work_order_id: order,
    issue_line_id: line.id,
    ppe_issue_id: piece,
    amount_paise: amount,
  });
  post(g, "ppe_recovery", {
    type: "HSE_PPE",
    id,
    number,
    amountPaise: amount,
    wbsCode: line.wbs_code,
    workOrderId: order,
    memo: true,
  });
}
export function recoverIssue(g, { order, line, slip, term }) {
  if (term === "RECOVER" && option(g, "ppe_recovery") === "ORDER")
    recover(g, "ISSUED", { order: order.id, line, amount: line.value_paise, number: slip.reference });
}
export function recoverPiece(g, piece) {
  const line = g.s.find("inv_issues", piece.issue_line_id);
  if (
    !piece.work_order_id ||
    g.s.one("SELECT 1 FROM hse_ppe_recoveries WHERE company_id=? AND kind='ISSUED' AND issue_line_id=? AND deleted_at IS NULL", g.s.c, line.id)
  )
    return;
  recover(g, piece.state, {
    order: piece.work_order_id,
    line,
    piece: piece.id,
    amount: piece.value_paise,
    number: g.s.find("inv_issue_slips", piece.slip_id).reference,
  });
}
// Recoverable, on a bill that is not approved yet, or recovered.
export function recoveryState(g, id) {
  const bill = g.s.one(
    `SELECT b.reference,b.state FROM ctr_bill_adjustments a JOIN ctr_bills b ON b.id=a.bill_id
     WHERE b.company_id=? AND a.source_id=? AND b.state NOT IN ('CANCELLED','WITHDRAWN','REJECTED') AND a.deleted_at IS NULL AND b.deleted_at IS NULL LIMIT 1`,
    g.s.c,
    id,
  );
  return {
    word: recoveryStates[!bill ? "OPEN" : bill.state === "APPROVED" ? "BILLED" : "BILL"],
    bill: bill?.reference ?? null,
  };
}
const names = { ISSUED: "PPE issued", LOST: "PPE lost", DAMAGED: "PPE damaged" };
registerRecovery((g) =>
  g.s
    .all(
      `SELECT r.*,i.quantity_milli,i.returned_milli,i.wbs_code,i.cost_code,h.id slip_id,h.reference FROM hse_ppe_recoveries r JOIN inv_issues i ON i.id=r.issue_line_id
         JOIN inv_issue_slips h ON h.id=i.slip_id WHERE r.company_id=? AND r.work_order_id=? AND r.deleted_at IS NULL ORDER BY h.reference,r.created_at,r.rowid`,
      g.s.c,
      g.o.id,
    )
    .map((r) => ({
      id: r.id,
      name: names[r.kind],
      source: r.reference,
      slipId: r.slip_id,
      lineId: r.issue_line_id,
      // What Stores took back into stock is not charged.
      cost:
        r.kind === "ISSUED"
          ? share(r.amount_paise, r.quantity_milli - r.returned_milli, r.quantity_milli)
          : r.amount_paise,
      wbsCode: r.wbs_code,
      costCode: r.cost_code,
      resource: safetyHeads["HSE-PPE"],
    })),
);
