import { identity } from "../../src/server/platform/authz/index.js";
import { withPlant } from "../../src/server/modules/plant/index.js";
import {
  provisionFleet,
  publishFleet,
} from "../../src/server/modules/plant/provision.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { loadConfig } from "../../src/server/platform/config/index.js";

// December 2026 snapshot. Site tags are independent of the company asset series.
// The unnamed fleet, extra expiries and fuel readings supply the requested counts.
const fleets = [
  {
    projectId: "LVR-A",
    supervisor: "ganesh.p",
    size: 21,
    usage: [
      ["Cranes", 2460, 3000],
      ["Pumps", 1920, 3000],
      ["Earth movers", 1740, 3000],
    ],
    idle: [1, 21],
    named: [
      [
        "CP-1",
        "Concrete pump",
        { kind: "repair", fault: "Hydraulic leak", due: "2026-12-17" },
      ],
      [
        "TC-2",
        "Tower crane",
        { kind: "shift", meterMilli: 4612000, due: "2026-12-18" },
      ],
      ["H-3", "Hoist", { kind: "insurance", due: "2026-12-24" }],
    ],
    extra: [
      [4, { kind: "fitness", due: "2026-12-28" }],
      [
        5,
        {
          kind: "fuel",
          litresMilli: 12500,
          limitMilli: 12000,
          due: "2026-12-17",
        },
      ],
    ],
  },
  {
    projectId: "NH44-B",
    supervisor: "srinu.m",
    size: 17,
    usage: [
      ["Cranes", 2220, 3000],
      ["Pumps", 2130, 3000],
      ["Earth movers", 1980, 3000],
    ],
    idle: [15, 16, 17],
    named: [
      [
        "EX-4",
        "Excavator",
        {
          kind: "fuel",
          litresMilli: 14200,
          limitMilli: 12000,
          due: "2026-12-17",
        },
      ],
      ["TP-08", "Tipper", { kind: "fitness", due: "2026-12-20" }],
      [
        "PR-2",
        "Piling rig",
        { kind: "rent", rentalDays: 26, due: "2026-12-31" },
        "prasad.n",
      ],
    ],
    extra: [
      [4, { kind: "insurance", due: "2026-12-23" }],
      [5, { kind: "fitness", due: "2026-12-29" }],
      [
        6,
        {
          kind: "fuel",
          litresMilli: 13100,
          limitMilli: 12000,
          due: "2026-12-17",
        },
      ],
      [
        7,
        {
          kind: "fuel",
          litresMilli: 12900,
          limitMilli: 12000,
          due: "2026-12-17",
        },
      ],
    ],
  },
];
export function seedPlantRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = withPlant({ db, config });
  const person = (login) => {
    const user = db
      .prepare(
        "SELECT * FROM iam_users WHERE company_id='CLS' AND login=? AND demo=1 AND deleted_at IS NULL",
      )
      .get(login);
    if (!user) throw Error("Missing machinery demo user " + login);
    return identity(db, user);
  };
  return atomic(db, () => {
    const changes = () => db.prepare("SELECT total_changes() AS n").get().n;
    const before = changes();
    for (const fleet of fleets) {
      const supervisor = person(fleet.supervisor);
      const { machine, record } = provisionFleet(
        deps,
        supervisor,
        fleet.projectId,
      );
      const ids = [];
      for (let i = 1; i <= fleet.size; i++) {
        const [tag, name, data, owner] = fleet.named[i - 1] ?? [
          "EQ-" + String(i).padStart(2, "0"),
          "Site equipment",
        ];
        const id = machine({
          tag,
          name,
          hired: data?.kind === "rent",
          working: !fleet.idle.includes(i),
        });
        ids.push(id);
        if (data)
          record(id, {
            ...data,
            ownerId: owner ? person(owner).userId : supervisor.userId,
          });
      }
      for (const [i, data] of fleet.extra) record(ids[i - 1], data);
      publishFleet(
        deps,
        supervisor,
        fleet.projectId,
        "2026-12-21",
        fleet.usage,
      );
      seedOperations(deps, supervisor, fleet.projectId, ids, person);
    }
    return changes() - before;
  });
}

import { writeEntry } from "../../src/server/modules/plant/entries.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
function seedOperations(deps, a, p, ids, person) {
  const { db } = deps;
  const lake = p === "LVR-A";
  const storeId = db
    .prepare(
      "SELECT id FROM proj_stores WHERE company_id=? AND project_id=? ORDER BY id",
    )
    .get(a.companyId, p).id;
  const machineId = ids[lake ? 1 : 0],
    flow = workflow(deps);
  function add(kind, fields, pending = false) {
    const key = "demo-plant-" + p + "-" + kind + "-" + fields.day;
    const existing = db
      .prepare(
        "SELECT response FROM wf_requests WHERE company_id=? AND created_by=? AND request_key=?",
      )
      .get(a.companyId, a.userId, key);
    if (existing) return JSON.parse(existing.response).docId;
    const row = writeEntry(
      deps,
      a,
      kind,
      { projectId: p, ...fields },
      "create",
    );
    writeEntry(deps, a, kind, { projectId: p, ...row }, "submit", key);
    if (!pending) {
      for (const login of [lake ? "ramesh.p" : "venkat.s", "mahesh.r"]) {
        const who = person(login);
        const task = flow.protocol(who, {
          docType: "PLANT_ENTRY",
          docId: row.id,
        });
        flow.transition(
          who,
          task.taskId,
          "act",
          { action: "approve" },
          key + "-" + login,
        );
      }
    }
    return row.id;
  }
  const requestId = add("requisitions", {
    day: "2026-12-19",
    through: "2026-12-28",
    note: lake ? "Tower crane for slab casting" : "Excavator for approach road",
  });
  add("allocations", {
    requestId,
    machineId,
    day: "2026-12-20",
    through: "2026-12-24",
    note: lake ? "Block A · level 6" : "East abutment",
  });
  add(
    "logs",
    {
      machineId,
      day: "2026-12-20",
      shift: "Day",
      opening: lake ? "4612" : "2280",
      closing: lake ? "4619.5" : "2286",
      available: "8",
      note: lake ? "Slab casting" : "Approach excavation",
    },
    !lake,
  );
  add("fuel-dip", {
    storeId,
    day: "2026-12-18",
    litres: lake ? "1500" : "2100",
    note: "Opening dip",
  });
  add("fuel-issue", {
    machineId,
    storeId,
    day: "2026-12-20",
    litres: lake ? "78.5" : "85.2",
    note: lake ? "Crane generator" : "Earthworks",
  });
  add("fuel-dip", {
    storeId,
    day: "2026-12-21",
    litres: lake ? "1421.5" : "2012.8",
    note: "Evening dip",
  });
}
