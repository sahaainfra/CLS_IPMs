// The price indices of both projects, and the statements behind the two price variation bills
// that are on paper already (ERP-136): ESC-04 waits for December, PA-15 is complete. The
// indices are invented and carry that in their names.
import { withBill } from "../../src/server/modules/bill/index.js";
import { passIndex, putIndex, saveStatement } from "../../src/server/modules/bill/priceVariation.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  // project, index, month, value in thousandths
  values = [
    [lake, "Steel, demo index", "2025-03", 140000],
    [lake, "Steel, demo index", "2026-10", 146300],
    [lake, "Steel, demo index", "2026-11", 147100],
    [lake, "Cement, demo index", "2025-03", 125000],
    [lake, "Cement, demo index", "2026-10", 128500],
    [lake, "Cement, demo index", "2026-11", 128900],
    [bridge, "Steel for bridges, demo index", "2025-05", 167700],
    [bridge, "Steel for bridges, demo index", "2026-11", 173740],
    [bridge, "Labour, demo index", "2025-05", 167700],
    [bridge, "Labour, demo index", "2026-11", 171720],
  ];
export function seedBillPrice(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
  const deps = withBill({ db, config, clock: () => Date.parse("2026-12-15T17:30:00+05:30") }),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    bill = (reference) => s.one("SELECT id FROM bill_bills WHERE company_id=? AND reference=?", s.c, reference)?.id,
    drafts = [
      [lake, bill("LVR-A/ESC-04")],
      [bridge, bill("NH44-B/PA-15")],
    ];
  if (drafts.some(([, id]) => !id) || s.one("SELECT 1 FROM bill_escalation_statements WHERE company_id=?", s.c)) return 0;
  const before = s.one("SELECT total_changes() n").n,
    surveyor = { [lake]: s.person("CLS:pavan.r"), [bridge]: s.person("CLS:mounika.s") },
    manager = s.person("CLS:harish.n");
  return atomic(db, () => {
    for (const [projectId, name, month, valueMilli] of values) {
      const { id } = putIndex(deps, { actor: surveyor[projectId], body: { projectId, name, month, valueMilli, source: "Demonstration paper, invented figures" } });
      passIndex(deps, { actor: manager, params: { id }, body: { projectId } });
    }
    for (const [projectId, billId] of drafts) saveStatement(deps, { actor: surveyor[projectId], body: { projectId, billId } });
    return s.one("SELECT total_changes() n").n - before;
  });
}
