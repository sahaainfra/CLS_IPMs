// BTC-0001: Lakeview is paid by the items of its BOQ in all three parts. It is decided
// before the first bill of the ERP, through the same paper as any other change, with the
// client's agreement attached. NH-44 keeps its one part of stage payment.
import { files } from "../../src/server/modules/core/files/service.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withBill } from "../../src/server/modules/bill/index.js";
import { putPartTypes } from "../../src/server/modules/bill/partTypes.js";
import { billingTypes } from "../../src/server/modules/bill/types/index.js";
import { typeChangeType } from "../../src/shared/billTypes.js";
import { pdfPage } from "./engg.js";
const projectId = "LVR-A";
function demoDeps(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
  const time = { now: 0 },
    deps = withBill({ db, config, clock: () => time.now }),
    s = store(deps, { companyId: "CLS", userId: "seed" });
  return { deps, s, at: (day) => (time.now = Date.parse(day.replace(" ", "T") + ":00+05:30")), who: (login) => s.person("CLS:" + login) };
}
export function seedBillingTypes(db, config) {
  const { deps, s, at, who } = demoDeps(db, config),
    contract = s.one("SELECT id FROM proj_contracts WHERE company_id=? AND project_id=? AND approval='APPROVED'", s.c, projectId);
  // A demo that has its bills already keeps the types that they followed.
  if (!contract || ["bill_type_changes", "bill_bills"].some((t) => s.one(`SELECT 1 FROM ${t} WHERE company_id=?`, s.c))) return 0;
  const start = s.one("SELECT total_changes() n").n,
    parts = s.all(
      "SELECT id,basis FROM proj_payment_parts WHERE company_id=? AND project_id=? AND basis<>'BOQ item rate' AND deleted_at IS NULL ORDER BY ordinal",
      s.c,
      projectId,
    );
  // A demo whose terms were changed by hand keeps them.
  if (parts.length !== 2) return 0;
  return atomic(db, () => {
    at("2026-12-04 11:00");
    const line = (y, size, text) => `BT /F1 ${size} Tf 60 ${y} Td (${text}) Tj ET\n`,
      maker = who("harish.n"),
      fileId = files(deps).generatedPdf(
        maker,
        { projectId, name: "LDL-agreement-billing-type.pdf", purpose: "OTHER" },
        pdfPage(
          line(760, 15, "Agreement: billing by BOQ item rate") +
            line(734, 11, "LDL to CLS Infra, contract LDL/CIV/2024/11") +
            line(712, 11, "Civil and structure, and External development: paid by measured BOQ items") +
            line(690, 10, "Demonstration paper. Invented figures."),
          595,
          842,
        ),
        "demo-billing-type-letter",
      ).id,
      view = putPartTypes(
        deps,
        {
          actor: maker,
          params: { id: contract.id },
          body: {
            changes: parts.map((p) => ({ partId: p.id, type: "BOQ" })),
            reason: "Lakeview is billed by its BOQ items in every part; the stages stay as the progress plan",
            fileId,
          },
        },
        "demo-BTC-0001",
      ),
      flow = workflow(deps);
    for (const [login, time] of [["ramesh.p", "2026-12-04 15:20"], ["mahesh.r", "2026-12-04 17:45"]]) {
      at(time);
      const { taskId } = flow.protocol(who(login), { docType: typeChangeType, docId: view.changes[0].id });
      flow.transition(who(login), taskId, "act", { action: "approve" }, "demo-BTC-0001-" + login);
    }
    return s.one("SELECT total_changes() n").n - start;
  });
}
// A billing type that has demo rows of its own adds them here, after the bills.
export const seedTypeRows = (db, config) =>
  billingTypes().reduce((n, t) => n + t.seedDemo(demoDeps(db, config)), 0);
