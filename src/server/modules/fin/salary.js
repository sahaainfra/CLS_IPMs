import { can } from "../../platform/authz/index.js";
// Salary figures are shown to people who may see them in that project.
export const salaryFree = (a, module, project) =>
  module !== "pay" || can(a, "pay.salary.view", { projectId: project });
/** What is missing on a failed paper. The two sums of a salary stay here. */
export const factsFor = (a, module, project, facts) => {
  if (salaryFree(a, module, project)) return facts;
  const { debitPaise: _debit, creditPaise: _credit, ...rest } = facts;
  return rest;
};
