import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import {
  addPhoto,
  checkGrn,
  createGrn,
  postGrn,
} from "../../src/server/modules/inv/grns.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import {
  importStock,
  listOpening,
} from "../../src/server/modules/inv/openingStock.js";
import {
  setItemRule,
  setLevel,
  setUpStore,
  storesOf,
} from "../../src/server/modules/inv/stores.js";
import {
  atomic,
  offset,
  store,
} from "../../src/server/modules/updates/store.js";
import { factorFrom, saveUnits } from "../../src/server/modules/mdm/units.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { openingType } from "../../src/shared/stores.js";
import { seedIssueRows } from "./inv-work.js";
// Every quantity, rate and date here is invented demo data.
const tmt = "TMT Fe550D · Reinforcement",
  scrap = "TMT scrap and cut pieces",
  // The bags were made in week 46, from 9 to 15 Nov. The first day counts.
  week46 = "2026-11-09";
const sites = [
  {
    projectId: "LVR-A",
    keeper: "naresh.p",
    pm: "ramesh.p",
    stores: [
      ["LVR-MS", "Lakeview main store", "MAIN"],
      ["LVR-YD", "Lakeview aggregate yard", "YARD"],
    ],
    // Item, unit, days it lasts, what its cut pieces are.
    items: [
      [scrap, "MT"],
      [tmt, "MT", null, scrap],
      // 20 bags are a tonne, as the purchase of the cement says.
      ["Cement OPC 53 grade", "t", 90, null, [["bag", "0.05"]]],
      ["20 mm aggregate", "m³"],
      ["M-sand", "m³"],
      ["Shuttering plywood 12 mm", "no."],
    ],
    levels: [
      ["LVR-MS", "Cement OPC 53 grade", 150000, 14],
      ["LVR-YD", "M-sand", 80000, 7],
      ["LVR-MS", tmt, 10000, null],
    ],
    stock: [
      ["LVR-MS", tmt, "38.420", "66950.00"],
      [
        "LVR-MS",
        "Cement OPC 53 grade",
        "412.000",
        "6240.00",
        { madeOn: week46 },
      ],
      ["LVR-YD", "20 mm aggregate", "160.000", "1450.00"],
      ["LVR-YD", "M-sand", "210.000", "1120.00"],
      [
        "LVR-MS",
        "Shuttering plywood 12 mm",
        "140.000",
        "1850.00",
        { lastMovedOn: "2026-08-20" },
      ],
    ],
  },
  {
    projectId: "NH44-B",
    keeper: "yadagiri.m",
    pm: "venkat.s",
    stores: [
      ["NH44-MS", "NH-44 main store", "MAIN"],
      ["NH44-FT1", "NH-44 diesel tank T-1", "FUEL"],
    ],
    items: [
      [scrap, "MT"],
      [tmt, "MT", null, scrap],
      ["Bulk cement", "t", 90],
      ["HSD diesel", "L"],
      ["GI pipe 50 mm", "m"],
    ],
    levels: [
      ["NH44-MS", "Bulk cement", 100000, null],
      ["NH44-MS", tmt, 5000, null],
      ["NH44-FT1", "HSD diesel", 2000000, null],
    ],
    stock: [
      ["NH44-MS", tmt, "18.600", "61800.00"],
      ["NH44-MS", "Bulk cement", "320.000", "6050.00", { madeOn: week46 }],
      ["NH44-FT1", "HSD diesel", "9800.000", "89.40"],
      [
        "NH44-MS",
        "GI pipe 50 mm",
        "120.000",
        "410.00",
        { lastMovedOn: "2025-06-02", reduction: "9840.00" },
      ],
    ],
  },
];
// Cement and steel need a test. A demo item whose code does not begin with the
// code of its category is given the category here.
const tested = ["CEM", "STL"],
  given = [
    ["LVR-A", tmt, "STL"],
    ["LVR-A", "20 mm aggregate", "AGG"],
    ["LVR-A", "M-sand", "AGG"],
    ["NH44-B", tmt, "STL"],
    ["NH44-B", "Bulk cement", "CEM"],
    ["NH44-B", "GI pipe 50 mm", "PIP"],
  ];
// The loads of PO-0398. The third came a day early and has no challan photo.
const receipts = [
  ["2026-12-05", "2026-12-05T10:20:00Z", 280000, 280000, "SKA/1187"],
  ["2026-12-12", "2026-12-12T10:05:00Z", 280000, 276200, "SKA/1243"],
  ["2026-12-19", "2026-12-18T05:40:00Z", 140000, 140000, "SKA/1291"],
];
const challan = readFileSync(new URL("./challan.png", import.meta.url));
export function seedGrnRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-11-30T05:00:00Z";
    const deps = withBudget(
        withProc(withInv({ db, config, clock: () => Date.parse(at) })),
      ),
      s = store(deps, { companyId: "CLS" }),
      person = (login) => s.person("CLS:" + login),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    const steward = store(deps, person("gopal.r"));
    for (const c of s.all(
      `SELECT * FROM mdm_catalog WHERE company_id=? AND page='categories' AND code IN ('${tested.join("','")}') AND needs_test IS NULL AND deleted_at IS NULL`,
      s.c,
    ))
      steward.save("mdm_catalog", { needs_test: 1 }, c);
    for (const [project, name, category_code] of given) {
      const p = s.one(
        "SELECT p.* FROM mdm_item_profiles p JOIN mdm_items i ON i.id=p.id WHERE i.company_id=? AND i.project_id=? AND i.name=? AND i.deleted_at IS NULL",
        s.c,
        project,
        name,
      );
      if (p && !p.category_code)
        steward.save("mdm_item_profiles", { category_code }, p);
    }
    const keeper = person("naresh.p"),
      yard = s.one(
        "SELECT id FROM inv_stores WHERE company_id=? AND code='LVR-YD'",
        s.c,
      );
    for (const [i, row] of receipts.entries()) {
      const [dueOn, time, deliveredMilli, acceptedMilli, challanNo] = row,
        key = "demo-GRN-" + (i + 1);
      const load = s.one(
        `SELECT x.id,l.order_id FROM proc_order_schedules x JOIN proc_order_lines l ON l.id=x.order_line_id JOIN proc_orders o ON o.id=l.order_id
         WHERE x.company_id=? AND o.reference='PO-0398' AND x.due_on=? AND x.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM inv_grn_lines g WHERE g.schedule_id=x.id)`,
        s.c,
        dueOn,
      );
      if (!load) continue;
      // What was issued before this load came.
      seedIssueRows(db, config, offset(dueOn, i === 2 ? -2 : -1));
      at = time;
      const { id } = createGrn(
        deps,
        keeper,
        {
          storeId: yard.id,
          orderId: load.order_id,
          challanNo,
          challanDate: time.slice(0, 10),
          vehicleNo: "TS 08 UB " + (4410 + i),
          lines: [{ scheduleId: load.id, deliveredMilli, acceptedMilli }],
        },
        key,
      );
      // The third load waits for its photo.
      if (i === 2) continue;
      const photo = files(deps).generatedSitePhoto(
        keeper,
        { projectId: "LVR-A", name: "challan.png", purpose: "CHALLAN" },
        challan,
        key + "-photo",
      );
      addPhoto(
        deps,
        keeper,
        id,
        { purpose: "CHALLAN", fileId: photo.id },
        key + "-photo",
      );
      postGrn(deps, keeper, id, key + "-post");
      at = time.replace(/T.*/, "T11:00:00Z");
      checkGrn(
        deps,
        person("kiran.j"),
        id,
        { comment: "Measured in the tippers" },
        key + "-check",
      );
    }
    return count() - before;
  });
}
export function seedInvRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-11-30T05:00:00Z";
    const deps = withInv({ db, config, clock: () => Date.parse(at) }),
      s = store(deps, { companyId: "CLS" }),
      person = (login) => s.person("CLS:" + login),
      f = workflow(deps);
    const count = () => s.one("SELECT total_changes() n").n,
      before = count();
    for (const site of sites) {
      at = "2026-11-30T05:00:00Z";
      const { projectId } = site,
        keeper = person(site.keeper),
        g = { deps, actor: keeper, s: store(deps, keeper), projectId };
      const item = (name) => {
        const row = s.one(
          "SELECT id,code FROM mdm_items WHERE company_id=? AND project_id=? AND name=? AND deleted_at IS NULL",
          s.c,
          projectId,
          name,
        );
        if (!row) throw Error("The demo item is missing: " + name);
        return row;
      };
      // The tank of the machinery pages is the diesel store of the project.
      const tank = s.one(
        "SELECT id FROM proj_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY id",
        s.c,
        projectId,
      ).id;
      for (const [code, name, kind] of site.stores)
        setUpStore(g, {
          code,
          name,
          kind,
          storekeeperId: keeper.userId,
          siteStoreId: kind === "FUEL" ? tank : null,
        });
      const units = new Map();
      for (const [name, unit, shelfLifeDays, cut, others] of site.items) {
        units.set(name, unit);
        setItemRule(g, {
          itemId: item(name).id,
          unit,
          shelfLifeDays,
          scrapItemId: cut && item(cut).id,
        });
        if (others)
          saveUnits(
            deps,
            g.s,
            item(name),
            others.map(([other, factor]) => ({
              unit: other,
              factor: factorFrom(factor),
            })),
          );
      }
      const stores = storesOf(g),
        place = (code) => stores.find((r) => r.code === code).id;
      for (const [code, name, minimumMilli, leadDays] of site.levels)
        setLevel(g, {
          storeId: place(code),
          itemId: item(name).id,
          minimumMilli,
          leadDays,
        });
      if (listOpening(deps, keeper, projectId).rows.length) continue;
      at = "2026-12-01T03:30:00Z";
      const { document } = importStock(
        deps,
        keeper,
        {
          storeId: stores[0].id,
          asOf: "2026-12-01",
          dryRun: false,
          rows: site.stock.map(([code, name, quantity, rate, more]) => ({
            store: code,
            item: item(name).code,
            quantity,
            unit: units.get(name),
            rate,
            ...more,
          })),
        },
        "demo-OPS-" + projectId,
      );
      for (const [who, time] of [
        [person(site.pm), "05:30:00"],
        [person("lakshmi.v"), "09:00:00"],
      ]) {
        at = "2026-12-01T" + time + "Z";
        const { taskId } = f.protocol(who, {
          docType: openingType,
          docId: document.id,
        });
        f.transition(
          who,
          taskId,
          "act",
          { action: "approve", comment: "Agrees with the count sheets" },
          "demo-OPS-" + projectId + "-" + who.userId,
        );
      }
    }
    return count() - before;
  });
}
