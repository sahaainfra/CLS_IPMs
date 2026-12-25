import { recordSiteDay } from "../../src/server/modules/ctr/siteRecords.js";
import { runRatings, history } from "../../src/server/modules/ctr/ratings.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import {
  importOpening,
  listOpening,
} from "../../src/server/modules/ctr/openingOrders.js";
import { enterApproved } from "../../src/server/modules/ctr/subcontractors.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { openingType } from "../../src/shared/subcontracts.js";
// Every firm, figure, registration and date here is invented demo data.
const firms = [
  [
    "LVR-A",
    {
      partner: "BHC",
      constitution: "FIRM",
      trades: ["RCC labour", "Reinforcement"],
      city: "Hyderabad",
      state: "Telangana",
      gstState: "Telangana",
      gstin: "36DEMOA0007A1Z1",
      pan: "DEMOF0007A",
      msmeCategory: "SMALL",
      licenceTo: "2027-03-31",
      policyTo: "2027-04-30",
      approvedOn: "2025-04-10",
    },
  ],
  [
    "NH44-B",
    {
      partner: "PILING",
      constitution: "COMPANY",
      trades: ["Bored piles"],
      city: "Kurnool",
      state: "Andhra Pradesh",
      gstState: "Andhra Pradesh",
      gstin: "37DEMOB0008A1Z1",
      pan: "DEMOC0008B",
      approvedOn: "2025-04-15",
    },
  ],
  [
    "NH44-B",
    {
      partner: "SGE",
      constitution: "INDIVIDUAL",
      trades: ["Earthwork", "Roads"],
      city: "Kurnool",
      state: "Andhra Pradesh",
      gstState: "Andhra Pradesh",
      gstin: "37DEMOB0005A1Z1",
      pan: "DEMOP0005B",
      approvedOn: "2025-04-15",
    },
  ],
];
const orders = {
  "LVR-A": [
    {
      subcontractor: "BHC",
      orderNo: "WO-0001",
      orderedOn: "2025-05-01",
      type: "Labour rate",
      endsOn: "2027-06-30",
      description:
        "Cutting, bending and fixing TMT in slabs and beams (steel free issue)",
      wbs: "LVR-A.04.002",
      unit: "MT",
      quantity: "2140.000",
      rate: "6200.00",
      certified: "1604.500",
      lastBillNo: "RA 17",
      lastBillOn: "2026-11-30",
      retention: "5",
      retentionHeld: "790975.00",
      advancePaid: "2109680.00",
      advancePaidOn: "2025-05-02",
      advanceRecovered: "1581950.00",
      recovery: "10",
      guaranteeTo: "2027-03-31",
      freeItem: "TMT Fe550D · Reinforcement",
      issued: "1652.000",
      accounted: "1652.000",
      allowance: "3",
      markup: "10",
    },
    {
      subcontractor: "BHC",
      orderNo: "WO-0001",
      orderedOn: "2025-05-01",
      type: "Labour rate",
      description:
        "Placing, vibrating and curing RCC M30 in slabs and beams (concrete from our plant)",
      wbs: "LVR-A.03.004",
      unit: "m³",
      quantity: "18640.000",
      rate: "420.00",
      certified: "13980.000",
    },
  ],
  "NH44-B": [
    {
      subcontractor: "PILING",
      orderNo: "WO-0002",
      orderedOn: "2025-08-01",
      type: "Item rate",
      endsOn: "2027-03-31",
      description:
        "Boring for piles 1200 mm in all soils, rock up to 2 m, with own rig, liner and bentonite",
      wbs: "NH44-B.03.002",
      unit: "m",
      quantity: "2380.000",
      rate: "4850.00",
      certified: "1820.000",
      lastBillNo: "RA 11",
      lastBillOn: "2026-11-30",
      retention: "5",
      retentionHeld: "547085.00",
      advancePaid: "1455400.00",
      advanceRecovered: "1094170.00",
      recovery: "10",
      guaranteeTo: "2027-02-28",
    },
    {
      subcontractor: "PILING",
      orderNo: "WO-0002",
      orderedOn: "2025-08-01",
      type: "Item rate",
      description: "Extra for boring in hard rock beyond 2 m",
      wbs: "NH44-B.03.002",
      unit: "m",
      quantity: "160.000",
      rate: "7200.00",
      certified: "96.000",
    },
    {
      subcontractor: "PILING",
      orderNo: "WO-0002",
      orderedOn: "2025-08-01",
      type: "Item rate",
      description:
        "Lowering the cage and concreting by tremie (cage and concrete by us)",
      wbs: "NH44-B.03.002",
      unit: "m³",
      quantity: "2860.000",
      rate: "650.00",
      certified: "2190.000",
    },
    {
      subcontractor: "SGE",
      orderNo: "WO-0003",
      orderedOn: "2025-08-01",
      type: "Item rate",
      endsOn: "2026-06-30",
      description: "Site clearance and approach road",
      lastBillNo: "Final",
      lastBillOn: "2026-06-30",
      retentionHeld: "112400.00",
      retentionDueOn: "2026-12-31",
      status: "Closed",
    },
  ],
};
export function seedCtrRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-14T04:30:00Z";
    const deps = withCtr({ db, config, clock: () => Date.parse(at) }),
      s = store(deps, { companyId: "CLS" }),
      person = (login) => s.person("CLS:" + login),
      f = workflow(deps);
    const count = () => s.one("SELECT total_changes() n").n,
      before = count(),
      maker = person("rajesh.b");
    for (const [projectId, firm] of firms)
      enterApproved(
        { deps, actor: maker, s: store(deps, maker), projectId },
        { panSeen: true, gstStatus: "REGISTERED", ...firm },
        "demo-SCR-" + firm.partner,
      );
    for (const [projectId, rows] of Object.entries(orders)) {
      at = "2026-12-14T05:30:00Z";
      if (listOpening(deps, maker, projectId).rows.length) continue;
      const { documents } = importOpening(
        deps,
        maker,
        { projectId, rows, dryRun: false },
        "demo-WOP-" + projectId,
      );
      for (const [login, time, comment] of [
        ["anil.m", "14T09:15:00", "Agrees with the last RA bill"],
        ["lakshmi.v", "15T05:45:00", "Retention and advance checked"],
        ["mahesh.r", "15T10:20:00", "Approved"],
      ])
        for (const doc of documents) {
          at = "2026-12-" + time + "Z";
          const who = person(login),
            { taskId } = f.protocol(who, {
              docType: openingType,
              docId: doc.id,
            });
          f.transition(
            who,
            taskId,
            "act",
            { action: "approve", comment },
            "demo-" + doc.reference + "-" + login,
          );
        }
    }
    for (const [projectId, reference, progress, quality, safety] of [
      ["LVR-A", "WOP-0001", 72, 85, 90],
      ["NH44-B", "WOP-0002", 80, 100, 95],
    ]) {
      const subcontractorId = s.one(
        "SELECT subcontractor_id FROM ctr_work_orders WHERE company_id=? AND project_id=? AND reference=?",
        s.c,
        projectId,
        reference,
      )?.subcontractor_id;
      if (subcontractorId)
        recordSiteDay(
          store(deps, maker),
          projectId,
          subcontractorId,
          "2026-12-17",
          projectId === "LVR-A"
            ? { actual: 58, committed: 80, openNcrs: ["Beam B14"] }
            : { actual: 22, committed: 24, openNcrs: [] },
        );
      if (
        subcontractorId &&
        !history(s, projectId, subcontractorId).some(
          (r) => r.period === "2026-11",
        )
      )
        runRatings(deps, person("anil.m"), {
          projectId,
          period: "2026-11",
          entries: [
            { subcontractorId, progress, quality, safety, compliance: 100 },
          ],
        });
    }
    return count() - before;
  });
}
