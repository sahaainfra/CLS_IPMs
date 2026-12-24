import { gate } from "../bud/ledger.js";
import { cash } from "../../../shared/rupees.js";
const quantity = (milli, unit) => (milli / 1000).toFixed(3) + " " + unit;
// Asks the budget for one line of a procurement document. `before` is what
// earlier lines of the same document take from the same budget line.
export function gateOf(g, line, { stage = "PR", before = {} } = {}) {
  const { milli = 0, paise = 0 } = before;
  const answer = gate(
    g,
    {
      stage,
      wbsCode: line.wbsCode,
      item: line.item,
      quantityMilli: line.quantityMilli + milli,
      amountPaise: line.amountPaise + paise,
    },
    false,
    false,
  );
  const rev = answer.reference?.split(" · ").at(-1);
  const left =
    answer.reasonType === "QUANTITY_CHANGE"
      ? quantity(answer.quantityLeft - milli, line.unit)
      : cash(answer.balance - paise);
  const words = !answer.reference
    ? answer.result
    : !answer.found
      ? answer.result + " · " + line.item + " is not in " + rev
      : answer.waiting
        ? "Waiting for a revision · Allowed once " +
          answer.waiting.reference.split(" · ").at(-1) +
          " is approved (waiting with " +
          answer.waiting.name +
          ")"
        : answer.result === "Within budget"
          ? answer.result + " · " + rev
          : answer.result + " · " + left + " left in " + rev;
  return {
    result: answer.decision,
    words,
    found: answer.found,
    blocked: answer.blocked,
    leftMilli: answer.quantityLeft - milli,
    // What the button for a budget revision needs.
    revision: {
      reasonType: answer.reasonType,
      wbsCode: line.wbsCode,
      item: line.item,
      budgetId: answer.budgetId,
      open: answer.open && {
        id: answer.open.id,
        revision: answer.open.revision,
      },
      canAmend: answer.canAmend && !!answer.budgetId,
    },
  };
}
