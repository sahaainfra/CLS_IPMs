import { proofs, roster } from "../../../../seeds/demo/hr.js";
export { proofs, roster };
export { alerts } from "../../../../seeds/demo/hr.js";
import { designations } from "../../../../seeds/demo/designations.js";
export { designations };
export const designation = (p) =>
  designations.find((d) => d.code === p.designationId);
export const job = (p) =>
  p.kind === "Staff" ? designation(p)?.name || "Without designation" : p.trade;
export function groupByDesignation(list) {
  const groups = new Map();
  for (const p of list) {
    const key = p.job ?? job(p);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  return groups;
}
export function marks(person) {
  return proofs.map((type) => ({
    type,
    state:
      { PRESENT: "Pending", VERIFIED: "Verified", REJECTED: "Missing" }[
        person.docs?.[type]
      ] ||
      person.docs?.[type] ||
      "Missing",
  }));
}
