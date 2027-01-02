// The client's side on 18 Dec 2026 (ERP-138): the main LT panel that RA-17 put off until its
// testing, and the letter about the short payment of SPS-13, as the run of the day writes it.
import { withBill } from "../../src/server/modules/bill/index.js";
import { carryEarlierLine } from "../../src/server/modules/bill/provision.js";
import { scheduledReminders } from "../../src/server/modules/bill/reminders.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
const lake = "LVR-A";
export function seedBillCertification(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
  const deps = withBill({ db, config, clock: () => Date.parse("2026-12-18T09:00:00+05:30") }),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    certificate = s.one("SELECT c.id FROM bill_certifications c JOIN bill_bills b ON b.id=c.bill_id WHERE c.company_id=? AND b.reference='LVR-A/RA-17' AND c.source='EARLIER' AND c.deleted_at IS NULL", s.c);
  if (!certificate || s.one("SELECT 1 FROM bill_carried_lines WHERE company_id=?", s.c)) return 0;
  const before = s.one("SELECT total_changes() n").n;
  return atomic(db, () => {
    carryEarlierLine(deps, {
      actor: s.person("CLS:pavan.r"),
      body: {
        projectId: lake,
        certificationId: certificate.id,
        code: "E-4.05",
        description: "Main LT panel",
        partId: s.one("SELECT id FROM proj_payment_parts WHERE company_id=? AND project_id=? AND name='Lifts and E&M' AND deleted_at IS NULL", s.c, lake)?.id,
      },
    });
    scheduledReminders(deps);
    return s.one("SELECT total_changes() n").n - before;
  });
}
