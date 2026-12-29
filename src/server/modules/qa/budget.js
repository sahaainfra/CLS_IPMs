// The quality budget is a part of the project budget: the lines of one cost code,
// one line for each head. Everything is read from the budget and its ledger;
// Quality has no figures of its own. ERP-102 shows it beside the cost of poor
// quality.
import { qualityCode, qualityHeads } from "../../../shared/qa.js";
import { current, effective } from "../bud/service.js";
import { entries } from "../bud/ledger.js";
const total = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
// g: the budget scope of one project. committed is all that is ordered, with what
// is received of it; the balance is what may still be ordered.
export const qualityBudget = (g) => headBudget(g, qualityCode, qualityHeads);
// Safety has its budget in the same way, with its own cost code and heads.
export function headBudget(g, code, names) {
  const budget = current(g),
    lines = budget
      ? effective(g, budget).filter((l) => l.cost_code === code)
      : [],
    costs = entries(g).filter((r) => r.cost_code === code),
    figures = (own, rows) => {
      const amount = total(own, "amount_paise"),
        actual = total(rows.filter((r) => r.kind === "ACTUAL"), "open"),
        committed =
          actual + total(rows.filter((r) => r.kind === "COMMITTED"), "open");
      return {
        budgetPaise: amount,
        committedPaise: committed,
        actualPaise: actual,
        balancePaise: amount - committed,
        usedBp: amount ? Math.round((committed * 10000) / amount) : null,
        word: !amount
          ? committed
            ? "Not in the approved budget"
            : "No budget"
          : committed > amount
            ? "Over budget"
            : committed * 100 > amount * 95
              ? "Close to budget"
              : "Within budget",
      };
    },
    heads = Object.entries(names).map(([head, name]) => ({
      head,
      name,
      ...figures(
        lines.filter((l) => l.resource === name),
        costs.filter((r) => r.item === name),
      ),
    }));
  return {
    projectId: g.projectId,
    reference: budget?.reference ?? null,
    heads,
    ...figures(lines, costs),
  };
}
