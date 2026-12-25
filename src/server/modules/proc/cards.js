import { store } from "../updates/store.js";
// What an approver sees of a document before opening it.
const order = ["Blocked", "Warning"];
// The budget's answer for the whole document: the hardest one of its lines.
export function gateOfLines(lines) {
  const told =
    order
      .map((result) => lines.find((l) => l.gate_result === result))
      .find(Boolean) ??
    lines.find((l) => l.gate_words && !l.gate_result) ??
    lines[0];
  return {
    gateResult: told?.gate_result ?? null,
    gateWords: told?.gate_words ?? null,
  };
}
// The card reads what is kept with the document, so a list asks no budget.
export const cardScope = (deps, d) => {
  const actor = { companyId: d.company_id, userId: d.submitted_by };
  return { deps, actor, s: store(deps, actor), projectId: d.project_id };
};
export const cardLink = (path, d) =>
  path + "?" + new URLSearchParams({ id: d.doc_id, project: d.project_id });
