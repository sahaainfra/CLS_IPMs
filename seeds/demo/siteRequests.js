// Material that the work desk asked for, up to 18 Dec 2026: the cover blocks and the
// binding wire of both sites, and the steel of slab 14. npm run seed:demo writes it
// last; seedDemo() leaves it out, because its materials get lines of their own in the
// budget and in the plan, and the tests that need it ask for it here. All of it is
// invented, and every paper goes through the services of Stores.
import { siteDesk } from "./site.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import {
  acknowledgeIssue,
  createIssue,
} from "../../src/server/modules/inv/issues.js";
import { importStock } from "../../src/server/modules/inv/openingStock.js";
import {
  allocate,
  createRequisition,
} from "../../src/server/modules/inv/requisitions.js";
import { setItemRule } from "../../src/server/modules/inv/stores.js";
import { withPlant } from "../../src/server/modules/plant/index.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { openingType, reqType } from "../../src/shared/stores.js";
import { readFileSync } from "node:fs";
const lake = "LVR-A",
  bridge = "NH44-B",
  tmt = "TMT Fe550D · Reinforcement";
// Project, code, name, unit, work, quantity and rate in the budget.
const materials = [
  [lake, "ITM-08201", "Cover blocks 40 mm", "no.", ".04.002", 60000000, 600],
  [lake, "ITM-08202", "Binding wire 18 SWG", "kg", ".04.002", 6000000, 8200],
  [lake, null, "Shuttering plywood 12 mm", "no.", ".03.004", 2400000, 185000],
  [bridge, "ITM-08203", "Cover blocks 75 mm", "no.", ".03.002", 24000000, 1750],
  [bridge, "ITM-08204", "Binding wire 18 SWG", "kg", ".03.002", 3000000, 8000],
];
export function seedSiteRequestRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(
      db,
      config,
      (x) => withBudget(withProc(withInv(withPlant(x)))),
      { SRQ: "inv.req.create", ISS: "inv.issue.create" },
    ),
    { s, deps, who, at } = d,
    one = (sql, ...args) => s.one(sql, s.c, ...args),
    changes = () => s.one("SELECT total_changes() n").n,
    work = (reference) =>
      one("SELECT id FROM site_work_items WHERE company_id=? AND reference=?", reference)?.id;
  if (!work("WI-0103") || one("SELECT 1 FROM inv_requisitions WHERE company_id=? AND reference='SRQ-0021'"))
    return 0;
  const before = changes(),
    item = (project, name) =>
      one("SELECT id FROM mdm_items WHERE company_id=? AND project_id=? AND name=? AND deleted_at IS NULL", project, name).id,
    place = (code) => one("SELECT id FROM inv_stores WHERE company_id=? AND code=?", code).id;
  return atomic(db, () => {
    // ---------- the materials: master, budget, plan of December ----------
    at("2026-12-01 09:10");
    const clerk = store(deps, who("gopal.r"));
    for (const [project, code, name, unit, wbs, quantity, rate] of materials) {
      if (code) {
        const id = clerk.save("mdm_items", {
          project_id: project,
          code,
          name,
          hsn: "6810",
          gst_code: "GST18",
          in_use: 1,
        });
        clerk.save("mdm_item_profiles", { category: "Civil materials", unit }, null, id);
        setItemRule({ s: clerk }, { itemId: id, unit });
      }
      // The money comes from the line of the other materials, so the budget of the
      // project stays the same, in the revision in force and in the one on its way.
      const amount = (quantity / 1000) * rate;
      for (const other of s.all(
        "SELECT l.* FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id AND d.kind='BUDGET' AND d.state IN ('APPROVED','DRAFT','RETURNED','SUBMITTED','CHECKED') WHERE l.company_id=? AND l.project_id=? AND l.resource='Other contract materials' AND l.deleted_at IS NULL",
        s.c,
        project,
      )) {
        const {
            id: _i, company_id: _c, created_at: _a, created_by: _b, updated_at: _u, updated_by: _p, version: _v,
            ...line
          } = other,
          less = Object.fromEntries(
            ["amount_paise", "generated_paise", "rate_paise", "generated_rate_paise"]
              .filter((k) => other[k] !== null)
              .map((k) => [k, other[k] - amount]),
          );
        s.save("bud_lines", less, other);
        s.save("bud_lines", {
          ...line,
          wbs_code: project + wbs,
          resource: name,
          item_id: item(project, name),
          quantity_milli: quantity,
          generated_quantity_milli: quantity,
          unit,
          rate_paise: rate,
          generated_rate_paise: rate,
          amount_paise: amount,
          generated_paise: amount,
          sale_paise: 0,
        });
      }
    }
    const plan = one(
      "SELECT * FROM plan_material_plans WHERE company_id=? AND project_id=? AND month='2026-12' AND state='APPROVED' AND deleted_at IS NULL",
      lake,
    );
    for (const [, , name, unit, wbs, , rate] of materials.slice(0, 2)) {
      const quantity = unit === "kg" ? 500000 : 6000000;
      s.save("plan_material_lines", {
        project_id: lake,
        plan_id: plan.id,
        wbs_code: lake + wbs,
        item: name,
        quantity_milli: quantity,
        unit,
        amount_paise: (quantity / 1000) * rate,
        balance_paise: 0,
        gate_detail: JSON.stringify({ result: "Within budget" }),
      });
    }
    // ---------- what the stores had on the first day ----------
    const code = (project, name) => s.find("mdm_items", item(project, name)).code,
      stock = (project, storeCode, keeper, manager, rows) => {
        at("2026-12-01 10:00");
        const { document } = importStock(
          deps,
          who(keeper),
          {
            storeId: place(storeCode),
            asOf: "2026-12-01",
            dryRun: false,
            rows: rows.map(([name, quantity, unit, rate]) => ({
              store: storeCode,
              item: code(project, name),
              quantity,
              unit,
              rate,
            })),
          },
          "demo-desk-stock-" + project,
        );
        at("2026-12-01 11:30");
        d.approve(manager, openingType, document.id);
        at("2026-12-01 14:45");
        d.approve("lakshmi.v", openingType, document.id);
      };
    stock(lake, "LVR-YD", "naresh.p", "ramesh.p", [
      ["Cover blocks 40 mm", "8000", "no.", "6.00"],
      ["Binding wire 18 SWG", "600", "kg", "82.00"],
      [tmt, "8.000", "MT", "66950.00"],
    ]);
    stock(bridge, "NH44-MS", "yadagiri.m", "venkat.s", [
      ["Cover blocks 75 mm", "3000", "no.", "17.50"],
      ["Binding wire 18 SWG", "400", "kg", "80.00"],
    ]);
    // ---------- the requisitions ----------
    const ask = (number, login, workItem, projectId, storeCode, needBy, purpose, lines) => {
      d.number("SRQ", number);
      return createRequisition(
        deps,
        who(login),
        {
          projectId,
          storeId: place(storeCode),
          needBy,
          purpose,
          lines: lines.map(([wbs, name, quantityMilli]) => ({
            wbsCode: projectId + wbs,
            itemId: item(projectId, name),
            quantityMilli,
          })),
        },
        "demo-SRQ-" + number,
        { workItemId: work(workItem) },
      );
    };
    const keep = (login, made) =>
      allocate(deps, who(login), made.id, {
        lines: made.lines.map((l) => ({ lineId: l.id, quantityMilli: l.quantityMilli })),
      });
    // Slab 14: 7.700 MT, received at the slab on 15 Dec.
    at("2026-12-15 08:45");
    const bars = ask(13, "raju.b", "WI-0101", lake, "LVR-YD", "2026-12-15", "WI-0101 slab 14 TMT fixing", [
      [".04.002", tmt, 7700],
    ]);
    at("2026-12-15 09:00");
    d.approve("naresh.p", reqType, bars.id);
    at("2026-12-15 09:15");
    d.approve("ramesh.p", reqType, bars.id);
    at("2026-12-15 09:30");
    const kept = keep("naresh.p", bars);
    at("2026-12-15 09:45");
    d.number("ISS", 67);
    const slip = createIssue(
      deps,
      who("naresh.p"),
      {
        kind: "WBS",
        storeId: place("LVR-YD"),
        issuedTo: who("raju.b").userId,
        lines: [{ requisitionLineId: kept.lines[0].id, quantityMilli: 7700 }],
      },
      "demo-ISS-67",
    );
    at("2026-12-15 10:20");
    const photo = files(deps).generatedSitePhoto(
      who("raju.b"),
      { projectId: lake, name: "slab-14-bars.png", purpose: "RECEIVER", takenAt: "2026-12-15T04:45:00.000Z", lat: 17400000, lng: 78480000 },
      readFileSync(new URL("./service-after.png", import.meta.url)),
      "demo-ISS-67-photo",
    );
    acknowledgeIssue(deps, who("raju.b"), slip.id, { photoIds: [photo.id] }, "demo-ISS-67-ack");
    // In the plan, within the budget and small: nobody has to agree.
    at("2026-12-17 11:20");
    const blocks = ask(21, "raju.b", "WI-0103", lake, "LVR-YD", "2026-12-19", "WI-0103 cover blocks and binding wire", [
      [".04.002", "Cover blocks 40 mm", 3000000],
      [".04.002", "Binding wire 18 SWG", 250000],
    ]);
    at("2026-12-17 15:00");
    keep("naresh.p", blocks);
    // The bridge has no plan of the month, so its Project Manager is asked.
    at("2026-12-18 08:50");
    const cap = ask(22, "mahender.g", "WI-0203", bridge, "NH44-MS", "2026-12-19", "WI-0203 cover blocks and binding wire", [
      [".03.002", "Cover blocks 75 mm", 1200000],
      [".03.002", "Binding wire 18 SWG", 80000],
    ]);
    at("2026-12-18 09:10");
    d.approve("yadagiri.m", reqType, cap.id);
    return changes() - before;
  });
}
