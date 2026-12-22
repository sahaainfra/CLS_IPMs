import { workflow } from "../../src/server/platform/workflow/service.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import {
  access,
  decision,
  rows,
  withProjects,
} from "../../src/server/modules/proj/provision.js";
import { saveRecord } from "../../src/server/modules/proj/service.js";
import { documentPage } from "../../src/shared/projectPages.js";

const milestones = [
  [
    [
      "M-14",
      "Tower B slab 11 casting",
      "Structure",
      "DONE",
      "22",
      "ramesh.p",
      2,
      "On track",
    ],
    [
      "M-15",
      "Lift shaft handover to vendor",
      "Services",
      "WAITING",
      "28",
      "kiran.j",
      2,
      "Waiting on vendor",
    ],
    [
      "M-12",
      "Tower A parapet inspection",
      "Structure",
      "OPEN",
      "12",
      "ramesh.p",
      2,
      "Inspection overdue",
    ],
    [
      "M-16",
      "Tower B masonry release",
      "Structure",
      "OPEN",
      "30",
      "kiran.j",
      2,
      "Scheduled",
    ],
  ],
  [
    [
      "M-09",
      "Pier P7 pile cap",
      "Substructure",
      "OPEN",
      "15",
      "venkat.s",
      2,
      "3 days late",
    ],
    [
      "M-11",
      "Girder launching plan",
      "Superstructure",
      "DONE",
      "2027-01-10",
      "prasad.n",
      1,
      "On track",
    ],
    [
      "M-08",
      "Abutment setting out",
      "Substructure",
      "OPEN",
      "10",
      "venkat.s",
      2,
      "Setting out overdue",
    ],
    [
      "M-10",
      "Pier P8 reinforcement",
      "Substructure",
      "OPEN",
      "26",
      "prasad.n",
      2,
      "Scheduled",
    ],
  ],
];
export function seedProjRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const deps = withProjects({ db, config }),
      s = store(deps, { companyId: "CLS" });
    const changes = () => s.one("SELECT total_changes() n").n,
      start = changes();
    const user = (login) => s.person("CLS:" + login);
    for (const [i, code] of ["LVR-A", "NH44-B"].entries()) {
      // The entire project provision runs in one transaction. A stable award marks its completion.
      if (
        s.one(
          "SELECT id FROM proj_records WHERE company_id=? AND project_id=? AND reference='LOA-01'",
          s.c,
          code,
        )
      )
        continue;
      const scope = (kind, login = "sravani.t") =>
        access(deps, user(login), documentPage(kind).key, code);
      const project = scope("SETUP").projects[0],
        manager = i ? "venkat.s" : "ramesh.p",
        due = "2026-12-18";
      const work = rows(s, "proj_wbs", code).sort((a, b) =>
        a.code.localeCompare(b.code),
      );
      const make = (
        kind,
        title,
        b = {},
        state = "APPROVED",
        maker = "sravani.t",
        reference = null,
      ) => {
        const g = scope(kind, maker);
        const { id } = saveRecord(
          g,
          { title, description: project.work, due, ...b },
          false,
          reference,
        );
        const act = (login, action) => {
          if (["SETUP", "PACK"].includes(kind) && action === "approve") {
            const f = workflow(deps),
              a = user(login),
              p = f.protocol(a, { docType: "PROJ_" + kind, docId: id });
            return f.transition(
              a,
              p.taskId,
              "act",
              { action },
              id + "-" + login,
            );
          }
          const version = s.find("proj_records", id).version;
          return decision(
            scope(kind, login),
            { action, id, version },
            id + "-" + login,
          );
        };
        if (state !== "DRAFT") act(maker, "submit");
        if (state === "APPROVED") {
          act(manager, "approve");
          if (kind === "PACK") act("lakshmi.v", "approve");
          act("mahesh.r", "approve");
          if (kind === "PACK") act("ravi.s", "approve");
        }
        return id;
      };
      const award = make("AWARD", project.client, {
        amountPaise: project.value_paise,
        description: project.name + " · " + project.place,
        due: project.start_date,
      });
      make("SETUP", project.name, {
        sourceId: award,
        planned: i ? 45 : 66,
        billed: i ? 34 : 58,
        weightMilli: i ? 1000 : 2000,
        done: project.done,
        asOf: due,
      });
      const workItem = work[1];
      saveRecord(scope("WBS"), {
        id: workItem.id,
        version: workItem.version,
        title: workItem.name,
        drawing: i ? "BR-P7-09" : "LVR-TB-11",
      });
      const lines = work.map((w, j) => ({
        wbsId: w.id,
        unit: "lot",
        quantityMilli: 1000,
        ratePaise: (i ? [28, 32, 26] : [74, 74])[j] * 1000000000,
      }));
      const version = make(
        "VERSION",
        "Contract BOQ",
        { lines },
        "APPROVED",
        "lakshmi.k",
      );
      make("PACK", "Approved contract baseline", { sourceId: version });
      lines[1].ratePaise += i ? -25000000 : 50000000;
      make("VERSION", "Revised quantities", { lines }, "DRAFT", "lakshmi.k");
      make(
        "PACKAGE",
        i ? "Pier P7 concrete" : "Tower B slab concrete",
        {
          wbsId: workItem.id,
          siteId: rows(s, "proj_sites", code)[0].id,
          quantityMilli: i ? 86000 : 124500,
          unit: "m³",
          stage: 2,
          description: i
            ? "Pile cap and pedestal"
            : "Level 11 slab, beams and curing",
        },
        "DRAFT",
      );
      for (const [
        j,
        [reference, title, category, progress, day, owner, stage, description],
      ] of milestones[i].entries()) {
        saveRecord(
          scope("MILESTONE"),
          {
            reference,
            title,
            category,
            progress,
            due: day.length === 2 ? "2026-12-" + day : day,
            ownerId: user(owner).userId,
            stage,
            description,
            featured: j < 2,
          },
          true,
        );
      }
      if (!i)
        make(
          "CHANGE",
          "Clubhouse design change",
          {
            stage: 1,
            category: "Design",
            description: "Needs approval",
            due: "2026-12-19",
          },
          "SUBMITTED",
          "anitha.r",
          "CR-07",
        );
      else
        saveRecord(
          scope("RISK"),
          {
            reference: "R-04",
            title: "Land strip at Ch 2+300",
            category: "Land",
            progress: "WAITING",
            due: "2026-12-31",
            ownerId: user("venkat.s").userId,
            stage: 1,
            description: "Waiting on NHAI",
            featured: true,
          },
          true,
        );
    }
    return changes() - start;
  });
}
