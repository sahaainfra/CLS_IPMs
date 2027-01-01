// The working of the deductions of one bill (ERP-135): each line with its basis, its source
// and the words of its working, what the client is expected to take besides, and why a line
// of the contract is not there.
import { billsPath, clientDeductionKinds, deductionFlag as flag, deductionKinds, homeView } from "../../../shared/bill.js";
import { deductionSources, taxKinds, workingOf } from "../../../shared/billDeductions.js";
import { check, valid } from "../eng/validators.js";
import { sum } from "./calc.js";
import { expectedOn } from "./clientDeductions.js";
import { fillDeductions } from "./deductions.js";
import { contractRules } from "./options.js";
import { billProjects, recordScope } from "./service.js";
// A draft says what is missing today. A bill on its way keeps the lines that it left with.
export const notesOf = (g, bill) =>
  bill.state === "DRAFT" && bill.source === "ERP"
    ? fillDeductions(g, contractRules(g), {
        id: bill.id,
        grossPaise: bill.gross_paise,
        kind: bill.bill_kind_detail,
        on: bill.period_to,
      }).notes
    : [];
export function getDeductions(deps, { actor, query: q = {} }) {
  // Whoever may not read answers 403 also when no bill is named.
  const projects = billProjects(deps, actor, q.projectId, homeView, flag);
  check(valid(q.billId), 422, "Choose a bill");
  const { row: bill, ...g } = recordScope(deps, actor, "bill_bills", q.billId, homeView, flag),
    lines = JSON.parse(bill.deductions_json),
    expected = expectedOn(g, bill);
  check(!q.projectId || projects.some((p) => p.code === bill.project_id), 404, "Record not found");
  return {
    billId: bill.id,
    projectId: g.projectId,
    projectName: g.projects[0].name,
    reference: bill.reference,
    revision: bill.revision,
    state: bill.state,
    link: `${billsPath}?project=${g.projectId}&id=${bill.id}`,
    grossPaise: bill.gross_paise,
    netPaise: bill.net_paise,
    lines: lines.map((l) => ({
      ...l,
      label: deductionKinds[l.kind],
      sourceLabel: deductionSources[l.source] ?? null,
      adviser: taxKinds.includes(l.kind),
      working: workingOf(l),
    })),
    notes: notesOf(g, bill),
    expected: expected.map((d) => ({ ...d, kindLabel: clientDeductionKinds[d.kind] })),
    expectedPaise: sum(expected),
    // What we should receive when the client takes what it says it will.
    expectedNetPaise: bill.net_paise == null ? null : bill.net_paise - sum(expected),
  };
}
export const routes = [["get", "/bill/deductions", homeView, getDeductions]];
