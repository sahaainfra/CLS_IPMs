import { provision } from "../../src/server/modules/iam/provision.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { withRmc } from "../../src/server/modules/rmc/index.js";
import { provisionRmc } from "../../src/server/modules/rmc/provision.js";
import { workflow } from "../../src/server/platform/workflow/service.js";

const day = "2026-12-18";
export function seedRmcRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = withRmc({ db, config }),
    flow = workflow(deps);
  const s = store(deps, { companyId: "CLS" });
  return atomic(db, () => {
    for (const [projectId, name, login, pm] of [
      ["LVR-A", "Ravi T", "ravi.t", "ramesh.p"],
      ["NH44-B", "Kiran B", "kiran.b", "venkat.s"],
    ]) {
      const lake = projectId === "LVR-A";
      provision(db, {
        company: "CLS",
        name,
        login,
        role: "BPIC",
        mobile: null,
        projects: [projectId],
        password: config.password,
      });
      const maker = s.person("CLS:" + login),
        api = provisionRmc(deps, maker, projectId);
      const grade = lake ? "M30" : "M35";
      const docId = api.pour(
        lake
          ? {
              code: "SL-11B",
              title: "Slab 11, Tower B",
              grade,
              quantityMilli: 186000,
              pourTime: "06:00",
              day: "2026-12-19",
              ownerId: "CLS:ramesh.p",
            }
          : {
              code: "PC-P7",
              title: "Pile cap P7",
              grade,
              quantityMilli: 142000,
              delivered: 18,
              trucks: 26,
              day,
              ownerId: "CLS:prasad.n",
            },
      );
      if (docId)
        for (const signer of [pm, "mahesh.r"]) {
          const who = s.person("CLS:" + signer);
          const task = flow.protocol(who, { docType: "RMC_POUR", docId });
          flow.transition(
            who,
            task.taskId,
            "act",
            { action: "approve" },
            docId + "-" + signer,
          );
        }
      const pending = lake
        ? ["Columns, level 12", "Lift core, level 12"]
        : ["Pier P7", "Pile cap P8", "Pier P8"];
      pending.forEach((title, i) =>
        api.pour({
          code: "PR-" + (12 + i),
          title,
          grade: lake ? "M40" : "M35",
          day: "2026-12-" + (20 + i),
          quantityMilli: (24 + 4 * i) * 1000,
          ownerId: "CLS:" + pm,
        }),
      );
      // One batch per mixer load. The final load takes the remainder.
      let remaining = lake ? 186000 : 226000;
      for (let i = 0; remaining > 0; i++) {
        const quantityMilli = Math.min(7000, remaining);
        api.batch({
          day,
          code: "B-" + ((lake ? 2310 : 2291) + i),
          grade,
          quantityMilli,
          cementVarianceMilli: i === 0 ? 3400 : !lake && i === 1 ? 2300 : 800,
          limitMilli: 2000,
        });
        remaining -= quantityMilli;
      }
      for (let i = 0; i < (lake ? 3 : 4); i++) {
        const waiting = !lake && i === 0;
        api.ticket({
          code: "DT-" + String((lake ? 412 : 398) + i).padStart(4, "0"),
          mixer: "TM-" + ((lake ? 3 : 6) + i),
          grade,
          quantityMilli: 7000,
          day,
          atSiteMinutes: waiting ? 52 : null,
          ownerId: waiting ? "CLS:srinu.m" : maker.userId,
        });
      }
      const tracked=lake?[["waiting","SL-11B"],["mixers","DT-0412"],["waiting","PR-12"]]:
        [["waiting","PC-P7"],["concrete","B-2291"],["mixers","DT-0398"]];
      for(const [kind,code] of tracked) api.track(kind,code);
    }
  });
}
