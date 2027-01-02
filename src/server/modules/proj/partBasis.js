// How a part of an approved client contract is paid is one line of its commercial terms
// (Step 11). Client billing decides a change of it in its own paper, with the client's
// agreement (ERP-146), and writes it here into the terms in force. The signed baseline
// stays as it was signed; the next amendment of the terms starts from the new ones.
import { check } from "../eng/validators.js";
import { list, paymentTerms } from "./commercial.js";
import { projectData, saveSetup, validate } from "./setup.js";
// The terms with the new basis of some parts. The schedule of a part stays when the part is
// paid by its items from now on: it is the plan of the progress.
export function termsWithBasis(g, changes) {
  const p = projectData(g);
  check(p?.approval === "APPROVED", 422, "Approve the contract first");
  const terms = structuredClone(p.terms),
    parts = terms["Billing basis"];
  check(Array.isArray(parts), 422, "Choose a part of this contract");
  for (const { name, basis } of changes) {
    const part = parts.find((r) => r.item === name);
    check(part, 422, "Choose a part of this contract");
    part.Basis = basis;
  }
  validate(g, { ...p, terms });
  check(!paymentTerms(g, p).pending, 409, "A terms amendment is pending");
  return { p, terms };
}
export function setPartBasis(g, changes) {
  check(g.deps.db.isTransaction, 500, "A change of the terms is one save");
  const { p, terms } = termsWithBasis(g, changes),
    old = list(g, "proj_contracts")[0];
  check(old.version === p.version, 409, "Contract changed");
  saveSetup(g, { ...p, terms }, old, p.lifecycle, p.approval);
}
