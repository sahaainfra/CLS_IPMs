import { readFileSync } from "node:fs";
import { files } from "../../src/server/modules/core/files/service.js";
import { withPlant } from "../../src/server/modules/plant/service.js";
import {
  addBillFile,
  changeBill,
  createBill,
  submitBill,
} from "../../src/server/modules/plant/serviceBills.js";
import { store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { billType } from "../../src/shared/serviceBills.js";
import { visitKey } from "./serviceVisits.js";

// Three demo bills. The firms, the numbers and the tax are made up.
const key = (n) => "00000000-0000-4000-8000-00000000200" + n;
const at = (day, time) => "2026-12-" + day + "T" + time + ":00+05:30";
const half = (tax) => ({ cgstPaise: tax / 2, sgstPaise: tax / 2 });
const line = (project, tag, visit, more) => ({
  machineId: ["CLS", project, "machine", tag].join(":"),
  visitId: visitKey(visit),
  ...more,
});
const bills = [
  {
    maker: "ganesh.p",
    made: at(20, "10:00"),
    picture: "invoice-1",
    approvers: ["ramesh.p"],
    body: {
      projectId: "LVR-A",
      kind: "VISIT",
      firmName: "Deccan Pump Service",
      invoiceNo: "DPS/2241",
      invoiceDate: "2026-12-19",
      receivedOn: "2026-12-20",
      taxablePaise: 3050000,
      ...half(549000),
      totalPaise: 3599000,
      lines: [
        line("LVR-A", "CP-1", 1, {
          labourPaise: 1200000,
          partsPaise: 1850000,
          taxPaise: 549000,
        }),
      ],
    },
  },
  {
    maker: "prasad.n",
    made: at(21, "10:00"),
    picture: "invoice-2",
    reason: ["venkat.s", "Paid for the cylinder work done"],
    body: {
      projectId: "NH44-B",
      kind: "VISIT",
      firmName: "Highway Hydraulics",
      invoiceNo: "HH/118",
      invoiceDate: "2026-12-20",
      receivedOn: "2026-12-21",
      taxablePaise: 1800000,
      ...half(324000),
      totalPaise: 2124000,
      lines: [
        line("NH44-B", "EX-4", 2, { labourPaise: 1800000, taxPaise: 324000 }),
      ],
    },
  },
  {
    maker: "ganesh.p",
    made: at(20, "17:00"),
    picture: "voucher",
    approvers: ["ramesh.p", "lakshmi.v", "mahesh.r"],
    body: {
      projectId: "LVR-A",
      kind: "CASH",
      spentBy: "Anitha R",
      purpose: "Carrying the hose",
      invoiceDate: "2026-12-20",
      taxablePaise: 120000,
      totalPaise: 120000,
      lines: [line("LVR-A", "CP-1", 1, { travelPaise: 120000 })],
    },
  },
];
export function seedBills(deps, person) {
  const s = store(deps, person("ganesh.p"));
  for (const [i, b] of bills.entries()) {
    const id = key(i + 1);
    if (s.find("plant_service_bills", id)) continue;
    const when = withPlant({ ...deps, clock: () => Date.parse(b.made) }),
      maker = person(b.maker),
      { projectId } = b.body,
      name = "demo-service-bill-" + (i + 1);
    createBill(when, maker, { ...b.body, id });
    const picture = files(deps).generatedSitePhoto(
      maker,
      { projectId, name: b.picture + ".png" },
      readFileSync(new URL("./service-" + b.picture + ".png", import.meta.url)),
      name + "-file",
    );
    addBillFile(
      when,
      maker,
      id,
      { projectId, fileId: picture.id },
      name + "-file",
    );
    if (b.reason)
      changeBill(when, person(b.reason[0]), id, {
        projectId,
        version: s.find("plant_service_bills", id).version,
        pmReasons: [{ position: 0, reason: b.reason[1] }],
      });
    if (!b.approvers) continue;
    submitBill(when, maker, id, { projectId }, name);
    const flow = workflow(when);
    for (const who of b.approvers) {
      const a = person(who);
      flow.transition(
        a,
        flow.protocol(a, { docType: billType, docId: id }).taskId,
        "act",
        { action: "approve" },
        name + "-" + who,
      );
    }
  }
}
