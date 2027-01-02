// The check of the material use against the theory of the contract (ERP-136). The client's
// instructions stand in instructions.js, extra items in extraItems.js, deviations in
// deviations.js, withheld money in withheld.js and the deductions of the client in
// clientDeductions.js. `past` is what a paper from before the ERP brings along (its state
// on that day); only provision.js passes it.
import { billPrepare, variationFlag } from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { own } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { shareOf, variance } from "./calc.js";
import { contractRules } from "./options.js";
import { billScope, contractNumber, dayOf, textOf, whole } from "./service.js";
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
        // The rate on the paper of an earlier check.
        ...(past.source === "EARLIER" && { rate_paise: m.ratePaise ?? null }),
        ...past,
      });
    }
    return { reference };
  });
}
