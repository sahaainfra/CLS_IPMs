import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import {
  createVoucher,
  submitVoucher,
} from "../../src/server/modules/fin/books/vouchers.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { voucherEntity, voucherType } from "../../src/shared/finBooks.js";
// The manual voucher of the demo: Ramya K enters the electricity bill of the
// Lakeview site office for November with the photo of the bill, Lakshmi V and
// Suresh B approve it. It runs once, through the services.
const picture = readFileSync(new URL("./challan.png", import.meta.url));
export function seedBooks(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-18T05:55:00Z";
    const deps = withFinance({ db, config, clock: () => Date.parse(at) }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_vouchers WHERE company_id=? LIMIT 1", s.c))
      return 0;
    const ramya = person("ramya.k"),
      service = files(deps),
      v = createVoucher(
        deps,
        ramya,
        {
          projectId: "LVR-A",
          day: "2026-12-16",
          reason: "ACCRUAL",
          narration:
            "Accrual of the November electricity bill of the Lakeview site office",
          lines: [
            {
              account: "560004",
              debitPaise: 18642000,
              wbs: "LVR-A.01",
              costCode: "SOH-UTIL",
            },
            { account: "240013", creditPaise: 18642000 },
          ],
        },
        "demo-voucher-electricity",
      ),
      photo = service.generatedSitePhoto(
        ramya,
        {
          projectId: "LVR-A",
          name: "electricity-november.png",
          purpose: "OTHER",
        },
        picture,
        "demo-voucher-photo",
      );
    service.attach(
      ramya,
      {
        entityType: voucherEntity,
        entityId: v.id,
        fileId: photo.id,
        kind: "PROOF",
        caption: "TSSPDCL bill, site office and camps meter, November",
        purpose: "OTHER",
      },
      "demo-voucher-attach",
    );
    submitVoucher(deps, ramya, v.id, "demo-voucher-send");
    for (const [who, time] of [
      ["lakshmi.v", "2026-12-18T06:05:00Z"],
      ["suresh.b", "2026-12-18T06:20:00Z"],
    ]) {
      at = time;
      const f = workflow(deps),
        { taskId } = f.protocol(person(who), {
          docType: voucherType,
          docId: v.id,
        });
      f.transition(
        person(who),
        taskId,
        "act",
        { action: "approve", comment: "Checked with the bill" },
        "demo-voucher-" + who,
      );
    }
    return count() - before;
  });
}
