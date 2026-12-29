import { seedDashboard } from "./ctrDashboard.js";
import { seedNotes } from "./subNotes.js";
import { seedLabour } from "./subLabour.js";
import { seedClosure } from "./subClosure.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import {
  scope,
  submit,
  writeLines,
} from "../../src/server/modules/ctr/subBills.js";
import { calculate } from "../../src/server/modules/ctr/billFigures.js";

// Extend the optional historical scenario without changing the opening-only seed.
export function seedBills(deps) {
  const { db, config } = deps;
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const base = store(deps, { companyId: "CLS" }),
      count = () => base.one("SELECT total_changes() n").n,
      before = count();
    seedDashboard(deps);
    seedNotes(deps);
    seedLabour(deps);
    seedClosure(deps);
    for (const lake of [true, false]) {
      let day = lake ? 18 : 15;
      const d = withCtr({
        ...deps,
        clock: () => Date.parse("2026-12-" + day + "T06:30:00Z"),
      });
      const actor = (login) => base.person("CLS:" + login);
      const qs = actor(lake ? "pavan.r" : "mounika.s");
      const ref = lake ? "SRA-0001" : "SRA-0002",
        g = scope(d, qs, ref),
        { s, bill: b } = g;
      if (b.bill_json) continue;
      const lineIds = s
        .all(
          "SELECT l.id FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE m.reference=? AND m.company_id=? AND l.deleted_at IS NULL ORDER BY l.position",
          lake ? "JMS-0001" : "JMS-0002",
          s.c,
        )
        .map((x) => x.id);
      if (lake) {
        const smr = s.one(
          "SELECT * FROM ctr_material_accounts WHERE bill_id=? AND reference='SMR-0001'",
          b.id,
        );
        const material = s.one(
          `SELECT f.id,l.rate_paise FROM ctr_wo_free_issue f JOIN bud_lines l ON l.item_id=f.item_id AND l.project_id=f.project_id
 JOIN bud_documents d ON d.id=l.budget_id AND d.state='APPROVED' JOIN ctr_work_order_items i ON i.wbs_code=l.wbs_code AND i.work_order_id=f.work_order_id
 WHERE f.work_order_id=? AND f.unit=l.unit AND f.deleted_at IS NULL`,
          g.o.id,
        );
        if (
          smr &&
          material &&
          !s.one(
            "SELECT id FROM ctr_material_account_lines WHERE account_id=?",
            smr.id,
          )
        ) {
          s.save("ctr_material_account_lines", {
            project_id: g.projectId,
            account_id: smr.id,
            free_issue_id: material.id,
            excess_milli: 638,
            rate_paise: material.rate_paise,
            recovery_paise: smr.recovery_paise,
          });
        }
      }
      const input = {
        kind: "RA",
        lineIds,
        billedOn: b.billed_on,
        invoice: {
          number: b.invoice_no,
          date: b.billed_on,
          taxable: b.gross_paise,
          cgst: lake ? 2923650 : 10621800,
          sgst: lake ? 2923650 : 10621800,
        },
      };
      // Historical certificates precede the automatic full-recovery threshold.
      const f = calculate(g, input, true);
      if (f.net !== b.net_paise || f.gross !== b.gross_paise)
        throw Error(
          "Check historical bill " + ref + " " + JSON.stringify(f.rows),
        );
      s.save(
        "ctr_bills",
        {
          state: "DRAFT",
          approved_on: null,
          due_on: null,
          bill_json: JSON.stringify(f),
          invoice_on: b.billed_on,
        },
        b,
      );
      writeLines(g, b.id, f);
      const submitted = submit(scope(d, qs, ref), "seed-" + ref);
      const act = (login) => {
        const who = actor(login),
          flow = workflow(d);
        const task = flow.protocol(who, {
          docType: "CTR_SUB_BILL",
          docId: b.id,
        });
        flow.transition(
          who,
          task.taskId,
          "act",
          { action: "approve", comment: "Checked measurements and recoveries" },
          "seed-" + submitted.reference + "-" + login,
        );
      };
      act(lake ? "kiran.j" : "gopal.k");
      if (!lake) day = 16;
      act(lake ? "ramesh.p" : "venkat.s");
      if (!lake) {
        day = 17;
        act("lakshmi.v");
      }
    }
    return count() - before;
  });
}
