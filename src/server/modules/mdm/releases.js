import { editionType } from "../../../shared/rateSchedules.js";
import { store } from "../updates/store.js";
import { editionPaper } from "./books.js";
import { slipPaper } from "./corrections.js";
import { indexPaper } from "./costIndexes.js";
// Everything that is released into the library goes through one type of paper,
// SOR_EDITION: an edition, a correction slip and a cost index. The id tells which.
const papers = [
  ["ra_sor_books", editionPaper],
  ["ra_sor_corrections", slipPaper],
  ["ra_cost_indexes", indexPaper],
];
export function editionResolver(deps) {
  const list = papers.map(([table, paper]) => [table, paper(deps)]);
  const of = (companyId, id) => {
    const s = store(deps, { companyId });
    return list.find(([table]) => s.find(table, id))?.[1];
  };
  return {
    chain: editionType,
    companyWide: true,
    withdrawReturned: true,
    canView: (a, id) => of(a.companyId, id)?.canView(a, id) ?? false,
    submitContext: (a, project, id) =>
      of(a.companyId, id).submitContext(a, project, id),
    onDecision: (a, d) => of(a.companyId, d.doc_id).onDecision(a, d),
    card: (d) => of(d.company_id, d.doc_id).card(d),
    details: (d) => of(d.company_id, d.doc_id).details(d),
  };
}
