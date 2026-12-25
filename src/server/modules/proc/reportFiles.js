import { reportPaper } from "../core/reportPaper.js";
import { comparisonPdf } from "./comparisons.js";
import { orderPdf } from "./orders.js";
import { procReport } from "./reports.js";
const papers = {
  "order-print": orderPdf,
  "comparative-statement": comparisonPdf,
};
// The box at the top of a paper is narrow. A long key is shorter there.
const boxed = {
  "budget-vs-committed": "budget-committed",
  "material-budget-vs-ordered": "material-ordered",
  "savings-vs-budget-rate": "savings",
};
// A report as a file of the print kit: letterhead, totals, pages and sign-off.
// With `view=pages` it is the preview, and the download log stays as it was.
export async function reportFile(deps, actor, key, q) {
  const data = procReport(deps, actor, key, q),
    { format, id } = q;
  // An order and a statement have a paper of their own.
  if (format === "pdf" && Object.hasOwn(papers, key))
    return papers[key](deps, actor, id, q);
  return reportPaper(deps, actor, data, q, boxed[key] ?? key);
}
