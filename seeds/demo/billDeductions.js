// The safety penalty of the client as a deduction that is expected on RA-18 (ERP-135). It
// comes after Safety, because the penalty itself stands there.
import { files } from "../../src/server/modules/core/files/service.js";
import { recordClientDeduction } from "../../src/server/modules/bill/clientDeductions.js";
import { withBill } from "../../src/server/modules/bill/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { pdfPage } from "./engg.js";
const lake = "LVR-A",
  line = (y, size, text) => `BT /F1 ${size} Tf 60 ${y} Td (${text}) Tj ET\n`;
export function seedBillDeductions(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
  const deps = withBill({ db, config, clock: () => Date.parse("2026-12-12T17:00:00+05:30") }),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    penalty = s.one("SELECT id FROM hse_client_penalties WHERE company_id=? AND project_id=? AND reference='CSP-0001'", s.c, lake),
    bill = s.one("SELECT id FROM bill_bills WHERE company_id=? AND project_id=? AND reference='LVR-A/RA-18'", s.c, lake);
  if (!penalty || !bill || s.one("SELECT 1 FROM bill_client_deductions WHERE company_id=?", s.c)) return 0;
  const before = s.one("SELECT total_changes() n").n,
    actor = s.person("CLS:pavan.r");
  return atomic(db, () => {
    recordClientDeduction(
      deps,
      {
        actor,
        body: {
          projectId: lake,
          penaltyId: penalty.id,
          expectedBillId: bill.id,
          fileId: files(deps).generatedPdf(
            actor,
            { projectId: lake, name: "CSP-0001-notice.pdf", purpose: "OTHER" },
            pdfPage(
              line(760, 15, "Safety notice of 12 December") +
                line(734, 11, "CLS Infra - " + lake) +
                line(712, 10, "Demonstration paper. Invented figures."),
              595,
              842,
            ),
            "demo-paper-CSP-0001-notice",
          ).id,
        },
      },
      "demo-cld-1",
    );
    return s.one("SELECT total_changes() n").n - before;
  });
}
