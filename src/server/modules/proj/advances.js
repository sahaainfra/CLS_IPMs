import { emit, eventTypes } from "../../platform/events/index.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { rows } from "./provision.js";
import { requireRight } from "./setup.js";

for (const name of ["proj.advance.received", "proj.advance.recovered"])
  eventTypes.define(name, { module: "proj", money: true });

// Opening balances are reviewed with the draft contract. They are never
// accepted from a browser editing the project or a subsequent amendment.
export function openingAdvances(g, receipts, recovered, asOf) {
  requireRight(g, "project.create");
  const { s, projectId } = g;
  const contract = rows(s, "proj_contracts", projectId)[0];
  check(
    contract?.approval === "DRAFT" && contract.created_by === s.me,
    409,
    "Opening balances need a draft contract",
  );
  const total = receipts.reduce((sum, r) => sum + r.amount, 0);
  check(
    date(asOf) &&
      receipts.length &&
      Number.isSafeInteger(total) &&
      Number.isSafeInteger(recovered) &&
      recovered >= 0 &&
      recovered <= total &&
      receipts.every(
        (r) =>
          date(r.on) &&
          r.on <= asOf &&
          Number.isSafeInteger(r.amount) &&
          r.amount > 0,
      ),
    422,
    "Check advance receipts and recoveries",
  );
  check(
    !rows(s, "bill_advances", projectId).length,
    409,
    "Opening advances already entered",
  );
  // Allocate the recovered balance against the earliest receipt first.
  for (const [i, r] of receipts
    .toSorted((a, b) => a.on.localeCompare(b.on))
    .entries()) {
    const applied = Math.min(recovered, r.amount);
    s.save("bill_advances", {
      project_id: projectId,
      contract_id: contract.id,
      direction: "received",
      reference: projectId + "-OPEN-" + (i + 1),
      received_on: r.on,
      amount_paise: r.amount,
      recovered_paise: applied,
      balance_on: asOf,
    });
    recovered -= applied;
  }
}
export function approveAdvances(deps, actor, s, contract, activation) {
  for (const r of rows(s, "bill_advances", contract.project_id)) {
    if (
      r.activation_id ||
      r.contract_id !== contract.id ||
      r.direction !== "received"
    )
      continue;
    s.save("bill_advances", { activation_id: activation.id }, r);
    const doc = {
      projectId: r.project_id,
      docType: "PROJ_ADVANCE",
      docId: r.id,
      docNo: r.reference,
      party: contract.client_code,
      costCode: "MOBILISATION",
      taxSplit: {},
    };
    emit(deps, actor, "proj.advance.received", {
      ...doc,
      postingDate: r.received_on,
      amountPaise: r.amount_paise,
    });
    if (r.recovered_paise)
      emit(deps, actor, "proj.advance.recovered", {
        ...doc,
        postingDate: r.balance_on,
        amountPaise: r.recovered_paise,
      });
  }
}
// What a certified bill recovers, taken from the oldest advance first. Client
// billing posts it to Accounts with the bill.
export function recoverAdvance(g, amount, on) {
  for (const r of rows(g.s, "bill_advances", g.projectId)
    .filter((r) => r.activation_id && r.direction === "received")
    .toSorted((a, b) => a.received_on.localeCompare(b.received_on))) {
    const part = Math.min(amount, r.amount_paise - r.recovered_paise);
    if (part)
      g.s.save(
        "bill_advances",
        { recovered_paise: r.recovered_paise + part, balance_on: on },
        r,
      );
    amount -= part;
  }
  check(!amount, 409, "The advance is recovered already");
}
export function outstandingAdvance(g) {
  const receipts = rows(g.s, "bill_advances", g.projectId).filter(
    (r) => r.activation_id && r.direction === "received",
  );
  return receipts.length
    ? receipts.reduce((n, r) => n + r.amount_paise - r.recovered_paise, 0)
    : null;
}
