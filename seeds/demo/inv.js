import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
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
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { openingType } from "../../src/shared/stores.js";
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
      ["Cement OPC 53 grade", "t", 90],
      ["20 mm aggregate", "m³"],
      ["M-sand", "m³"],
      ["Shuttering plywood 12 mm", "no."],
    ],
    levels: [
      ["LVR-MS", "Cement OPC 53 grade", 150000, 14],
      ["LVR-YD", "M-sand", 80000, 7],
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
    levels: [],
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
      for (const [name, unit, shelfLifeDays, cut] of site.items) {
        units.set(name, unit);
        setItemRule(g, {
          itemId: item(name).id,
          unit,
          shelfLifeDays,
          scrapItemId: cut && item(cut).id,
        });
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
