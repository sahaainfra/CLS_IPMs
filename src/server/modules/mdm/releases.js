import { editionType, ownRateType } from "../../../shared/rateSchedules.js";
import { store } from "../updates/store.js";
import { sheetPaper } from "./basicSheets.js";
import { editionPaper } from "./books.js";
import { slipPaper } from "./corrections.js";
import { indexPaper } from "./costIndexes.js";
import { leadPaper } from "./leadLift.js";
import { ownRatePaper } from "./ownRates.js";
// Everything that is released into the library goes through one type of paper,
// SOR_EDITION: an edition, a correction slip and a cost index. The id tells which.
const editions = [
    ["ra_sor_books", editionPaper],
    ["ra_sor_corrections", slipPaper],
    ["ra_cost_indexes", indexPaper],
  ],
  // And what our own rates stand on goes through theirs, OWN_RATE.
  ownRates = [
    ["ra_own_rates", ownRatePaper],
    ["ra_rate_sheets", sheetPaper],
    ["ra_lead_lift", leadPaper],
  ];
function oneOf(deps, chain, papers) {
  const list = papers.map(([table, paper]) => [table, paper(deps)]);
  const of = (companyId, id) => {
    const s = store(deps, { companyId });
    return list.find(([table]) => s.find(table, id))?.[1];
  };
  return {
    chain,
    companyWide: true,
    withdrawReturned: true,
    canView: (a, id) => of(a.companyId, id)?.canView(a, id) ?? false,
    submitContext: (a, project, id) =>
      of(a.companyId, id).submitContext(a, project, id),
    onDecision: (a, d) => of(a.companyId, d.doc_id).onDecision(a, d),
    card: (d) => of(d.company_id, d.doc_id).card?.(d),
    details: (d) => of(d.company_id, d.doc_id).details(d),
  };
}
export const editionResolver = (deps) => oneOf(deps, editionType, editions);
export const ownRateResolver = (deps) => oneOf(deps, ownRateType, ownRates);
