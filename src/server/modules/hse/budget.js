// The safety budget: the lines of the cost code SOH-HSE in the budget of the
// project, one line for each of its four heads. Everything is read from the budget
// and its ledger; Safety has no figures of its own. ERP-116 shows it beside the
// penalties and the cost of poor safety.
import { safetyCode, safetyHeads } from "../../../shared/hse.js";
import { headBudget } from "../qa/budget.js";
// g: the budget scope of one project (budgetScope in bud/service.js).
export const safetyBudget = (g) => headBudget(g, safetyCode, safetyHeads);
