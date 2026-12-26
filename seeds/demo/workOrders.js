import { withCtr } from "../../src/server/modules/ctr/index.js";
import { store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { saveOrder } from "../../src/server/modules/ctr/workOrders.js";
import { submitOrder } from "../../src/server/modules/ctr/workApproval.js";

export function seedWorkOrders(db, config) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  let day = 15;
  const deps = withCtr({
    db,
    config,
    clock: () => Date.parse("2026-12-" + day + "T06:30:00Z"),
  });
  const s = store(deps, { companyId: "CLS", userId: "seed" });
  if (
    s.one(
      "SELECT id FROM ctr_work_orders WHERE company_id=? AND source<>'OPENING'",
      s.c,
    )
  )
    return;
  const c = s.one(
    "SELECT id FROM proc_comparisons WHERE company_id=? AND reference='CS-0024' AND state='APPROVED'",
    s.c,
  );
  if (!c) return;
  const a = s.person("CLS:anand.k");
  const order = saveOrder(
    deps,
    a,
    {
      projectId: "NH44-B",
      type: "LUMP_SUM",
      startsOn: "2027-01-05",
      endsOn: "2027-09-30",
      terms: { advanceBp: 1000, guarantee: "Bank guarantee" },
      termsReason: "Mobilisation against a bank guarantee",
      machines: [
        { name: "50 t crane on request", ratePaise: 1800000, unit: "day" },
      ],
    },
    "order-demo-5",
    c.id,
  );
  submitOrder(deps, a, order.id, "order-demo-submit");
  const flow = workflow(deps);
  for (const [login, n] of [
    ["anil.m", 15],
    ["rajesh.b", 15],
    ["venkat.s", 16],
    ["lakshmi.v", 17],
  ]) {
    day = n;
    const user = s.person("CLS:" + login),
      p = flow.protocol(user, { docType: "CTR_WO", docId: order.id });
    flow.transition(
      user,
      p.taskId,
      "act",
      { action: "approve", comment: "Checked the order and terms" },
      "order-demo-" + login,
    );
  }
  day = 18;
  const f = s.one(
    "SELECT id FROM ctr_subcontractors WHERE company_id=? AND reference='SCR-0001'",
    s.c,
  );
  saveOrder(
    deps,
    s.person("CLS:pavan.r"),
    {
      projectId: "LVR-A",
      subcontractorId: f.id,
      type: "LABOUR_RATE",
      title: "Chasing and making good for conduits in RCC walls",
      reason: "Negotiated labour for conduit work",
      items: [
        {
          description: "Chasing and making good for conduits in RCC walls",
          wbsCode: "LVR-A.06.003",
          unit: "m",
          quantityMilli: 1600000,
          ratePaise: 15000,
          notInBoq: true,
          internalReason: "Internal work for conduits",
        },
      ],
    },
    "order-demo-6",
  );
}
