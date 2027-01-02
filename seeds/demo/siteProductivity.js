// The output of Block C in the week of 18 Dec 2026 against its norm: shuttering at
// 78 % of the norm for three days and bar bending at 104 %. All of it is invented
// and goes through the services: two rate analyses with their approval, the norm
// that the Project Manager gives the work, three days of measurement and the hours
// of one machine. The names of the gangs are on no labour paper, so their people
// come from the measurement and no cost is booked for them.
// npm run seed:demo writes it after the measurement of siteMeasure.js. seedDemo()
// leaves it out, like the daily labour: the other pages are tested without it.
import { withEst } from "../../src/server/modules/est/index.js";
import { builder } from "../../src/server/modules/est/analysis.js";
import { estScope } from "../../src/server/modules/est/library.js";
import {
  saveSheet,
  sendSheet,
} from "../../src/server/modules/site/measures.js";
import {
  getMachines,
  getNorms,
  putMachine,
  putNorm,
} from "../../src/server/modules/site/productivityPages.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { measureType } from "../../src/shared/site.js";
import { siteDesk } from "./site.js";
const lake = "LVR-A",
  concrete = lake + ".03.004",
  steel = lake + ".04.002",
  // Title, unit, basis, lines: name, unit, kind, quantity for the basis, rate.
  analyses = [
    [
      "Shuttering of columns, slabs and beams",
      "m²",
      12000,
      [
        ["Carpenter", "day", "LABOUR", 500, 90000],
        ["Helper", "day", "LABOUR", 500, 65000],
      ],
      concrete,
    ],
    [
      "Cutting, bending and fixing TMT",
      "MT",
      1000,
      [
        ["Bar bender", "day", "LABOUR", 4000, 85000],
        ["Helper", "day", "LABOUR", 4000, 65000],
        ["Bar bending machine", "hour", "EQUIPMENT", 6000, 18000],
      ],
      steel,
    ],
  ],
  works = {
    shuttering: [concrete + "-BC-SH", "Shuttering, first floor · Block C", concrete, "m²", 1400000, "03.004-TB-S12"],
    bending: [steel + "-BC-BB", "Bar bending, first floor · Block C", steel, "MT", 12000, "04.002-TB-S14"],
  },
  // Day, sheet, m² by ten people (the norm is 120), MT by eight people (the norm is 1).
  days = [
    ["2026-12-14", 56, 93000, 1040],
    ["2026-12-15", 57, 94800, 1030],
    ["2026-12-16", 58, 93000, 1050],
  ];
export function seedSiteProductivityRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(db, config, withEst),
    { s, deps, who, at } = d,
    changes = () => s.one("SELECT total_changes() n").n;
  if (d.activity(works.shuttering[0]) || !d.activity(lake + ".03.004-TB-S12")) return 0;
  const before = changes();
  return atomic(db, () => {
    // ---------- the norms ----------
    at("2026-12-02 10:30");
    const estimator = who("lakshmi.k"),
      pm = who("ramesh.p"),
      norms = new Map();
    for (const [title, unit, basisMilli, lines, wbsCode] of analyses) {
      const g = estScope(deps, estimator, lake, "mdm.analyse.edit"),
        key = "demo-norm-" + wbsCode,
        body = {
          title,
          workItem: title,
          unit,
          basisMilli,
          scope: "Project",
          day: "2026-12-01",
          lines: lines.map(([label, lineUnit, type, quantityMilli, ratePaise]) => ({
            label,
            unit: lineUnit,
            type,
            quantityMilli,
            ratePaise,
          })),
        },
        { id } = builder(g, "new", body, "save", key),
        { version, source_code: code } = s.find("est_documents", id);
      builder(g, id, { version }, "submit", key + "-send");
      d.approve("ramesh.p", "MDM_RATE_ANALYSIS", id);
      norms.set(wbsCode, { code, unit });
    }
    // ---------- the work of Block C ----------
    const ids = {};
    for (const [name, [code, title, wbsCode, unit, quantity_milli, like]] of Object.entries(works)) {
      const { id: _, version: _v, company_id: _e, created_at: _a, updated_at: _b, created_by: _c, updated_by: _d, ...row } = s.find(
        "plan_activities",
        d.activity(lake + "." + like),
      );
      ids[name] = s.save("plan_activities", {
        ...row,
        code,
        title,
        wbs_code: wbsCode,
        unit,
        quantity_milli,
        starts: "2026-12-14",
        finish: "2026-12-31",
        state: "In progress",
        critical: 0,
        late: 0,
        progress_bp: 0,
      });
    }
    const site = s.one("SELECT id FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL", s.c, lake).id;
    for (const [day, number, area, tonnes] of days) {
      at(day + " 18:45");
      d.number("DMS", number);
      const key = "demo-output-" + number,
        row = (name, quantityMilli, crew, foreman, place) => ({
          activityId: ids[name],
          location: "Block C, " + place,
          quantityMilli,
          unit: works[name][3],
          crew,
          foreman,
          photoIds: [d.photo("raju.b", lake, `DMS-00${number}-${name}`, day + " 17:40")],
        }),
        { id } = saveSheet(
          deps,
          {
            actor: who("raju.b"),
            body: {
              projectId: lake,
              siteId: site,
              day,
              rows: [
                row("shuttering", area, 10, "Mallesh T", "columns first floor"),
                row("bending", tonnes, 8, "Srisailam V", "cutting yard"),
              ],
            },
          },
          key,
        );
      sendSheet(deps, { actor: who("raju.b"), params: { id } }, key + "-send");
      const next = day.slice(0, 8) + (Number(day.slice(8)) + 1);
      for (const [time, person] of [
        ["08:20", "kiran.j"],
        ["09:50", "ramesh.p"],
      ]) {
        at(next + " " + time);
        d.approve(person, measureType, id);
      }
    }
    // The next sheet follows the last one of 17 Dec.
    d.number("DMS", 63);
    // ---------- the norm of each work and the hours of the machine ----------
    at("2026-12-17 10:15");
    for (const row of getNorms(deps, { actor: pm, query: { projectId: lake } }).rows) {
      const norm = norms.get(row.wbsCode);
      if (norm?.unit === row.unit)
        putNorm(deps, {
          actor: pm,
          body: { projectId: lake, wbsCode: row.wbsCode, unit: row.unit, code: norm.code, version: 0 },
        });
    }
    const [log] = getMachines(deps, {
      actor: who("raju.b"),
      query: { projectId: lake, from: "2026-12-16", to: "2026-12-16" },
    }).rows;
    if (log)
      putMachine(deps, {
        actor: who("raju.b"),
        params: { id: log.id },
        body: { known: [], parts: [{ activityId: ids.bending, hoursMilli: log.workingMilli }] },
      });
    return changes() - before;
  });
}
