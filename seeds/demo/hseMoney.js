// The scenario of the safety money: the cost code SOH-HSE with a line for each of
// its four heads in the budget of both projects, and the two penalties of December
// with their approvals and debit notes. It is not part of the standard demo,
// because new budget lines and debit notes would change the pages of the budget and
// of Subcontracts. The tests use it; ERP-116 and ERP-122 take it into the standard
// demo with their pages. All figures are invented.
import { decidePenalty, proposePenalty } from "../../src/server/modules/hse/violations.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { safetyCode, safetyHeads } from "../../src/shared/hse.js";
import { hseDesk } from "./hse.js";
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
export function seedHsePenalties(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = hseDesk(db, config, { SDN: "ctr.debitnote.create" }),
    { s, at, call } = d,
    find = (reference) =>
      s.one("SELECT * FROM hse_observations WHERE company_id=? AND reference=?", s.c, reference);
  if (find("OBS-0451")?.penalty_state) return 0;
  return atomic(db, () => {
    for (const [reference, sdn, steps] of [
      ["OBS-0447", 5, [["farhan.s", "2026-12-15 17:20"], ["naveen.t", "2026-12-16 09:30"], ["venkat.s", "2026-12-16 11:00"]]],
      ["OBS-0451", 4, [["anil.r", "2026-12-17 18:00"], ["naveen.t", "2026-12-18 09:00"], ["ramesh.p", "2026-12-18 09:30"]]],
    ]) {
      const { id } = find(reference),
        [[maker, made], ...approvers] = steps;
      at(made);
      call(proposePenalty, maker, {}, { id }, "demo-penalty-" + reference);
      for (const [login, time] of approvers) {
        at(time);
        d.number("SDN", sdn);
        call(decidePenalty, login, { action: "approve" }, { id }, `demo-penalty-${reference}-${login}`);
      }
    }
    return 1;
  });
}
