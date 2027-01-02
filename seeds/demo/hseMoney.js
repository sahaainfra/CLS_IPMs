// The scenario of the safety money: the cost code SOH-HSE with a line for each of
// its four heads in the budget of both projects. It is not part of the standard demo,
// because new budget lines would change the pages of the budget. The tests use it;
// ERP-116 takes it into the standard demo with its pages. All figures are invented.
import { safetyCode, safetyHeads } from "../../src/shared/hse.js";
import { seedHeadBudget } from "./qaBudget.js";
// Budget, ordered in all, and received of it, in lakhs.
const figures = {
  "LVR-A": {
    "HSE-PPE": [18, 12.6, 11.85],
    "HSE-EQP": [22, 16.4, 14.1],
    "HSE-TRN": [6, 3.2, 2.95],
    "HSE-WEL": [9, 6.1, 5.6],
  },
  "NH44-B": {
    "HSE-PPE": [12, 9.1, 8.4],
    "HSE-EQP": [26, 24.9, 21.3],
    "HSE-TRN": [5, 2.6, 2.4],
    "HSE-WEL": [7, 4.4, 4.1],
  },
};
export const seedHseBudget = (db, config) =>
  seedHeadBudget(db, config, {
    key: "hse",
    code: safetyCode,
    names: safetyHeads,
    label: "Safety",
    title: "Safety, health and welfare",
    reason: "The safety budget is followed on its own",
    figures,
  });
