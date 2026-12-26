import { withCtr } from "../../src/server/modules/ctr/index.js";
import { store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import {
  amend,
  submitChange,
} from "../../src/server/modules/ctr/amendments.js";
export function seedWoRevision(db, config) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  let day = 16;
  const deps = withCtr({
    db,
    config,
    clock: () => Date.parse("2026-12-" + day + "T06:30:00Z"),
  });
  const s = store(deps, { companyId: "CLS", userId: "seed" });
  const order = s.one(
    "SELECT * FROM ctr_work_orders WHERE company_id=? AND reference='WOP-0002'",
    s.c,
  );
  if (
    !order ||
    s.one("SELECT id FROM ctr_wo_revisions WHERE work_order_id=?", order.id)
  )
    return;
  const rock = s.one(
    "SELECT id FROM ctr_work_order_items WHERE work_order_id=? AND quantity_milli=160000 AND rate_paise=720000",
    order.id,
  );
  if (!rock) return;
  const maker = s.person("CLS:anand.k");
  const proposal = amend(
    deps,
    maker,
    order.id,
    {
      reason:
        "Rock at 14 m at P3 to P5 (BCR-0004); the same strata expected at P7 to P10",
      items: [{ id: rock.id, quantityMilli: 280000 }],
    },
    "demo-wo-revision",
  );
  submitChange(deps, maker, order.id, "demo-wo-revision-send");
  const flow = workflow(deps);
  for (const [login, n] of [
    ["anil.m", 16],
    ["rajesh.b", 16],
    ["venkat.s", 17],
  ]) {
    day = n;
    const actor = s.person("CLS:" + login),
      protocol = flow.protocol(actor, {
        docType: proposal.docType,
        docId: proposal.id,
      });
    flow.transition(
      actor,
      protocol.taskId,
      "act",
      { action: "approve", comment: "Verified hard rock quantity and budget" },
      "demo-wo-revision-" + login,
    );
  }
}
