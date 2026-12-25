import { workNotGiven } from "../../../shared/stores.js";
import { share } from "./posting.js";
// A receipt has brought the cost. What is issued to another line of the budget
// takes its cost along, and a return takes it back. Material from before the
// ERP never was a cost here, so it moves nothing.
export function costMoves(s, line, uses, milli, valuePaise, back = false) {
  const work = {
    wbsCode: line.wbs_code,
    costCode: line.cost_code,
    budgetLine: line.budget_line_id,
  };
  return uses
    .filter((u) => u.grnLineId)
    .flatMap((u, i) => {
      const r = s.find("inv_grn_lines", u.grnLineId),
        receipt = {
          wbsCode: r.wbs_code ?? workNotGiven,
          costCode: r.cost_code,
          budgetLine: r.budget_line_id,
        },
        amountPaise = share(valuePaise, u.quantityMilli, milli);
      if (
        !receipt.costCode ||
        (receipt.wbsCode === work.wbsCode && receipt.costCode === work.costCode)
      )
        return [];
      const [from, to] = back ? [work, receipt] : [receipt, work];
      return [
        {
          eventId: line.id + ":" + i,
          item: line.resource,
          quantityMilli: u.quantityMilli,
          amountPaise,
          from,
          to,
        },
      ];
    });
}
