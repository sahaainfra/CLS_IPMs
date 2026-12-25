import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { repository } from "../../src/server/modules/core/numbering/repository.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import {
  allocate,
  createRequisition,
} from "../../src/server/modules/inv/requisitions.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { reqType } from "../../src/shared/stores.js";
// What the sites asked for and took. Every quantity and date is invented demo
// data.
const tmt = "TMT Fe550D · Reinforcement";
// The tools a seed of Stores works with: a clock, the people, the approvals
// and the next number of a series.
function desk(db, config) {
  let at = "2026-12-01T05:00:00Z";
  const deps = withBudget(
      withProc(withInv({ db, config, clock: () => Date.parse(at) })),
    ),
    s = store(deps, { companyId: "CLS" }),
    person = (login) => s.person("CLS:" + login),
    f = workflow(deps);
  return {
    deps,
    s,
    person,
    setTime: (t) => (at = t),
    number(prefix, n) {
      const repo = repository(
          db,
          person("sridhar.v"),
          new Date(at).toISOString(),
        ),
        series = repo.series(prefix),
        counter = repo.counter(series.id, "", "");
      if (counter) repo.advanceCounter(counter, {}, n);
      repo.advanceSeries(series, n);
    },
    decide(docType, doc, login, time, comment) {
      at = time;
      const who = person(login),
        { taskId } = f.protocol(who, { docType, docId: doc.id });
      f.transition(
        who,
        taskId,
        "act",
        { action: "approve", comment },
        "demo-" + doc.reference + "-" + login,
      );
    },
    storeId: (code) =>
      s.one(
        "SELECT id FROM inv_stores WHERE company_id=? AND code=?",
        s.c,
        code,
      ).id,
    itemId: (project, name) =>
      s.one(
        "SELECT id FROM mdm_items WHERE company_id=? AND project_id=? AND name=? AND deleted_at IS NULL",
        s.c,
        project,
        name,
      ).id,
  };
}
const has = (s, table, reference) =>
  s.one(
    `SELECT 1 FROM ${table} WHERE company_id=? AND reference=? AND deleted_at IS NULL`,
    s.c,
    reference,
  );
export function seedReqRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const d = desk(db, config),
      { deps, s, person, setTime } = d,
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (!has(s, "inv_requisitions", "SRQ-0014")) {
      setTime("2026-12-16T05:00:00Z");
      d.number("SRQ", 14);
      const steel = createRequisition(
        deps,
        person("kiran.j"),
        {
          projectId: "LVR-A",
          storeId: d.storeId("LVR-MS"),
          needBy: "2026-12-20",
          purpose: "Slab 12 Tower B",
          lines: [
            {
              wbsCode: "LVR-A.04.002",
              itemId: d.itemId("LVR-A", tmt),
              quantityMilli: 18000,
            },
          ],
        },
        "demo-SRQ-0014",
      );
      d.decide(reqType, steel, "naresh.p", "2026-12-16T09:00:00Z");
      d.decide(reqType, steel, "ramesh.p", "2026-12-17T05:00:00Z");
      setTime("2026-12-17T06:00:00Z");
      allocate(deps, person("naresh.p"), steel.id, {
        lines: [{ lineId: steel.lines[0].id, quantityMilli: 11620 }],
      });
    }
    // The approach slab is not in the budget, so it stops there.
    if (!has(s, "inv_requisitions", "SRQ-0016")) {
      setTime("2026-12-18T04:00:00Z");
      d.number("SRQ", 16);
      createRequisition(
        deps,
        person("gopal.k"),
        {
          projectId: "NH44-B",
          storeId: d.storeId("NH44-MS"),
          needBy: "2026-12-28",
          purpose: "Approach slab A1",
          lines: [
            {
              wbsCode: "NH44-B.05",
              itemId: d.itemId("NH44-B", tmt),
              quantityMilli: 6000,
            },
          ],
        },
        "demo-SRQ-0016",
      );
    }
    return count() - before;
  });
}
