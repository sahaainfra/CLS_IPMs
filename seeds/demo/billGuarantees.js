// The bank of the performance guarantees (ERP-140). Step 11 has them without a bank; the
// other guarantees come with the bills (bill.js).
import { withBill } from "../../src/server/modules/bill/index.js";
import { completeGuarantee } from "../../src/server/modules/bill/guarantees.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
export function seedBillGuarantees(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
  const deps = withBill({ db, config, clock: () => Date.parse("2026-12-12T17:30:00+05:30") }),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    actor = s.person("CLS:harish.n"),
    open = s.all("SELECT id,version FROM proj_guarantees WHERE company_id=? AND kind='PERFORMANCE' AND bank IS NULL AND deleted_at IS NULL", s.c),
    before = s.one("SELECT total_changes() n").n;
  return atomic(db, () => {
    for (const { id, version } of open) completeGuarantee(deps, { actor, params: { id }, body: { version, bank: "SBI" } }, "demo-guarantee-" + id);
    return s.one("SELECT total_changes() n").n - before;
  });
}
