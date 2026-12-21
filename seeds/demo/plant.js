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
          hired:
            data?.kind === "rent" || (fleet.projectId === "LVR-A" && i === 20),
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

import { fleetPage } from "../../src/shared/fleet.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { store } from "../../src/server/modules/updates/store.js";
import { savePaper } from "../../src/server/modules/plant/documents.js";
import { projectRegister } from "../../src/server/modules/plant/service.js";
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
    if (!pending)
      approve(
        fleetPage(kind) ? "PLANT_ACTION" : "PLANT_ENTRY",
        row.id,
        key,
        kind === "hire-bill",
      );
    return row.id;
  }
  function approve(docType, docId, key, bill = false) {
    for (const login of [
      lake ? "ramesh.p" : "venkat.s",
      ...(bill ? ["lakshmi.v"] : []),
      "mahesh.r",
    ]) {
      const who = person(login);
      const task = flow.protocol(who, { docType, docId });
      flow.transition(
        who,
        task.taskId,
        "act",
        { action: "approve" },
        key + "-" + login,
      );
    }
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
  const s = store(deps, a),
    hire = ids[lake ? 19 : 2];
  const rental = s.find("plant_machines", hire);
  if (!rental.hired) s.save("plant_machines", { hired: 1 }, rental);
  add("pm-schedule", {
    machineId,
    day: "2026-12-27",
    note: lake ? "Inspect hoist ropes" : "Inspect hydraulic lines",
  });
  add("job-cards", {
    machineId,
    day: "2026-12-15",
    note: lake ? "Replaced brake pads" : "Replaced filters",
  });
  const agreementId = add("hire-agreements", {
    machineId: hire,
    day: "2026-12-01",
    through: "2026-12-31",
    note: lake ? "City Plant Hire" : "Highway Rentals",
    rate: lake ? "3250" : "9800",
  });
  add("hire-bill", {
    machineId: hire,
    agreementId,
    day: "2026-12-01",
    through: "2026-12-19",
    note: "December hire",
  });
  add("owning-cost", {
    machineId,
    day: "2026-12-01",
    note: "December cost review",
    owning: lake ? "43000" : "60000",
    operating: lake ? "65500" : "101000",
    hours: lake ? "155" : "175",
  });
  add("resource-plans", {
    machineId,
    day: "2026-12-21",
    through: "2026-12-25",
    note: lake ? "Slab pour" : "Approach works",
    units: "2",
  });
  for (const [i, id] of ids.entries()) {
    const m = s.find("plant_machines", id);
    if (!s.find("plant_profiles", id))
      s.save(
        "plant_profiles",
        {
          machine_id: id,
          project_id: p,
          make: lake ? "Deccan" : "Eastern",
          model: "M-" + (i + 10),
          serial: p + "-" + m.site_tag,
          built_year: 2023,
          category: m.name,
          owner_name: m.hired ? "Rental partner" : "CLS Infra",
          acquired_on: "2025-05-01",
          supplier: lake ? "City Plant Hire" : "Highway Rentals",
          home_base: lake ? "Hyderabad" : "Kurnool",
          opening_milli: id === machineId ? (lake ? 4612000 : 2280000) : 0,
          limit_milli: 12000,
          operator_name: lake ? "Suresh K" : "Ravi M",
          employee_code: p + "-OP-" + (i + 1),
          licence: "DL-" + p + "-" + (i + 1),
          licence_end: "2028-03-31",
          site: lake ? "Lakeview" : "NH-44",
          zone: lake ? "Block A" : "East",
        },
        null,
        id,
      );
  }
  const g = projectRegister(deps, s, { code: p });
  const papers = g.observations
    .filter((o) => ["insurance", "fitness"].includes(o.kind))
    .map((o) => ({
      id: o.machineId,
      type: o.kind.toUpperCase(),
      end: o.due,
      source: o.id,
    }));
  papers.push(
    { id: machineId, type: "RC", end: "2027-12-01" },
    { id: hire, type: "HIRE_AGREEMENT", end: "2027-03-31" },
  );
  for (const { id, type, end, source } of papers) {
    const m = s.find("plant_machines", id);
    const number = p + "-" + m.site_tag + "-" + type,
      key = "demo-" + number;
    if (
      s.one(
        "SELECT id FROM plant_documents WHERE company_id=? AND number=?",
        s.c,
        number,
      )
    )
      continue;
    const f = files(deps).generatedPdf(
      a,
      { projectId: p, name: number + ".pdf" },
      certificate(number, end),
      key,
    );
    const r = savePaper(
      deps,
      a,
      m,
      {
        type,
        number,
        issued: "2026-01-01",
        validTo: end,
        issuer: "Demo issuing office",
        fileId: f.id,
      },
      key,
      source,
    );
    approve("PLANT_PAPER", r.id, key);
  }
}
function certificate(number, end) {
  const content =
    "BT /F1 15 Tf 44 700 Td (CLS Infra - Demonstration copy) Tj 0 -36 Td (" +
    number +
    ") Tj 0 -24 Td (Valid through " +
    end +
    ") Tj ET\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + content.length + " >>\nstream\n" + content + "endstream",
  ];
  let pdf = "%PDF-1.4\n",
    xref = "xref\n0 6\n0000000000 65535 f \n";
  for (const [i, body] of objects.entries()) {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += i + 1 + " 0 obj\n" + body + "\nendobj\n";
  }
  return Buffer.from(
    pdf +
      xref +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
      pdf.length +
      "\n%%EOF\n",
  );
}
