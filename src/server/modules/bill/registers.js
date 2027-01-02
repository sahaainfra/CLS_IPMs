// The registers beside the bill: the client's instructions, extra items, deviations and
// material use. Each has its number, its scope and its audit here; ERP-136 and ERP-137 add
// their approvals, routes and pages. Withheld money and the deductions of the client stand
// in withheld.js and clientDeductions.js. `past` is what a paper from before the ERP
// brings along (its state on that day); only provision.js passes it.
import {
  billPrepare,
  deviationFlag,
  variationFlag,
} from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { own } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { priced, shareOf, variance } from "./calc.js";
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
// ---------- what the client asks for ----------
const channels = ["LETTER", "SITE_ORDER_BOOK", "MINUTES", "MAIL", "DRAWING"],
  outcomes = ["WITHIN_BOQ", "EXTRA", "SUBSTITUTED", "DEVIATION", "CHANGE_OF_SCOPE", "NO_COST"];
export function recordInstruction(deps, r, key, past = {}) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, deviationFlag);
  check(
    channels.includes(b.channel),
    422,
    "Ask the client for it in writing; the site order book entry counts",
  );
  check(!b.leadsTo || outcomes.includes(b.leadsTo), 422, "Choose what it leads to");
  const file = clientPaper(g, b.fileId, "Attach the client's document"),
    contract = contractOf(g);
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "BILL_CLI", key),
      id = g.s.save("bill_client_instructions", {
        project_id: g.projectId,
        contract_id: contract.id,
        reference,
        given_on: dayOf(b.givenOn, "Check the day", { needed: true, latest: g.day }),
        given_by: textOf(b.givenBy, "Name who gave it", { needed: true }),
        firm: textOf(b.firm, "Check the firm"),
        channel: b.channel,
        document_ref: textOf(b.documentRef, "Check the number", { most: 80 }),
        document_file_id: file,
        description: textOf(b.description, "Say what the client asks", {
          needed: true,
          most: 1000,
        }),
        leads_to: b.leadsTo ?? null,
        ...past,
      });
    linkPaper(g, "bill_client_instructions", id, file, reference, key);
    return { id, reference };
  });
}
export function saveExtraItem(deps, r, past = {}) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, deviationFlag),
    contract = contractOf(g),
    scope = b.kind === "CHANGE_OF_SCOPE",
    note = b.instructionId ? own(g, "bill_client_instructions", b.instructionId) : null;
  check(["EXTRA", "SUBSTITUTED", "CHANGE_OF_SCOPE"].includes(b.kind), 422, "Choose the kind");
  check(scope || note, 422, "Record the client's instruction first");
  check(
    scope ? whole(b.amountPaise, 1) : whole(b.quantityMilli, 1) && whole(b.ratePaise, 1),
    422,
    "Enter the quantity and the rate",
  );
  return atomic(deps.db, () => {
    const reference =
        past.reference ?? contractNumber(g, "bill_extra_items", scope ? "COS" : "EI"),
      id = g.s.save("bill_extra_items", {
        project_id: g.projectId,
        contract_id: contract.id,
        reference,
        kind: b.kind,
        instruction_id: note?.id ?? null,
        description: textOf(b.description, "Say what the item is", {
          needed: true,
          most: 500,
        }),
        unit: scope ? null : textOf(b.unit, "Enter the unit", { needed: true, most: 20 }),
        quantity_milli: scope ? null : b.quantityMilli,
        rate_paise: scope ? null : b.ratePaise,
        amount_paise: scope ? b.amountPaise : priced(b.quantityMilli, b.ratePaise),
        rate_basis: textOf(b.rateBasis, "Check the basis of the rate"),
        wbs_code: textOf(b.wbsCode, "Check the WBS code", { most: 60 }),
        ...past,
      });
    return { id, reference };
  });
}
// ---------- an item past its contract quantity ----------
export function saveDeviation(deps, r, past = {}) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, deviationFlag),
    { contract, terms } = contractRules(g);
  check(
    whole(b.contractMilli, 1) && whole(b.executedMilli) && whole(b.forecastMilli),
    422,
    "Check the quantities",
  );
  return atomic(deps.db, () => {
    const reference =
        past.reference ?? contractNumber(g, "bill_deviation_statements", "DS"),
      id = g.s.save("bill_deviation_statements", {
        project_id: g.projectId,
        contract_id: contract.id,
        reference,
        item_code: textOf(b.itemCode, "Choose the item", { needed: true, most: 60 }),
        description: textOf(b.description, "Choose the item", { needed: true }),
        unit: textOf(b.unit, "Enter the unit", { needed: true, most: 20 }),
        contract_milli: b.contractMilli,
        executed_milli: b.executedMilli,
        forecast_milli: b.forecastMilli,
        deviation_bp: variance(b.executedMilli + b.forecastMilli, b.contractMilli),
        limit_bp: terms.deviationBp,
        reason: textOf(b.reason, "The reason is too long", { most: 500 }),
        statement_on: dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
        ...past,
      });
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
        // The rate on the paper of an earlier check.
        ...(past.source === "EARLIER" && { rate_paise: m.ratePaise ?? null }),
        ...past,
      });
    }
    return { reference };
  });
}
