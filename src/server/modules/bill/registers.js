// The registers beside the bill: money withheld for a milestone, the client's
// deductions and instructions, extra items, deviations and material use. Each
// has its number, its scope and its audit here; ERP-135 to ERP-137 and ERP-141
// add their approvals, routes and pages. `past` is what a paper from before the
// ERP brings along (its state on that day); only provision.js passes it.
import {
  billPrepare,
  clientDeductionKinds,
  deductionFlag,
  variationFlag,
} from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { enterMilestoneMoney } from "../proj/milestones.js";
import { own } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { priced, shareOf, variance } from "./calc.js";
import { daysAfter } from "./followups.js";
import { contractRules } from "./options.js";
import {
  billScope,
  clientPaper,
  contractNumber,
  contractOf,
  dayOf,
  linkPaper,
  nextNumber,
  textOf,
  whole,
} from "./service.js";
// ---------- milestone money that the client keeps ----------
// `m` is a row of lateMilestones. The milestone itself keeps the movement
// (Step 11); this row says in which bill, how late, and when it comes back.
export function enterWithheld(g, contract, bill, m, on, key, posted = true) {
  const moneyId = enterMilestoneMoney(g, {
    id: m.id,
    bill: bill.reference,
    withheldPaise: m.amountPaise,
    on,
    reason: "Withheld by the client for " + m.code,
    posted,
  });
  return g.s.save("bill_withheld", {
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
// ---------- what the client deducts ----------
export function recordClientDeduction(deps, r, key) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, deductionFlag),
    file = clientPaper(g, b.fileId, "Attach the client's document"),
    contract = contractOf(g),
    bill = b.expectedBillId ? own(g, "bill_bills", b.expectedBillId) : null;
  check(Object.hasOwn(clientDeductionKinds, b.kind ?? ""), 422, "Choose what the client deducts");
  check(whole(b.amountPaise, 1), 422, "Enter the amount");
  check(
    !bill || ["DRAFT", "IN_APPROVAL", "APPROVED", "SUBMITTED"].includes(bill.state),
    422,
    "Choose a bill that is not certified yet",
  );
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "BILL_CLD", key),
      id = g.s.save("bill_client_deductions", {
        project_id: g.projectId,
        contract_id: contract.id,
        reference,
        kind: b.kind,
        description: textOf(b.description, "Say what it is for", {
          needed: true,
          most: 500,
        }),
        source_no: textOf(b.sourceNo, "Check the number", { most: 60 }),
        notice_on: dayOf(b.noticeOn, "Check the day", { needed: true, latest: g.day }),
        clause: textOf(b.clause, "Check the clause", { most: 80 }),
        amount_paise: b.amountPaise,
        document_file_id: file,
        expected_bill_id: bill?.id ?? null,
      });
    linkPaper(g, "bill_client_deductions", id, file, reference, key);
    return { id, reference };
  });
}
// ---------- theoretical against actual use ----------
// The limits are those of the contract for this material. Beyond is the quantity
// past the limit, never a deduction.
export function useAgainstTheory({ theoreticalMilli, actualMilli, plusBp, minusBp }) {
  const bp = variance(actualMilli, theoreticalMilli),
    most = theoreticalMilli + shareOf(theoreticalMilli, plusBp ?? 0),
    least = minusBp == null ? null : theoreticalMilli - shareOf(theoreticalMilli, minusBp);
  return actualMilli > most
    ? { bp, word: "ABOVE", beyondMilli: actualMilli - most }
    : least != null && actualMilli < least
      ? { bp, word: "BELOW", beyondMilli: least - actualMilli }
      : { bp, word: "WITHIN", beyondMilli: 0 };
}
export function saveConsumption(deps, r, past = {}) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, variationFlag),
    { contract, terms, opt } = contractRules(g),
    bill = b.billId ? own(g, "bill_bills", b.billId) : null;
  check(opt("consumption_check"), 409, "This check is off for the contract");
  check(Array.isArray(b.materials) && b.materials.length, 422, "Choose the materials");
  return atomic(deps.db, () => {
    const reference =
        past.reference ?? contractNumber(g, "bill_consumption_checks", "MCC");
    for (const m of b.materials) {
      const limit = terms.consumption.find((x) => x.material === m?.material);
      check(limit, 422, "The contract has no limit for this material");
      check(
        whole(m.theoreticalMilli, 1) && whole(m.actualMilli),
        422,
        "Check the quantities",
      );
      const { bp, word, beyondMilli } = useAgainstTheory({ ...m, ...limit });
      g.s.save("bill_consumption_checks", {
        project_id: g.projectId,
        contract_id: contract.id,
        bill_id: bill?.id ?? null,
        reference,
        material: m.material,
        unit: textOf(m.unit, "Enter the unit", { needed: true, most: 20 }),
        checked_on: dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
        theoretical_milli: m.theoreticalMilli,
        actual_milli: m.actualMilli,
        plus_bp: limit.plusBp ?? 0,
        minus_bp: limit.minusBp,
        difference_bp: bp,
        beyond_milli: beyondMilli,
        word,
        ...past,
      });
    }
    return { reference };
  });
}
