// How a part of an approved client contract is paid is one line of its commercial terms
// (Step 11). Client billing decides a change of it in its own paper, with the client's
// agreement (ERP-146), and writes it here into the terms in force. The signed baseline
// stays as it was signed; the next amendment of the terms starts from the new ones.
import { scheduleTerms, stageTree } from "../../../client/modules/proj/billingBasis.js";
import { check } from "../eng/validators.js";
import { list, paymentTerms, verifySchedule } from "./commercial.js";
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
// New work that the client ordered becomes a part of the contract of its own, with the way
// it is paid (ERP-137). The contract value goes up by it. `dry` only asks whether Step 11
// would take it.
export function addContractPart(g, { name, type, valuePaise, stages = [] }, { dry = false } = {}) {
  const p = projectData(g);
  check(p?.approval === "APPROVED", 422, "Approve the contract first");
  check(!paymentTerms(g, p).pending, 409, "A terms amendment is pending");
  const tree = stageTree(p.terms);
  check(tree.length, 422, "Choose a part of this contract");
  check(!tree.some((x) => x.name === name), 422, "This contract has a part of that name");
  const terms = {
      ...structuredClone(p.terms),
      ...scheduleTerms([
        ...tree,
        { name, valuePaise, basis: type, stages: stages.map((x) => ({ ...x, wbs: [], parent: "", proof: "Photo" })) },
      ]),
    },
    next = { ...p, terms, contract: { ...p.contract, valuePaise: p.contract.valuePaise + valuePaise } };
  verifySchedule(g, stageTree(terms), next);
  validate(g, next);
  if (dry) return;
  check(g.deps.db.isTransaction, 500, "A change of the terms is one save");
  const old = list(g, "proj_contracts")[0];
  check(old.version === p.version, 409, "Contract changed");
  saveSetup(g, next, old, p.lifecycle, p.approval);
}
// The stage schedule of one part after a change of the stage master (ERP-148), and the points
// that it leaves open with the client. The signed baseline stays as it was signed. `dry` only
// asks whether Step 11 would take it.
export function setPartStages(g, { name, stages, template, points = [] }, { dry = false } = {}) {
  const p = projectData(g);
  check(p?.approval === "APPROVED", 422, "Approve the contract first");
  check(!paymentTerms(g, p).pending, 409, "A terms amendment is pending");
  const tree = stageTree(p.terms);
  check(
    tree.some((x) => x.name === name),
    422,
    "Choose a part of this contract",
  );
  const terms = {
      ...structuredClone(p.terms),
      ...scheduleTerms(tree.map((x) => (x.name === name ? { ...x, stages, ...(template && { template }) } : x))),
    },
    asked = Array.isArray(terms["Points to raise"]) ? terms["Points to raise"] : [],
    fresh = points.filter((item) => !asked.some((r) => r.item === item));
  if (fresh.length) terms["Points to raise"] = [...asked, ...fresh.map((item) => ({ item, Status: "Open" }))];
  const next = { ...p, terms };
  verifySchedule(g, stageTree(terms), next);
  validate(g, next);
  if (dry) return;
  check(g.deps.db.isTransaction, 500, "A change of the terms is one save");
  const old = list(g, "proj_contracts")[0];
  check(old.version === p.version, 409, "Contract changed");
  saveSetup(g, next, old, p.lifecycle, p.approval);
}
