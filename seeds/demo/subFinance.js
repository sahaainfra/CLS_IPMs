import { atomic, store } from "../../src/server/modules/updates/store.js";
import { seedBills } from "./subBills.js";
import { draft, sad, rtr } from "../../src/server/modules/ctr/financePapers.js";
import {
  bgTable,
  partsTable,
  scope,
} from "../../src/server/modules/ctr/financeLedger.js";
export function seedFinance(deps) {
  if (!deps.config.demo || !["development", "test"].includes(deps.config.mode))
    throw Error("Demo seeding disabled");
  return atomic(deps.db, () => {
    const d = { ...deps, clock: () => Date.parse("2026-12-18T06:30:00Z") },
      s = store(d, { companyId: "CLS" }),
      changes = () => s.one("SELECT total_changes() n").n,
      before = changes();
    seedBills(d);
    const qs = s.person("CLS:mounika.s"),
      finance = s.person("CLS:lakshmi.v");
    for (const [ref, last, bank] of [
      ["WOP-0001", "4471", "State Bank of India"],
      ["WOP-0002", "7720", "Canara Bank"],
    ]) {
      const g = scope(d, finance, sad.view, ref),
        { o } = g;
      if (
        !s.one(
          "SELECT id FROM ctr_sub_guarantees WHERE work_order_id=? AND last_four=?",
          o.id,
          last,
        )
      ) {
        g.s.save(bgTable, {
          project_id: o.project_id,
          work_order_id: o.id,
          purpose: "ADVANCE",
          bank,
          last_four: last,
          amount_paise: o.advance_paid_paise,
          valid_to: o.guarantee_to,
          checked_by: finance.userId,
          checked_on: "2026-12-01",
        });
        g.s.save("ctr_work_orders", { guarantee_no: "•••• " + last }, o);
      }
    }
    const g = scope(d, qs, rtr.make, "WOP-0003");
    const part =
      s.one("SELECT id FROM ctr_defect_parts WHERE work_order_id=?", g.o.id)
        ?.id ||
      g.s.save(partsTable, {
        project_id: g.projectId,
        work_order_id: g.o.id,
        part: "Work order",
        share_bp: 10000,
        months: 6,
        basis: "Completion certificate",
        certificate: g.o.closed_on,
        start_on: g.o.closed_on,
        end_on: g.o.retention_due_on,
      });
    if (
      !s.one(
        "SELECT id FROM ctr_retention_releases WHERE reference='RTR-0001' AND company_id=?",
        s.c,
      )
    )
      draft(
        g,
        rtr,
        { amountPaise: 11240000, partId: part },
        "seed-rtr",
        "RTR-0001",
      );
    if (
      !s.one(
        "SELECT id FROM ctr_advances WHERE reference='SAD-0001' AND company_id=?",
        s.c,
      )
    )
      draft(
        scope(d, qs, sad.make, "WO-0005"),
        sad,
        { amountPaise: 82800000 },
        "seed-sad",
        "SAD-0001",
      );
    return changes() - before;
  });
}
