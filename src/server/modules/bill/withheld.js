// Milestone money that the client keeps (ERP-130, ERP-135): a contract milestone with a
// share of the contract value that was achieved late or missed. It is withheld once, and
// comes back by the rule of the contract as a line of the bill that meets it.
import { billCheck, billSubmit, deductionFlag as flag, homeView } from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { enterMilestoneMoney } from "../proj/milestones.js";
import { own } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { noteTyped } from "./bills.js";
import { sum } from "./calc.js";
import { completion, lateMilestones, refundInTime } from "./deductions.js";
import { postMoney } from "./events.js";
import { daysAfter } from "./followups.js";
import { contractRules } from "./options.js";
import { billProjects, billScope, dayOf, may, nextNumber, online, recordScope, textOf } from "./service.js";
const table = "bill_withheld";
// `m` is a row of lateMilestones. The milestone itself keeps the movement (Step 11); this
// row says in which bill, how late, and when it comes back.
export function enterWithheld(g, contract, bill, m, on, key, posted = true) {
  const moneyId = enterMilestoneMoney(g, {
    id: m.id,
    bill: bill.reference,
    withheldPaise: m.amountPaise,
    on,
    reason: "Withheld by the client for " + m.code,
    posted,
  });
  return g.s.save(table, {
    project_id: g.projectId,
    contract_id: contract.id,
    reference: nextNumber(g, "BILL_WHD", key),
    milestone_id: m.id,
    bill_id: bill.id,
    due_on: m.dueOn,
    achieved_on: m.achievedOn,
    days_late: m.achievedOn ? daysAfter(m.achievedOn, m.dueOn) : null,
    withheld_bp: m.bp,
    amount_paise: m.amountPaise,
    refund_rule: m.refundRule,
    money_id: moneyId,
  });
}
// The client certified the bill that carried the refund.
export function enterRefund(g, terms, bill, id, on) {
  const w = own(g, table, id);
  check(["WITHHELD", "REFUND_ASKED"].includes(w.state), 409, "This money is refunded already");
  enterMilestoneMoney(g, {
    id: w.milestone_id,
    bill: bill.reference,
    releasedPaise: w.amount_paise,
    on,
    reason: "Refunded by the client, " + w.reference,
    posted: true,
  });
  g.s.save(table, { state: "REFUNDED", refund_bill_id: bill.id, refunded_on: on }, w);
  postMoney(g, "withheld_refund", {
    docType: "BILL_WITHHELD",
    docId: w.id,
    docNo: w.reference,
    postingDate: on,
    amountPaise: w.amount_paise,
    party: terms.client,
  });
}
const view = (r) => ({
  id: r.id,
  version: r.version,
  projectId: r.project_id,
  reference: r.reference,
  milestone: r.code,
  name: r.name,
  dueOn: r.due_on,
  achievedOn: r.achieved_on,
  daysLate: r.days_late,
  bp: r.withheld_bp,
  amountPaise: r.amount_paise,
  billId: r.bill_id,
  bill: r.bill,
  rule: r.refund_rule,
  byCompletion: refundInTime(r.refund_rule),
  askedOn: r.asked_on,
  askedRef: r.asked_ref,
  refundBillId: r.refund_bill_id,
  refundBill: r.refund_bill,
  refundedOn: r.refunded_on,
  state: r.state,
});
const rowsOf = (g, id = null) =>
  g.s
    .all(
      `SELECT w.*,r.reference code,r.title name,b.reference bill,x.reference refund_bill FROM bill_withheld w JOIN proj_records r ON r.id=w.milestone_id JOIN bill_bills b ON b.id=w.bill_id LEFT JOIN bill_bills x ON x.id=w.refund_bill_id
       WHERE w.company_id=? AND w.project_id=? AND (? IS NULL OR w.id=?) AND w.deleted_at IS NULL ORDER BY w.reference`,
      g.s.c,
      g.projectId,
      id,
      id,
    )
    .map(view);
export function listWithheld(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) =>
    billScope(deps, actor, p.code, homeView, flag),
  );
  return {
    projects: scopes.map((g) => {
      const rows = rowsOf(g);
      return {
        projectId: g.projectId,
        projectName: g.projects[0].name,
        rows,
        heldPaise: sum(rows.filter((r) => ["WITHHELD", "REFUND_ASKED"].includes(r.state))),
        refundedPaise: sum(rows.filter((r) => r.state === "REFUNDED")),
        completion: completion(g) ?? null,
        // Late today and not withheld yet: the next bill carries it.
        late: lateMilestones(g, g.day),
        // Bills of before the ERP that the client certified, for what was held on them.
        bills: may(g, billCheck)
          ? g.s
              .all(
                "SELECT id,reference,period_to FROM bill_bills WHERE company_id=? AND project_id=? AND source='EARLIER' AND state='CERTIFIED' AND bill_kind_detail<>'ESCALATION' AND deleted_at IS NULL ORDER BY period_to DESC",
                g.s.c,
                g.projectId,
              )
              .map((b) => ({ id: b.id, reference: b.reference, periodTo: b.period_to }))
          : [],
        can: { record: may(g, billCheck), ask: may(g, billSubmit) },
      };
    }),
  };
}
// Money that the client kept on a bill of before the ERP. A bill of the ERP enters it by
// itself when its certification is accepted. The amount is the one of the contract.
export function recordWithheld(deps, r, key) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billCheck, flag),
    { contract, opt } = contractRules(g);
  check(opt("milestone_withheld"), 409, "Milestone money withheld is switched off for this contract");
  const bill = own(g, "bill_bills", b.billId);
  check(
    bill.source === "EARLIER" && bill.state === "CERTIFIED" && bill.bill_kind_detail !== "ESCALATION",
    409,
    "The certification of this bill enters the withheld money by itself",
  );
  check(
    !g.s.one("SELECT 1 FROM bill_withheld WHERE company_id=? AND milestone_id=? AND deleted_at IS NULL", g.s.c, String(b.milestoneId ?? "")),
    409,
    "This milestone money is withheld already",
  );
  const m = lateMilestones(g, bill.period_to).find((x) => x.id === b.milestoneId);
  check(m, 422, "Choose a milestone of the contract that was late on this bill");
  return atomic(deps.db, () => {
    const id = enterWithheld(g, contract, bill, m, bill.certified_on, key, false);
    noteTyped(g, id, b, table);
    return rowsOf(g, id)[0];
  });
}
// Where the rule of the contract is not "in time", a person says that the money is due and
// names the letter; the next bill claims it.
export function askRefund(deps, r) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, billSubmit, flag),
    { body: b = {} } = r;
  check(row.state === "WITHHELD", 409, "The refund is asked already");
  check(
    !refundInTime(row.refund_rule),
    409,
    completion(g)?.inTime ? "The next bill claims it by itself" : "The contract gives it back when the work is completed in time",
  );
  return atomic(deps.db, () => {
    g.s.save(
      table,
      {
        state: "REFUND_ASKED",
        asked_on: dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
        asked_ref: textOf(b.letterNo, "Enter the number of our letter", { needed: true, most: 80 }),
      },
      row,
    );
    return rowsOf(g, row.id)[0];
  });
}
export const routes = [
  ["get", "/bill/withheld", homeView, listWithheld],
  ["post", "/bill/withheld", billCheck, recordWithheld, 201],
  ["post", "/bill/withheld/:id/ask-refund", billSubmit, askRefund],
];
