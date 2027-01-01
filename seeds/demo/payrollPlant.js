import { loadConfig } from "../../src/server/platform/config/index.js";
import { postWaiting } from "../../src/server/modules/fin/engine.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { scheduledPayrollPlant } from "../../src/server/modules/fin/payrollPlant.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
// What the server does each minute, once for the demo: the employer share of every
// approved payroll register of a month that has ended, and the concrete that pier
// P7 received, at the November cost of its plant.
export function seedPayrollPlant(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const at = Date.parse("2026-12-18T06:00:00Z"),
      deps = withFinance({ db, config, clock: () => at }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_payroll_shares WHERE company_id=? LIMIT 1", s.c))
      return 0;
    scheduledPayrollPlant(deps);
    postWaiting(deps, { companyId: "CLS", userId: "system" });
    return count() - before;
  });
}
