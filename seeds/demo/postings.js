import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import {
  createChange,
  withFinance,
} from "../../src/server/modules/fin/changes.js";
import { postWaiting } from "../../src/server/modules/fin/engine.js";
import { defaultsRequest } from "../../src/server/modules/fin/ruleDefaults.js";
import { changeType } from "../../src/shared/finance.js";
// The books of the demo open with the Accounts step, after every paper of the
// earlier steps: Naveen K proposes the first rules of all modules, Lakshmi V
// checks them and Suresh B approves them. Then the engine posts what waits. One
// rule starts on 1 Jan 2027 by mistake, so the loss of 16 Dec stays in the
// failed list until its first day is put right. Each part runs once.
export const wrongStart = { "shut.loss.valued": "2027-01-01" };
export function seedPostings(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-18T04:30:00Z";
    const deps = withFinance({ db, config, clock: () => Date.parse(at) }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_journals WHERE company_id=? LIMIT 1", s.c))
      return 0;
    const naveen = person("naveen.k"),
      change = createChange(
        deps,
        naveen,
        defaultsRequest(
          deps,
          naveen,
          {
            from: "2026-04-01",
            reason: "The first rules of all modules, for the year 2026-27",
          },
          wrongStart,
        ),
        "demo-FMC-postings",
      );
    for (const [who, time, comment] of [
      ["lakshmi.v", "2026-12-18T04:40:00Z", "Checked"],
      ["suresh.b", "2026-12-18T04:50:00Z", "Approved"],
    ]) {
      at = time;
      const f = workflow(deps),
        { taskId } = f.protocol(person(who), {
          docType: changeType,
          docId: change.id,
        });
      f.transition(
        person(who),
        taskId,
        "act",
        { action: "approve", comment },
        "demo-postings-" + who,
      );
    }
    at = "2026-12-18T05:00:00Z";
    postWaiting(deps, { companyId: "CLS", userId: "system" });
    return count() - before;
  });
}
