import { adopt } from "../../src/server/modules/plan/revisions.js";
const demoDates = [
  [{ "M-15": "2027-01-18" }, { "M-15": "2026-12-28" }],
  [{}, { "M-13": "2027-05-15", "M-16": "2027-10-15" }],
];
const references = ["Tower B · Programme update 7", "DL/00009"];
import { writeForecast } from "../../src/server/modules/plan/milestones.js";
import { availability } from "../../src/server/modules/bud/ledger.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
function demoLetter(number, end) {
  const content =
    "BT /F1 15 Tf 44 700 Td (CLS Infra - Demonstration copy) Tj 0 -36 Td (" +
    number +
    ") Tj 0 -24 Td (Project " +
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
import { loadConfig } from "../../src/server/platform/config/index.js";
import { provision } from "../../src/server/modules/iam/provision.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import {
  atomic,
  offset,
  store,
} from "../../src/server/modules/updates/store.js";
import {
  planning,
  withPlan,
  evidence,
} from "../../src/server/modules/plan/service.js";
import { readFileSync } from "node:fs";
const milestones = [
  [
    ["14", "Tower B slab 11 casting", "2026-12-22", "2026-12-22"],
    ["15", "Lift shaft handover", "2026-12-28", "2027-01-02"],
    ["18", "Structure complete", "2027-03-31", "2027-03-24"],
    ["25", "Completion", "2027-09-30", "2027-09-21"],
  ],
  [
    ["09", "Pier P7 pile cap", "2026-12-15", "2026-12-19"],
    ["11", "Girder launching plan", "2027-01-10", "2027-01-10"],
    ["13", "Substructure complete", "2027-03-31", "2027-04-22"],
    ["16", "Superstructure complete", "2027-08-31", "2027-10-02"],
    ["20", "Completion", "2027-12-31", "2028-02-02"],
  ],
];
const constraints = [
  [
    ["Drawing", "Lift shaft core wall drawing Rev C"],
    ["Material", "TMT for slabs 12 to 14 Tower B, 46.8 MT"],
    ["Material", "APP waterproofing membrane, 1,850 m²"],
    ["RFI", "Slab edge detail"],
    ["RFI", "Shaft opening detail"],
    ["Labour", "Shuttering team"],
    ["Approval", "Lobby finish approval"],
    ["Material", "Concrete admixture"],
    ["Plant", "Tower crane availability"],
  ],
  [
    ["Plant", "Pier P8 shaft: second concrete pump"],
    ["Permit", "Girder casting yard: road-crossing permit"],
    ["Predecessor", "Pile cap P7 finish before pier P7 starts"],
    ["Drawing", "Formwork drawing"],
    ["Labour", "Girder casting team"],
    ["Material", "Prestressing strands"],
  ],
];
function generate(p, b, s, service, id, day) {
  const total = b ? 214 : 286,
    critical = b ? 31 : 38,
    done = b ? 121 : 168,
    running = b ? 22 : 34,
    ahead = b ? 38 : 64;
  // The electrical works came later: the codes of the activities stay as they were.
  const nodes = s
    .all(
      "SELECT code,name FROM proj_wbs WHERE project_id=? AND company_id=? AND deleted_at IS NULL ORDER BY code",
      p,
      s.c,
    )
    .filter((n) => !/^LVR-A\.06\b/.test(n.code));
  const first = b ? "2025-06-15" : "2025-03-01",
    last = milestones[+b].at(-1)[3];
  const tasks = Array.from({ length: total }, (_, i) => {
    const node = nodes[i % nodes.length],
      state =
        i < done ? "Done" : i < done + running ? "In progress" : "Not started",
      j = i - done - running;
    const starts =
      i < done
        ? offset(first, Math.floor(i * (b ? 3 : 3.4)))
        : j < 0
          ? offset("2026-11-01", i - done)
          : j < ahead
            ? offset("2026-12-21", Math.floor((j * 41) / ahead))
            : offset("2027-02-01", (j - ahead) * 5);
    return {
      code: node.code + "-A" + (i + 1),
      title:
        node.name +
        " · " +
        ["Set out", "Prepare", "Install", "Inspect", "Finish"][
          Math.floor(i / nodes.length) % 5
        ] +
        " " +
        (i + 1),
      wbs_code: node.code,
      crew: ["Structures", "Civil", "Finishing"][i % 3],
      progress_bp:
        state === "Done" ? 10000 : state === "In progress" ? 5000 : 0,
      starts,
      finish: j < 0 && i >= done ? "2026-12-20" : offset(starts, 1),
      state,
      late: +(i >= done && i < done + (b ? 3 : 2)),
    };
  });
  const start = done + running;
  function set(i, wbs, suffix, title, quantity, unit) {
    Object.assign(tasks[i], {
      code: p + "." + wbs + "-" + suffix,
      title,
      wbs_code: p + "." + wbs,
      quantity_milli: quantity ? Math.round(quantity * 1000) : null,
      unit: unit || null,
    });
  }
  if (!b) {
    set(done - 1, "03.004", "TB-S10", "Slab 10 casting · Tower B", 412, "m³");
    for (const n of [13, 14])
      set(
        start + n,
        "04.002",
        "TB-S" + n,
        "TMT in slab " + n + " · Tower B",
        15.6,
        "MT",
      );
    set(start, "03.004", "TB-S11", "Slab 11 casting · Tower B", 412, "m³");
    set(start + 1, "04.002", "TB-S12", "TMT in slab 12 · Tower B", 15.6, "MT");
    set(start + 2, "05.007", "APP", "APP waterproofing membrane", 1850, "m²");
    set(start + 12, "03.004", "TB-S12", "Slab 12 casting · Tower B", 412, "m³");
  } else {
    for (let i = 1; i <= 8; i++) {
      set(i, "03.002", "PILE-P" + i, "Piles P" + i);
      if (i <= 6) {
        set(10 + i, "03.002", "P" + i, "Pile cap P" + i);
        set(20 + i, "04.001", "P" + i, "Pier shaft P" + i, 192, "m³");
      }
    }
    set(done, "03.002", "P7", "Pile cap P7");
    tasks[done].finish = "2026-12-19";
    set(start, "04.001", "P8", "Pier shaft P8", 192, "m³");
    set(start + 2, "04.001", "P7", "Pier shaft P7", 192, "m³");
    set(start + 3, "03.002", "P8", "Pile cap P8");
    set(start + 5, "04.001", "CAP-P7", "Pier cap P7");
    set(start + 10, "04.001", "BRG-P7", "Bearings P7");
    set(start + 14, "05.003", "P6-P7", "Girder erection span P6–P7");
    tasks[start].starts = "2026-12-28";
    tasks[start].finish = "2027-01-04";
    for (let i = 1; i <= 4; i++)
      set(start + 5 + i, "05.003", "G0" + i, "PSC girder G" + i + " casting");
  }
  const ms = milestones[+b];
  ms.forEach(([code, title, contract_date, finish], k) =>
    Object.assign(tasks[total - ms.length + k], {
      code: p + ".MS-" + code,
      title: "M-" + code + " " + title,
      wbs_code: null,
      starts: finish,
      finish,
      milestone: "M-" + code,
      contract_date,
      baseline_date: contract_date,
    }),
  );
  // One driving chain across completed work, active work and the remaining programme.
  const tailCount = b ? 8 : 6;
  const drive = [
    ...Array.from({ length: critical - tailCount }, (_, i) =>
      Math.floor((i * done) / (critical - tailCount)),
    ),
    ...(b ? [done, start + 2, start + 5, start + 10] : [done + 1, start + 4]),
    start + 14,
    start + ahead,
    total - ms.length - 1,
    total - 1,
  ];
  const edges = [],
    add = (i, j) => edges.push([tasks[i].code, tasks[j].code]);
  for (let i = 1; i < drive.length; i++) {
    const prev = tasks[drive[i - 1]],
      next = tasks[drive[i]];
    if (i === drive.length - 1) prev.finish = offset(last, -1);
    else if (prev.state === "Done") prev.finish = offset(next.starts, -1);
    add(drive[i - 1], drive[i]);
  }
  // Connect each work front to earlier operations, prioritising its WBS.
  if (b) {
    add(start + 3, start);
    for (let i = 1; i <= 6; i++) {
      add(i, 10 + i);
      add(10 + i, 20 + i);
    }
  } else {
    add(start, start + 12);
    add(start + 1, start + 12);
  }
  const free = tasks.map((_, i) => i).filter((i) => !drive.includes(i));
  const predecessors = free.map((i) =>
    free
      .filter((j) => tasks[j].finish < tasks[i].starts)
      .sort(
        (a, b) =>
          Number(tasks[b].wbs_code === tasks[i].wbs_code) -
            Number(tasks[a].wbs_code === tasks[i].wbs_code) ||
          tasks[b].finish.localeCompare(tasks[a].finish),
      ),
  );
  const target = b ? 262 : 341;
  for (let k = 0; edges.length < target; k++) {
    if (k >= total) throw Error("Insufficient schedule links");
    for (const [pos, i] of free.entries()) {
      const j = predecessors[pos][k];
      if (
        j != null &&
        !edges.some(
          ([from, to]) => from === tasks[j].code && to === tasks[i].code,
        )
      )
        add(j, i);
      if (edges.length === target) break;
    }
  }
  const ids = service.generate(id, tasks, edges);
  const members = tasks.flatMap((t, i) =>
    t.starts >= "2026-12-21" && t.starts <= "2027-01-31" && !t.milestone
      ? [ids[i]]
      : [],
  );
  day("2026-12-18");
  constraints[+b].forEach(([kind, title], i) => {
    const request = b
      ? null
      : i === 1
        ? {
            wbsCode: p + ".04.002",
            item: "TMT Fe550D · Reinforcement",
            quantityMilli: 46800,
            reservedMilli: 2118000,
            unit: "MT",
            amountPaise: 14800000000,
          }
        : i === 2
          ? {
              wbsCode: p + ".05.007",
              item: "APP waterproofing membrane 4 mm",
              quantityMilli: 1850000,
              amountPaise: 49580000,
            }
          : null;
    service.constraint(
      members[i],
      kind,
      title,
      request ? "CLS:kavitha.n" : b ? "CLS:prasad.n" : "CLS:anitha.r",
      "2026-12-21",
      request,
    );
  });
  return ids;
}
import { material, resource } from "../../src/server/modules/plan/material.js";
function deliveries(s, deps) {
  // Earlier demo programmes had only one reinforcement activity. Preserve
  // the signed programme and allocate the full delivery to that task.
  const task = (code) =>
    s.one(
      `SELECT a.* FROM plan_activities a JOIN plan_documents d ON a.schedule_id=d.id AND a.company_id=d.company_id
 WHERE a.company_id=? AND a.code=? AND a.deleted_at IS NULL AND d.deleted_at IS NULL
 AND d.title IN ('Lakeview Residency master programme','NH-44 Bridge Package programme')`,
      s.c,
      code,
    );
  const floors = task("LVR-A.04.002-TB-S13") ? [12, 13, 14] : [12];

  for (const [code, item, qty, unit, reservedMilli] of [
    [
      "LVR-A.03.004-TB-S11",
      "Concrete M30 from own plant BP-1",
      412,
      "m³",
      17352800,
    ],
    ...floors.map((n) => [
      "LVR-A.04.002-TB-S" + n,
      "TMT Fe550D · Reinforcement",
      46.8 / floors.length,
      "MT",
      2118000,
    ]),
    ["LVR-A.05.007-APP", "APP waterproofing membrane 4 mm", 1850, "m²"],
    ...[7, 8].map((n) => [
      "NH44-B.04.001-P" + n,
      "04.01 RCC M35 in pier shafts",
      192,
      "m³",
    ]),
    ...[1, 2, 3, 4].map((n) => [
      "NH44-B.05.003-G0" + n,
      "05.03 PSC girders M45, 40 m span",
      1,
      "no.",
    ]),
  ]) {
    const a = task(code);
    if (!a || s.one("SELECT id FROM plan_resources WHERE activity_id=?", a.id))
      continue;
    const actor = s.person(a.created_by);
    resource(
      { s: store(deps, actor), deps, actor, projectId: a.project_id },
      a.id,
      {
        kind: "Material",
        item,
        quantityMilli: Math.round(qty * 1000),
        unit,
        reservedMilli,
        deliveryMonth: "2027-01",
        draft: true,
      },
      true,
    );
  }
  // Only upgrade the original synthetic proof set. Do not touch site uploads.
  for (const [ref, caption, activity_code, day, purpose] of [
    [
      "WP/00098",
      "Slab 10 Tower B cast 9 Dec 2026",
      "LVR-A.03.004-TB-S10",
      "2026-12-09",
      "PROGRESS",
    ],
    [
      "WP/00103",
      "Pile cap P7 reinforcement 16 Dec 2026",
      "NH44-B.03.002-P7",
      "2026-12-16",
      "PROGRESS",
    ],
    ["DL/00009", "Flood evidence", "NH44-B.04.001-P7", "2026-08-18", "DELAY"],
    ["BL/00004", "River flooding", "NH44-B.04.001-P7", "2026-08-18", "DELAY"],
  ]) {
    for (const r of s.all(
      `SELECT m.*,l.id link_id FROM core_file_meta m JOIN core_record_files l ON m.file_id=l.file_id AND m.company_id=l.company_id
 JOIN plan_documents d ON l.entity_id=d.id AND d.company_id=l.company_id JOIN core_files f ON f.id=m.file_id
 WHERE m.company_id=? AND m.purpose='OTHER' AND m.activity_code IS NULL AND l.entity_type='plan_documents' AND d.reference=? AND l.caption=? AND f.name LIKE 'site-%.png' AND m.deleted_at IS NULL AND l.deleted_at IS NULL`,
      s.c,
      ref,
      caption,
    )) {
      const writer = store(deps, s.person(r.created_by));
      writer.save(
        "core_file_meta",
        { activity_code, taken_at: day + "T05:30:00.000Z", purpose },
        r,
      );
      writer.save(
        "core_record_files",
        { caption: activity_code + " · " + caption },
        writer.find("core_record_files", r.link_id),
      );
    }
  }
}
// The steel of the December slabs: an approved material plan, so that a site
// requisition of the month finds its plan. The quantity is invented demo data.
function decemberSteel(s, deps, setTime) {
  const task = s.one(
    `SELECT a.* FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id
     WHERE a.company_id=? AND a.code='LVR-A.04.002-A200' AND d.state='APPROVED' AND a.deleted_at IS NULL AND d.deleted_at IS NULL`,
    s.c,
  );
  if (
    !task ||
    s.one(
      "SELECT 1 FROM plan_material_plans WHERE company_id=? AND project_id=? AND month='2026-12' AND deleted_at IS NULL",
      s.c,
      task.project_id,
    )
  )
    return;
  const actor = s.person("CLS:anitha.r"),
    f = workflow(deps),
    g = { s: store(deps, actor), deps, actor, projectId: task.project_id };
  setTime("2026-11-28T05:00:00Z");
  resource(
    g,
    task.id,
    {
      kind: "Material",
      item: "TMT Fe550D · Reinforcement",
      quantityMilli: 18000,
      unit: "MT",
      reservedMilli: 2118000,
      deliveryMonth: "2026-12",
    },
    true,
  );
  const { id } = material(g, { month: "2026-12" }, true);
  for (const [login, time] of [
    ["sravani.t", "2026-11-28T09:00:00Z"],
    ["ramesh.p", "2026-11-30T05:30:00Z"],
  ]) {
    setTime(time);
    const who = s.person("CLS:" + login),
      { taskId } = f.protocol(who, { docType: "PLAN_MATERIAL", docId: id });
    f.transition(
      who,
      taskId,
      "act",
      { action: "approve", comment: "Agrees with the slab dates" },
      "seed-december-steel-" + login,
    );
  }
}
export function seedPlanRows(db, config = loadConfig(process.env)) {
  return seedPlanning(db, config, false);
}
export function setupPlanning(db, config) {
  return seedPlanning(db, config, true);
}
function seedPlanning(db, config, setupOnly) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2025-03-01T06:00:00Z";
    const deps = withBudget(
        withPlan({ db, config, clock: () => Date.parse(at), beforeDesk: true }),
      ),
      s = store(deps, { companyId: "CLS" }),
      f = workflow(deps);
    const changes = () => s.one("SELECT total_changes() n").n,
      before = changes();
    const projects = ["LVR-A", "NH44-B"];
    const missing = projects.map(
      (p) =>
        !s.one(
          "SELECT 1 FROM plan_documents WHERE company_id=? AND project_id=? AND kind='SCHEDULE' AND deleted_at IS NULL",
          s.c,
          p,
        ),
    );
    const upgrade = new Set();
    for (const [i, project_id] of projects.entries()) {
      const writer = store(deps, s.person(i ? "CLS:prasad.n" : "CLS:anitha.r"));
      if (
        !s.one(
          "SELECT id FROM plan_code_masks WHERE company_id=? AND project_id=?",
          s.c,
          project_id,
        )
      ) {
        if (i) {
          // The NH-44 substructure payment is tied to the signed project milestone.
          const milestone = s.one(
            "SELECT id FROM proj_records WHERE company_id=? AND project_id=? AND kind='MILESTONE' AND reference='M-13' AND deleted_at IS NULL",
            s.c,
            project_id,
          );
          const contract = s.one(
            "SELECT id FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
            s.c,
            project_id,
          );
          if (
            milestone &&
            contract &&
            !s.one(
              "SELECT id FROM proj_milestone_tracking WHERE company_id=? AND record_id=?",
              s.c,
              milestone.id,
            )
          ) {
            const link = writer.save("ctr_milestones", {
              project_id,
              contract_id: contract.id,
              code: "M-13",
              name: "Substructure complete",
              payment_linked: 1,
              amount_paise: 1075000000,
            });
            writer.save("proj_milestone_tracking", {
              project_id,
              record_id: milestone.id,
              ctr_milestone_id: link,
            });
          }
        }
        if (!missing[i]) {
          upgrade.add(project_id);
          const existing = writer.one(
            "SELECT * FROM plan_documents WHERE company_id=? AND project_id=? AND kind='SCHEDULE' AND state='APPROVED' AND deleted_at IS NULL",
            s.c,
            project_id,
          );
          if (existing) {
            const g = { deps, s: writer, projectId: project_id };
            const tasks = writer.all(
              "SELECT * FROM plan_activities WHERE company_id=? AND project_id=? AND schedule_id=? AND deleted_at IS NULL",
              s.c,
              project_id,
              existing.id,
            );
            writeForecast(g, tasks);
            tasks.forEach((a, j) => {
              if (!a.crew)
                writer.save(
                  "plan_activities",
                  {
                    crew: ["Structures", "Civil", "Finishing"][j % 3],
                    progress_bp:
                      a.state === "Done"
                        ? 10000
                        : a.state === "In progress"
                          ? 5000
                          : 0,
                    activity_type: a.milestone ? "Milestone" : "Task",
                  },
                  a,
                );
            });
            for (const c of writer.all(
              "SELECT * FROM plan_constraints WHERE company_id=? AND project_id=? AND check_id IS NOT NULL AND deleted_at IS NULL",
              s.c,
              project_id,
            )) {
              const old = writer.find("bud_checks", c.check_id);
              if (!old || c.gate_detail) continue;
              const request = {
                wbsCode: old.wbs_code,
                item: old.item,
                quantityMilli: old.quantity_milli,
                amountPaise: old.amount_paise,
                ...(old.wbs_code === "LVR-A.04.002"
                  ? { reservedMilli: 2118000, unit: "MT" }
                  : {}),
              };
              const { quantityLeft } = availability(g, request);
              writer.save(
                "plan_constraints",
                {
                  gate_detail: JSON.stringify({
                    request,
                    result: old.result,
                    reference: old.reference,
                    requestedQty: old.quantity_milli,
                    quantityLeft,
                  }),
                },
                c,
              );
            }
            for (const d of writer.all(
              "SELECT * FROM plan_documents WHERE company_id=? AND project_id=? AND kind='WEEKLY' AND deleted_at IS NULL",
              s.c,
              project_id,
            )) {
              const { week } = JSON.parse(d.payload);
              writer
                .all(
                  "SELECT * FROM plan_commitments WHERE company_id=? AND weekly_id=? AND deleted_at IS NULL",
                  s.c,
                  d.id,
                )
                .forEach((l, j) => {
                  if (!l.planned_on)
                    writer.save(
                      "plan_commitments",
                      {
                        planned_on: offset(week, j % 6),
                        progress_bp: l.done ? 10000 : l.miss ? 0 : null,
                      },
                      l,
                    );
                });
            }
          }
        }
        const locations = i
          ? {
              "NH44-B.04.001": Array.from({ length: 8 }, (_, j) => ({
                id: "P" + (j + 1),
                key: "P",
                name: "Pier " + (j + 1),
                number: j + 1,
                quantityMilli: 192000,
              })),
            }
          : {
              "LVR-A.03.004": Array.from({ length: 4 }, (_, j) => ({
                id: "TB-" + (j + 11),
                name: "Tower B floor " + (j + 11),
                key: "TB-",
                number: j + 11,
                quantityMilli: 412000,
              })),
            };
        const templates = [
          {
            key: "RCC",
            name: "RCC floor cycle (slab)",
            steps: [
              ["C", "Column", 2],
              ["B", "Beam", 2],
              ["F", "Slab formwork", 2],
              ["R", "Slab reinforcement", 1],
              ["S", "Slab casting", 1],
            ].map(([key, name, duration], n) => ({
              key,
              name,
              duration,
              link: n > 0,
              crew: "Structures",
            })),
          },
        ];
        writer.save("plan_code_masks", {
          project_id,
          mask: "{WBS}-{SEQ:3}",
          separator: "-",
          settings: JSON.stringify({ locations, templates }),
        });
      }
    }
    projects.forEach((projectId, i) => {
      if (missing[i]) return;
      const actor = s.person(i ? "CLS:prasad.n" : "CLS:anitha.r");
      at = "2026-12-18T04:10:00Z";
      adopt(
        { s: store(deps, actor), actor, deps, projectId },
        demoDates[i],
        references[i],
      );
    });
    deliveries(s, deps);
    if (!setupOnly) decemberSteel(s, deps, (t) => (at = t));
    if (!missing.some(Boolean) && !upgrade.size) return changes() - before;
    for (const [name, role, scope] of [
      ["Ramya D", "CM", [projects[0]]],
      ["Srikanth M", "CM", [projects[1]]],
      ["Harish V", "COMMGR", projects],
    ])
      provision(db, {
        company: s.c,
        name,
        role,
        projects: scope,
        password: config.password,
        mobile: null,
        login: name.toLowerCase().replace(" ", "."),
      });
    const user = (k) => s.person("CLS:" + k);
    for (const kind of ["SCHEDULE", "BASELINE", "WEEKLY", "DELAY"])
      f.activate(user("sridhar.v"), "PLAN_" + kind + ":2", "seed-plan-" + kind);
    if (setupOnly) return changes() - before;
    const day = (d) => {
      at = d.includes("T") ? d : d + "T06:00:00Z";
    };
    const act = (doc, login, comment) =>
      f.transition(
        user(login),
        doc.taskId,
        "act",
        {
          action: comment ? "return" : "approve",
          comment: comment || "Reviewed programme",
        },
        doc.taskId + "-decision",
      );
    const approve = (svc, id, people) =>
      people.reduce((doc, login) => act(doc, login), svc.submit(id));
    const control = "sravani.t",
      finance = "lakshmi.v",
      director = "mahesh.r";
    function photos(a, id, caption, n, scene) {
      const activityCode = {
        slab: "LVR-A.03.004-TB-S10",
        pier: "NH44-B.03.002-P7",
        flood: "NH44-B.04.001-P7",
      }[scene];
      const day = {
        slab: "2026-12-09",
        pier: "2026-12-16",
        flood: "2026-08-18",
      }[scene];
      caption = activityCode + " · " + caption;
      for (let i = 1; i <= n; i++)
        evidence(
          deps,
          a,
          id,
          caption,
          readFileSync(
            new URL(
              "./plan-images/" + scene + "-" + i + ".png",
              import.meta.url,
            ),
          ),
          i,
          {
            activityCode,
            purpose: scene === "flood" ? "DELAY" : "PROGRESS",
            takenAt: day + "T05:" + String(10 + i) + ":00.000Z",
          },
        );
    }
    const data = projects.map((p, j) => {
      if (!missing[j]) return;
      const b = !!j,
        maker = user(b ? "prasad.n" : "anitha.r"),
        pm = b ? "venkat.s" : "ramesh.p",
        svc = planning(deps, maker, p);
      const start = b ? "2025-06-15" : "2025-03-01",
        end = milestones[j].at(-1)[2];
      day(start);
      const calendar = svc.calendar(
        b ? "NH-44 6-day week with monsoon" : "Lakeview 6-day week",
        [2025, 2026, 2027].flatMap((y) =>
          ["01-26", "08-15", "10-02", b ? "11-01" : "06-02"].map(
            (d) => y + "-" + d,
          ),
        ),
      );
      const id = svc.create(
        "SCHEDULE",
        b
          ? "NH-44 Bridge Package programme"
          : "Lakeview Residency master programme",
        {
          calendar,
          edition: b ? 5 : 7,
          dataDate: "2026-12-14",
          from: "2026-12-21",
          to: "2027-01-31",
          owner: maker.name,
        },
      );
      const ids = generate(p, b, s, svc, id, day);
      approve(svc, id, [control, pm]);
      const curve = [];
      for (let k = 0; k <= (b ? 18 : 21); k++) {
        const d = new Date(Date.UTC(2025, b ? 5 + k : 2 + k, 18))
            .toISOString()
            .slice(0, 10),
          ratio = k / (b ? 18 : 21),
          fraction = ratio * ratio * (3 - 2 * ratio);
        curve.push({ day: d, bp: Math.round(fraction * (b ? 4620 : 6100)) });
        svc.progress(id, d, Math.round(fraction * (b ? 3970 : 5940)));
      }
      day(b ? "2025-07-10" : "2025-03-25");
      const original = svc.create(
        "BASELINE",
        "Original",
        {
          schedule: id,
          curve,
          revisionType: "ORIGINAL",
          milestoneDates: demoDates[j][0],
          summary: "Original approved programme",
          reference: "Contract programme",
        },
        end,
        0,
      );
      approve(svc, original, [control, pm, director]);
      return { p, maker, svc, ids, id, end, pm, curve, original };
    });
    for (const [j, r] of data.entries()) {
      if (!r) continue;
      const { svc, id, maker, pm, end, curve } = r;
      day(j ? "2026-12-12" : "2026-11-06");
      const base = svc.create(
        "BASELINE",
        j
          ? "Monsoon flooding of the river at the bridge site, Aug to Sep 2026 (delay DL/00009)"
          : "Tower B lift shaft core walls cast ahead of slab 11 so the lift contractor can start on 28 Dec",
        {
          schedule: id,
          revisionType: j ? "EOT" : "RESEQUENCE",
          parentId: r.original,
          reference: references[j],
          summary: j
            ? "Extend substructure, superstructure and completion by 45 days"
            : "Lift shaft handover brought forward by 21 days",
          milestoneDates: demoDates[j][1],
          days: j ? 45 : 0,
          curve,
        },
        j ? "2028-02-14" : end,
        1,
      );
      let task = svc.submit(base);
      day(j ? "2026-12-13" : "2026-11-09");
      task = act(task, control);
      day(j ? "2026-12-15" : "2026-11-11");
      task = act(task, pm);
      if (!j) {
        day("2026-11-14");
        act(task, director);
        continue;
      }
      day("2026-12-16");
      act(
        task,
        finance,
        "Show the LD saved and the site overhead cost of the 45 days",
      );
      const caption = "EOT request acknowledged";
      evidence(deps, maker, base, caption, demoLetter(caption, r.p), 0);
      photos(maker, base, "River flooding", 12, "flood");
      day("2026-12-17");

      task = act(svc.submit(base), control);
      day("2026-12-18T04:10:00Z");
      act(task, pm);
      day("2026-11-30");
      const delay = svc.create(
        "DELAY",
        "Monsoon flooding of the river at the bridge site",
        {
          schedule: id,
          edition: 4,
          from: "2026-08-12",
          to: "2026-10-02",
          days: 52,
          impactDays: 45,
          cause: "Weather",
          responsibility: "Neutral",
        },
      );
      for (const [i, name] of [
        "Site diary - weather shutdown",
        caption,
        "Site closure notice",
      ].entries())
        evidence(deps, maker, delay, name, demoLetter(name, r.p), -i);
      photos(maker, delay, "Flood evidence", 12, "flood");
      approve(svc, delay, [pm, finance, "harish.v"]);
    }
    if (upgrade.has("NH44-B")) {
      const d = s.one(
        "SELECT id FROM plan_documents WHERE company_id=? AND project_id=? AND kind='DELAY' AND reference='DL/00009' AND deleted_at IS NULL",
        s.c,
        projects[1],
      );
      const caption = "Site closure notice";
      if (
        d &&
        !s.one(
          "SELECT 1 FROM core_record_files WHERE company_id=? AND entity_id=? AND caption=?",
          s.c,
          d.id,
          caption,
        )
      )
        evidence(
          deps,
          user("prasad.n"),
          d.id,
          caption,
          demoLetter(caption, projects[1]),
          -2,
        );
    }
    if (
      upgrade.has("LVR-A") &&
      !s.one(
        "SELECT id FROM plan_documents WHERE company_id=? AND project_id=? AND kind='DELAY' AND deleted_at IS NULL",
        s.c,
        projects[0],
      )
    ) {
      const d = s.one(
        "SELECT id FROM plan_documents WHERE company_id=? AND project_id=? AND kind='SCHEDULE' AND state='APPROVED' AND deleted_at IS NULL",
        s.c,
        projects[0],
      );
      if (d)
        data[0] = {
          svc: planning(deps, user("anitha.r"), projects[0]),
          id: d.id,
          pm: "ramesh.p",
        };
    }
    if (data[0]) {
      const { svc, id, pm } = data[0];
      day("2026-12-05");
      const delay = svc.create("DELAY", "Tower B drawing release", {
        schedule: id,
        from: "2026-11-01",
        to: "2026-11-03",
        days: 3,
        impactDays: 0,
        cause: "Drawing",
        responsibility: "Client",
      });
      approve(svc, delay, [pm, "harish.v"]);
    }
    for (const week of ["2026-12-07", "2026-12-14"])
      for (const [j, r] of data.entries()) {
        if (!r?.ids) continue;
        const { svc, ids, pm } = r,
          closed = week.endsWith("07");
        if (!closed && !j) {
          svc.number("WP", "reserved-100");
          svc.number("WP", "reserved-101");
        }
        day(week);
        const site = user(j ? "gopal.k" : "kiran.j");
        const wp = svc.create("WEEKLY", "Weekly plan week of " + week, {
          week,
          closed,
          recordedTo: closed ? "2026-12-13" : "2026-12-17",
          owner: site.name,
        });
        const misses = closed
          ? j
            ? [
                "Predecessor",
                "Predecessor",
                "Predecessor",
                "Predecessor",
                "Plant",
                "Plant",
                "Plant",
              ]
            : [
                "Material",
                "Material",
                "Material",
                "Material",
                "Labour",
                "Labour",
                "Labour",
                "Drawing",
                "Drawing",
              ]
          : [];
        svc.weekly(
          wp,
          ids.slice(0, j ? 24 : 50),
          misses,
          closed ? (j ? 17 : 41) : j ? 10 : 20,
        );
        approve(svc, wp, [j ? "srikanth.m" : "ramya.d", pm]);
        if (closed && !j)
          photos(site, wp, "Slab 10 Tower B cast 9 Dec 2026", 6, "slab");
        if (!closed && j)
          photos(site, wp, "Pile cap P7 reinforcement 16 Dec 2026", 4, "pier");
      }
    deliveries(s, deps);
    decemberSteel(s, deps, (t) => (at = t));
    return changes() - before;
  });
}
