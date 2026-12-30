import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { runMonth } from "../../src/server/modules/bud/overheads.js";
import {
  budgetScope,
  newDoc,
  submit,
  withBudget,
} from "../../src/server/modules/bud/service.js";
import { sharesOf } from "../../src/server/modules/bud/views.js";
import { chargeMachines } from "../../src/server/modules/fin/centres/machines.js";
import { createTransfer } from "../../src/server/modules/fin/centres/transfers.js";
import { postWaiting } from "../../src/server/modules/fin/engine.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
// The head office cost of November, shared by the rule in force and approved by
// Suresh B on 5 Dec; the own machines charged for their closed months; two
// engineers of Lakeview who worked on the bridge, and one move that waits.
export function seedCentres(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-05T04:30:00Z";
    const deps = withFinance(
        withBudget({ db, config, clock: () => Date.parse(at) }),
      ),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_centre_transfers WHERE company_id=? LIMIT 1", s.c))
      return 0;
    const approve = (docType, docId, steps) => {
      for (const [who, time] of steps) {
        at = time;
        const f = workflow(deps),
          { taskId } = f.protocol(person(who), { docType, docId });
        f.transition(
          person(who),
          taskId,
          "act",
          { action: "approve", comment: "Checked" },
          ["demo-centres", docId, who].join("-"),
        );
      }
    };
    const maker = person("kavitha.n"),
      own = budgetScope(deps, maker, "LVR-A"),
      rule = s.one(
        "SELECT * FROM bud_documents WHERE company_id=? AND kind='ALLOCATION' AND state='APPROVED' ORDER BY updated_at DESC,rowid DESC LIMIT 1",
        s.c,
      ),
      amount = 1246000000,
      month = runMonth(own, rule, "2026-11"),
      run = newDoc(
        own,
        "RUN",
        {
          month,
          shares: sharesOf(
            budgetScope(deps, maker, "all", "bud.alloc.run"),
            amount,
            JSON.parse(rule.payload),
            month,
          ),
        },
        amount,
        "Head office cost of November 2026",
        { parent: rule.id },
      );
    submit(own, run, "demo-centres-run");
    approve("BUD_POLICY", run.id, [
      ["ramesh.p", "2026-12-05T05:00:00Z"],
      ["lakshmi.v", "2026-12-05T05:30:00Z"],
      ["mahesh.r", "2026-12-05T06:00:00Z"],
      ["suresh.b", "2026-12-05T06:30:00Z"],
    ]);
    const move = (more, key) => {
      at = more.month === "2026-11" ? "2026-12-07T05:00:00Z" : "2026-12-17T05:00:00Z";
      return createTransfer(
        deps,
        person("naveen.k"),
        {
          projectId: "LVR-A",
          toProjectId: "NH44-B",
          kind: "STAFF",
          wbsCode: "LVR-A.01",
          toWbsCode: "NH44-B.04.001",
          costCode: "SOH-STAFF",
          ...more,
        },
        key,
      );
    };
    const shared = move(
      {
        month: "2026-11",
        person: "Two site engineers",
        amountPaise: 9000000,
        reason: "Worked on the pile foundations of the bridge in November",
      },
      "demo-centres-staff",
    );
    approve("FIN_CENTRE_TRANSFER", shared.id, [
      ["lakshmi.v", "2026-12-08T05:00:00Z"],
      ["suresh.b", "2026-12-08T06:00:00Z"],
    ]);
    move(
      {
        month: "2026-12",
        person: "One surveyor, eight days",
        amountPaise: 1600000,
        reason: "Set out the piers of the bridge from 8 to 15 December",
      },
      "demo-centres-surveyor",
    );
    at = "2026-12-18T05:55:00Z";
    chargeMachines(deps, "CLS");
    postWaiting(deps, { companyId: "CLS", userId: "system" });
    return count() - before;
  });
}
