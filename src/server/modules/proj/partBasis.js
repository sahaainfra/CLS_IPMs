// How a part of an approved client contract is paid is one line of its commercial terms
// (Step 11). Client billing decides a change of it in its own paper (ERP-146) and writes it
// here: as an approved amendment of the baseline, like every other change of the terms.
import { check } from "../eng/validators.js";
import { today } from "../updates/store.js";
import { activePack, applyTerms, paymentTerms } from "./commercial.js";
import { projectData, validate } from "./setup.js";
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
export function setPartBasis(g, changes, { reference, reason }) {
  check(g.deps.db.isTransaction, 500, "A change of the terms is one save");
  const { p, terms } = termsWithBasis(g, changes),
    prior = activePack(g),
    packs = g.s.one(
      "SELECT count(*) n FROM proj_records WHERE company_id=? AND project_id=? AND kind='PACK'",
      g.s.c,
      g.projectId,
    ).n,
    id = g.s.save("proj_records", {
      project_id: g.projectId,
      kind: "PACK",
      source_id: prior?.source_id ?? null,
      reference: "BL-REV-" + (packs + 1),
      title: "Billing type of a part",
      description: reference + ": " + reason,
      owner_id: g.s.me,
      state: "APPROVED",
      due_on: today(g.deps),
      stage: 0,
      category: "Terms amendment",
      progress_state: "OPEN",
      featured: 0,
      amount_paise: p.contract.valuePaise,
      // How the client pays changes nothing in the budget of the baseline.
      budget_snapshot: prior?.budget_snapshot ?? null,
      setup: JSON.stringify({ contractVersion: p.version, priorPack: prior?.id }),
    });
  applyTerms(g, p, terms, id);
  return id;
}
