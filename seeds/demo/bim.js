// The sample building of Lakeview: a small Staff Block (G+3) with assumed shapes.
// Its BOQ part stands outside the contract, so every figure of the project stays.
// The model files are samples made for these prompts, not a design.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withBim } from "../../src/server/modules/bim/index.js";
import { readHere } from "../../src/server/modules/bim/reading.js";
import { addVersion, createModel } from "../../src/server/modules/bim/models.js";
import { putSettings } from "../../src/server/modules/bim/options.js";
import { sendVersion } from "../../src/server/modules/bim/release.js";
import { provideFile } from "../../src/server/modules/bim/uploads.js";
import { provisionOutsidePart } from "../../src/server/modules/proj/outsideBoq.js";
import { withProjects } from "../../src/server/modules/proj/provision.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { projectsKey, releaseType } from "../../src/shared/bim.js";
const lake = "LVR-A",
  block = lake + ".90",
  building = "Staff Block";
export const sampleModel = (name) =>
  gunzipSync(
    readFileSync(new URL(`./bim-models/staff-block-${name}.ifc.gz`, import.meta.url)),
  );
// name, unit, quantity in thousandths, rate in rupees
const items = [
  ["RCC M30 in footings", "m³", 33000, 6200],
  ["RCC M30 in plinth beams", "m³", 12700, 6600],
  ["RCC M30 in columns", "m³", 33000, 7800],
  ["RCC M30 in beams", "m³", 50000, 7600],
  ["RCC M30 in floor and roof slabs, 150 mm", "m³", 112000, 7100],
  ["M10 ground floor bed, 100 mm", "m³", 19500, 4300],
  ["Formwork to columns", "m²", 366000, 620],
  ["Formwork to beams, sides and bottom", "m²", 545000, 590],
  ["Formwork to slab bottom", "m²", 675000, 560],
  ["Steel Fe 500D, cut, bent and placed", "t", 24500, 72000],
  ["200 mm AAC block, outer walls", "m³", 88000, 6100],
  ["150 mm AAC block, inner walls", "m³", 50000, 6200],
  ["200 mm CC block parapet", "m³", 10000, 5900],
  ["Aluminium windows, glazed", "m²", 144000, 4800],
  ["12 mm plaster inside", "m²", 1150000, 310],
  ["18 mm polymer plaster outside", "m²", 480000, 420],
  ["Painting inside, two coats", "m²", 1150000, 95],
  ["Excavation for footings", "m³", 240000, 260],
  ["Site clearance", "LS", 1000, 150000],
  ["RCC M30 in staircase and headroom", "m³", 14000, 7900],
];
export function seedBimRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  let now = 0;
  const deps = withBim(withProjects({ db, config, clock: () => now })),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    changes = () => s.one("SELECT total_changes() n").n;
  if (s.one("SELECT 1 FROM bim_models WHERE company_id=?", s.c)) return 0;
  const before = changes(),
    at = (time) => (now = Date.parse(time.replace(" ", "T") + ":00+05:30")),
    who = (login) => s.person("CLS:" + login),
    planner = who("anitha.r");
  return atomic(db, () => {
    at("2026-12-14 10:00");
    provisionOutsidePart(deps, planner, {
      projectId: lake,
      code: block,
      name: "Staff Block (sample, outside the contract)",
      reference: "BOQ-SAMPLE-90",
      title: "Sample, outside the contract",
      due: "2026-12-14",
      items: items.map(([name, unit, quantityMilli, rate], i) => ({
        code: block + "." + String(i + 1).padStart(3, "0"),
        name,
        unit,
        quantityMilli,
        ratePaise: rate * 100,
      })),
    });
    putSettings(deps, {
      actor: who("admin.cls"),
      body: {
        key: projectsKey,
        value: [lake],
        reason: "The sample building of Lakeview",
      },
    });
    const site = s.one(
        "SELECT id FROM proj_sites WHERE company_id=? AND project_id=? ORDER BY code LIMIT 1",
        s.c,
        lake,
      )?.id,
      author = s.one(
        "SELECT id FROM mdm_catalog WHERE company_id=? AND page='partners' AND code='SSC'",
        s.c,
      ).id,
      model = (title, discipline) =>
        createModel(deps, planner, {
          projectId: lake,
          title,
          building,
          siteId: site,
          discipline,
          authorId: author,
        }),
      version = (modelId, file, note) =>
        addVersion(
          deps,
          planner,
          modelId,
          {
            uploadId: provideFile(deps, planner, {
              modelId,
              name: `staff-block-${file}.ifc`,
              bytes: sampleModel(file),
            }),
            note,
          },
          "demo-bim-" + file,
        );
    at("2026-12-17 11:00");
    const main = model("Staff Block, structure and walls (sample model)", "COMBINED"),
      first = version(main, "rev-a", "First issue. Assumed shapes, not a design");
    at("2026-12-17 16:30");
    sendVersion(deps, { actor: planner, params: { id: first } }, "demo-bim-release");
    at("2026-12-18 09:40");
    const flow = workflow(deps),
      manager = who("ramesh.p"),
      { taskId } = flow.protocol(manager, { docType: releaseType, docId: first });
    flow.transition(
      manager,
      taskId,
      "act",
      { action: "approve", comment: "" },
      "demo-bim-approve",
    );
    at("2026-12-18 10:20");
    version(
      main,
      "rev-b",
      "Three ground floor columns are bigger, one inner wall is taken out",
    );
    at("2026-12-18 10:45");
    version(
      model("Staff Block, no quantities (sample model)", "COMBINED"),
      "no-quantities",
      "Trial: the same shapes without the stated quantities",
    );
    at("2026-12-18 11:00");
    version(
      model("Staff Block, services (sample model)", "MEP"),
      "services",
      "One soil pipe in 4 parts",
    );
    return changes() - before;
  });
}
// ERP-463: the sample files are read, as the server reads a new file. Here they are
// small, so it is done at once. The main model comes last: the sheet speaks of it then.
export function seedBimReading(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = withBim({ db, config, clock: () => Date.parse("2026-12-18T11:10:00+05:30") }),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    changes = () => s.one("SELECT total_changes() n").n,
    before = changes(),
    open = s.all(
      `SELECT v.id FROM bim_model_versions v JOIN bim_models m ON m.id=v.model_id
       WHERE v.company_id=? AND m.project_id=? AND v.file_name LIKE 'staff-block-%.ifc' AND v.sent=0 AND v.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM bim_jobs j WHERE j.version_id=v.id) ORDER BY m.title LIKE '%structure and walls%',m.title,v.version_no`,
      s.c,
      lake,
    );
  return atomic(db, () => {
    for (const { id } of open) readHere(deps, s.person("CLS:anitha.r"), id);
    return changes() - before;
  });
}
