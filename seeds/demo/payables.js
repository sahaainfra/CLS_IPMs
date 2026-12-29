import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import { withMdm } from "../../src/server/modules/mdm/service.js";
import { withPlant } from "../../src/server/modules/plant/index.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import {
  askBill,
  createBill,
  submitBill,
} from "../../src/server/modules/fin/ap.js";
import { postWaiting } from "../../src/server/modules/fin/engine.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { billEntity } from "../../src/shared/payables.js";
// Supplier bills of the demo on 18 Dec 2026, on the receipts, the hire
// agreement and the service order that the steps before made. Naveen K enters
// them, Lakshmi V asks and approves, Suresh B approves. Everything goes through
// the services, once.
const picture = readFileSync(new URL("./challan.png", import.meta.url));
export function seedPayables(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-18T05:20:00Z";
    const deps = [
        withFinance,
        withPlant,
        withMdm,
        withBudget,
        withProc,
        withInv,
      ].reduceRight((d, add) => add(d), {
        db,
        config,
        clock: () => Date.parse(at),
      }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_ap_bills WHERE company_id=? LIMIT 1", s.c))
      return 0;
    const naveen = person("naveen.k"),
      lakshmi = person("lakshmi.v"),
      receipt = (no) =>
        s.one(
          "SELECT l.*,o.gst_code FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id JOIN proc_order_lines o ON o.id=l.order_line_id WHERE d.company_id=? AND d.reference=? AND l.deleted_at IS NULL",
          s.c,
          no,
        );
    // The bill, its photo and its approval, as a person does it.
    function enter(key, body, send = true) {
      const b = createBill(deps, naveen, body, "demo-" + key),
        service = files(deps),
        f = service.generatedSitePhoto(
          naveen,
          { projectId: body.projectId, name: "invoice.png", purpose: "OTHER" },
          picture,
          "demo-photo-" + key,
        );
      service.attach(
        naveen,
        {
          entityType: billEntity,
          entityId: b.id,
          fileId: f.id,
          kind: "PROOF",
          caption: body.invoiceNo,
          purpose: "OTHER",
        },
        "demo-attach-" + key,
      );
      return send ? submitBill(deps, naveen, b.id, "demo-send-" + key) : b;
    }
    const material = (key, no, invoiceNo, invoiceDate) => {
      const l = receipt(no);
      return enter(key, {
        projectId: "LVR-A",
        kind: "GOODS",
        supplier: "SKA",
        invoiceNo,
        invoiceDate,
        receivedOn: "2026-12-16",
        lines: [
          {
            grnLineId: l.id,
            quantityMilli: l.accepted_milli,
            ratePaise: l.rate_paise,
            gstCode: l.gst_code,
          },
        ],
        totalPaise: Math.round(l.value_paise * 1.18),
      });
    };
    // Approved by both and in the books.
    const paid = material("SKA-1", "GRN-0001", "SKA/INV/118", "2026-12-06");
    for (const [who, time] of [
      ["lakshmi.v", "2026-12-18T05:30:00Z"],
      ["suresh.b", "2026-12-18T05:40:00Z"],
    ]) {
      at = time;
      const f = workflow(deps),
        { taskId } = f.protocol(person(who), {
          docType: paid.docType,
          docId: paid.id,
        });
      f.transition(
        person(who),
        taskId,
        "act",
        { action: "approve", comment: "Checked" },
        "demo-payable-" + who,
      );
    }
    // Matched, and waits for its approval.
    material("SKA-2", "GRN-0002", "SKA/INV/124", "2026-12-13");
    // The piling rig of the bridge: ten days billed, two on the machine log.
    const hire = s.one(
        "SELECT * FROM plant_actions WHERE company_id=? AND project_id='NH44-B' AND kind='hire-agreements' AND day='2026-12-01' AND deleted_at IS NULL",
        s.c,
      ),
      rig = enter("KEH", {
        projectId: "NH44-B",
        kind: "HIRE",
        supplier: "KEH",
        invoiceNo: "KEH/0412",
        invoiceDate: "2026-12-17",
        lines: [
          {
            agreementId: hire.id,
            month: "2026-12",
            quantityMilli: 10000,
            ratePaise: 1020000,
            gstCode: "GST18",
            wbsCode: "NH44-B.04.001",
          },
        ],
        totalPaise: 12036000,
      });
    askBill(deps, lakshmi, rig.id, {}, "demo-ask-KEH");
    // A service that the Project Manager has not confirmed.
    const service = s.one(
      "SELECT l.* FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE l.company_id=? AND o.reference='SO-0009'",
      s.c,
    );
    enter("SVT", {
      projectId: "NH44-B",
      kind: "SERVICE",
      supplier: "SVT",
      invoiceNo: "SVT/2026/31",
      invoiceDate: "2026-12-16",
      tdsCode: "194J-TECH",
      lines: [
        {
          orderLineId: service.id,
          quantityMilli: 1000,
          ratePaise: service.rate_paise,
          gstCode: service.gst_code,
        },
      ],
      totalPaise: Math.round(service.rate_paise * 1.18),
    });
    // Two bills of one amount and one day: the second may be the first again.
    for (const invoiceNo of ["SRW/0211", "SRW/0212"])
      enter(invoiceNo, {
        projectId: "LVR-A",
        kind: "DIRECT",
        supplier: "SRW",
        invoiceNo,
        invoiceDate: "2026-12-15",
        expenseHead: "SITE",
        place: "PROJECT",
        lines: [
          {
            description: "Waterproof covers for the site store",
            costCode: "SOH-EST",
            wbsCode: "LVR-A.01",
            amountPaise: 13600000,
            gstCode: "GST5",
          },
        ],
        totalPaise: 14280000,
      });
    at = "2026-12-18T05:50:00Z";
    postWaiting(deps, { companyId: "CLS", userId: "system" });
    return count() - before;
  });
}
