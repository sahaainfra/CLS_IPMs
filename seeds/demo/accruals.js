import { loadConfig } from "../../src/server/platform/config/index.js";
import {
  confirmAccruals,
  runAccruals,
} from "../../src/server/modules/fin/accruals.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
// The accruals of November 2026 of both projects: Naveen K runs them, Lakshmi V
// confirms them. Every line comes from a paper of the demo. The entries count on
// 30 November and are taken back on 1 December.
const month = "2026-11";
export function seedAccruals(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-18T06:30:00Z";
    const deps = withFinance({ db, config, clock: () => Date.parse(at) }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_accrual_runs WHERE company_id=? LIMIT 1", s.c))
      return 0;
    for (const projectId of ["LVR-A", "NH44-B"]) {
      const { totalPaise } = runAccruals(deps, person("naveen.k"), {
        projectId,
        month,
      });
      at = "2026-12-18T06:40:00Z";
      confirmAccruals(deps, person("lakshmi.v"), {
        projectId,
        month,
        totalPaise,
      });
    }
    return count() - before;
  });
}
