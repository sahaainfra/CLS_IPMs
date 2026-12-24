import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import {
  importOpening,
  listOpening,
} from "../../src/server/modules/proc/openingOrders.js";
import {
  approveVendor,
  vendorByCode,
} from "../../src/server/modules/proc/vendors.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { openingType } from "../../src/shared/procurement.js";
// The approved vendor list: the categories each vendor supplies.
const approved = {
  CEM: ["GCA", "KCD", "NCT"],
  STL: ["DTT", "RSS"],
  AGG: ["SKA"],
  WPR: ["SRW"],
  BRG: ["ABJ"],
  HIR: ["KEH"],
  SRV: ["SVT"],
};
// Every quantity, rate and date here is invented demo data.
const tmt = "TMT Fe550D · Reinforcement";
const opening = [
  {
    projectId: "LVR-A",
    vendor: "DTT",
    wbs: "LVR-A.04.002",
    quantity: "2118.000",
    rate: "66950.00",
    orderedOn: "2026-04-06",
    open: "0",
    dueOn: "2026-11-30",
  },
  {
    projectId: "NH44-B",
    vendor: "RSS",
    wbs: "NH44-B.02",
    quantity: "161.000",
    rate: "61800.00",
    orderedOn: "2026-07-06",
    // The last lorry was due on 10 Dec and has not come.
    open: "12.000",
    dueOn: "2026-12-10",
  },
];
export function seedProcRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-14T05:00:00Z";
    const deps = withBudget(
        withProc({ db, config, clock: () => Date.parse(at) }),
      ),
      s = store(deps, { companyId: "CLS" }),
      person = (login) => s.person("CLS:" + login),
      f = workflow(deps);
    const count = () => s.one("SELECT total_changes() n").n,
      before = count();
    const [rajesh, lakshmi, mahesh] = ["rajesh.b", "lakshmi.v", "mahesh.r"].map(
      person,
    );
    const list = { s: store(deps, rajesh), actor: rajesh };
    for (const [category, codes] of Object.entries(approved))
      for (const code of codes)
        approveVendor(list, {
          vendorId: vendorByCode(s, code).id,
          category,
        });
    for (const { projectId, ...row } of opening) {
      if (listOpening(deps, rajesh, projectId).rows.length) continue;
      const item = s.one(
        "SELECT code FROM mdm_items WHERE company_id=? AND project_id=? AND name=?",
        s.c,
        projectId,
        tmt,
      );
      at = "2026-12-14T05:00:00Z";
      const answer = importOpening(
        deps,
        rajesh,
        {
          projectId,
          dryRun: false,
          rows: [{ ...row, item: item?.code, unit: "MT" }],
        },
        "demo-OPN-" + projectId,
      );
      for (const [who, time] of [
        [lakshmi, "05:30:00"],
        [mahesh, "09:00:00"],
      ]) {
        at = "2026-12-15T" + time + "Z";
        const { taskId } = f.protocol(who, {
          docType: openingType,
          docId: answer.orders[0].id,
        });
        f.transition(
          who,
          taskId,
          "act",
          { action: "approve", comment: "Checked with the order" },
          "demo-OPN-" + projectId + "-" + who.userId,
        );
      }
    }
    return count() - before;
  });
}
