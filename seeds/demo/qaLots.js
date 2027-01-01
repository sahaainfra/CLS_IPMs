// The scenario of the lots of material up to 18 Dec 2026 (ERP-108): the test plans
// that the Quality Manager put in force, four receipts with their lots, and their
// tests. All of it is invented, and all of it goes through the services. It is not
// in the standard demo, because the receipts would change the pages of Stores and
// of the budget: tests/qa-test-tracker.test.js and e2e/qa-tests.spec.js load it.
import { readFileSync } from "node:fs";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { addPhoto, checkGrn, createGrn, postGrn } from "../../src/server/modules/inv/grns.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import { changeNeedsTest } from "../../src/server/modules/inv/needsTest.js";
import { withMdm } from "../../src/server/modules/mdm/service.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import { withQa } from "../../src/server/modules/qa/index.js";
import { lotRoutes } from "../../src/server/modules/qa/lots.js";
import { series } from "../../src/server/modules/qa/service.js";
import { putPlan } from "../../src/server/modules/qa/testPlans.js";
import {
  decideTest,
  materialResult,
  sendSample,
  takeSample,
} from "../../src/server/modules/qa/testSteps.js";
import { testRow } from "../../src/server/modules/qa/testTracker.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { examplePlans } from "../../src/shared/qaTests.js";
import { orderTest } from "../../src/server/modules/qa/tests.js";
import { packAndSend } from "./qaContract.js";
import { siteDesk } from "./site.js";
const lake = "LVR-A",
  bridge = "NH44-B";
const challan = readFileSync(new URL("./challan.png", import.meta.url));
const routes = Object.fromEntries(
  lotRoutes(testRow).map(([method, path, , fn]) => [method + " " + path, fn]),
);
export const certificateOf = routes["post /qa/lots/:id/certificate"],
  acceptLot = routes["post /qa/lots/:id/accept"],
  rejectLot = routes["post /qa/lots/:id/reject"];
export const lotsDesk = (db, config) => {
  const d = siteDesk(
    db,
    config,
    (x) => withQa(withMdm(withBudget(withProc(withInv(withCtr(x)))))),
    series,
  );
  return {
    ...d,
    call: (fn, login, body, params, key) =>
      fn(d.deps, { actor: d.who(login), body, params }, key),
  };
};
// An item that the item master of the demo does not have.
export function demoItem(d, projectId, code, name, unit, category_code) {
  const steward = store(d.deps, d.who("gopal.r")),
    old = steward.one("SELECT id FROM mdm_items WHERE company_id=? AND code=?", steward.c, code);
  if (old) return old.id;
  const id = steward.save("mdm_items", { project_id: projectId, name, code, in_use: 1 });
  steward.save("mdm_item_profiles", { category: "Material", unit, stock_unit: unit, category_code }, null, id);
  return id;
}
// A receipt of Stores without its order, posted by the Storekeeper.
export function receipt(d, { projectId, storeCode, itemCode, milli, vendor, challanNo, madeOn }) {
  const { deps, s } = d,
    keeper = d.who(projectId === lake ? "naresh.p" : "yadagiri.m"),
    key = "demo-lot-" + challanNo,
    { id } = createGrn(
      deps,
      keeper,
      {
        storeId: s.one("SELECT id FROM inv_stores WHERE company_id=? AND code=?", s.c, storeCode).id,
        withoutOrder: true,
        kind: "PO_TO_COME",
        vendorId: s.one("SELECT id FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=? AND deleted_at IS NULL", s.c, vendor).id,
        challanNo,
        vehicleNo: "TS 08 UB 5521",
        lines: [{ itemCode, deliveredMilli: milli, madeOn }],
      },
      key,
    ),
    photo = files(deps).generatedSitePhoto(
      keeper,
      { projectId, name: "challan.png", purpose: "CHALLAN" },
      challan,
      key + "-photo",
    );
  addPhoto(deps, keeper, id, { purpose: "CHALLAN", fileId: photo.id }, key + "-photo");
  postGrn(deps, keeper, id, key + "-post");
  // What comes by volume is measured by the Site Engineer first.
  if (s.find("inv_grns", id).state !== "POSTED")
    checkGrn(deps, d.who(projectId === lake ? "kiran.j" : "gopal.k"), id, { comment: "Measured in the tippers" }, key + "-check");
  return s.one(
    "SELECT t.* FROM qa_material_lots t JOIN inv_grn_lines l ON l.id=t.grn_line_id WHERE t.company_id=? AND l.grn_id=?",
    s.c,
    id,
  );
}
export const plan = (material) => {
  const { unit, ...p } = examplePlans.find((x) => x.material === material);
  return { windowDays: 7, unit, ...p };
};
// decided: with the decision of 18 Dec about LOT-0032.
export function seedQaLots(db, config, { decided = true } = {}) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = lotsDesk(db, config),
    { s, at, call, deps, who } = d,
    changes = () => s.one("SELECT total_changes() n").n;
  if (s.one("SELECT 1 FROM qa_material_lots WHERE company_id=?", s.c)) return 0;
  const before = changes();
  return atomic(db, () => {
    const row = (table, id) => s.find(table, id),
      technician = (projectId) => (projectId === lake ? "prakash.t" : "yusuf.m"),
      engineer = (projectId) => (projectId === lake ? "sunitha.k" : "rajesh.v"),
      picture = (login, projectId, name, time) => d.photo(login, projectId, name, time);
    // ---------- the plans ----------
    at("2026-12-10 11:00");
    const brick = demoItem(d, lake, "BLK-00901", "Fly ash bricks 230 mm", "NOS", "BLK"),
      cement = demoItem(d, bridge, "CEM-00902", "Cement OPC 53 grade", "t", "CEM"),
      sand = demoItem(d, bridge, "AGG-00903", "River sand", "m³", "AGG"),
      force = (projectId, material, more) =>
        call(putPlan, "murali.d", {
          projectId,
          ...plan(material),
          reason: "Agreed with the client for this project",
          ...more,
        });
    for (const projectId of [lake, bridge])
      force(projectId, "TMT", {
        categoryCode: "STL",
        lines: plan("TMT").lines.map((l) => (l.place === "LAB" ? { ...l, dueDays: 4 } : l)),
      });
    force(lake, "BRICK", { categoryCode: "BLK" });
    force(bridge, "CEMENT", { categoryCode: "CEM" });
    force(bridge, "SAND", { itemIds: [sand] });
    // Cement and steel need a test already. The Quality Manager adds these two.
    for (const [projectId, itemCode] of [[lake, "BLK-00901"], [bridge, "AGG-00903"]])
      changeNeedsTest(deps, who("murali.d"), {
        projectId,
        itemCode,
        needsTest: true,
        reason: "Tested before it is used, as agreed",
      });
    d.number("LOT", 29);
    // ---------- the steps ----------
    const testsOf = (lot) =>
        s.all("SELECT * FROM qa_tests WHERE company_id=? AND lot_id=? ORDER BY rowid", s.c, lot.id),
      sample = (lot, time) => {
        for (const t of testsOf(lot)) {
          at(time);
          const login = technician(t.project_id);
          call(
            takeSample,
            login,
            {
              version: t.version,
              sampledOn: time.slice(0, 10),
              photoIds: [picture(login, t.project_id, "sample-" + t.reference.replace("/", "-"), time)],
            },
            { kind: "material", id: t.id },
            "demo-sample-" + t.id,
          );
        }
      },
      send = (lot, keys, time, labReference) => {
        for (const t of testsOf(lot).filter((x) => keys.includes(x.line_key))) {
          at(time);
          call(
            sendSample,
            technician(t.project_id),
            { version: t.version, laboratoryId: "SSTL", sentOn: time.slice(0, 10), labReference },
            { kind: "material", id: t.id },
            "demo-send-" + t.id,
          );
        }
      },
      result = (lot, line, time, body, approve) => {
        const t = testsOf(lot).find((x) => x.line_key === line),
          login = technician(t.project_id);
        at(time);
        call(
          materialResult,
          login,
          {
            version: t.version,
            testedOn: time.slice(0, 10),
            values: {},
            passed: true,
            ...(t.sent_on && {
              reportFileId: picture(login, t.project_id, "report-" + t.reference.replace("/", "-"), time),
            }),
            ...body,
          },
          { id: t.id },
          "demo-lot-result-" + t.id,
        );
        for (const [person, when] of [[engineer(t.project_id), approve[0]], ["murali.d", approve[1]]]) {
          at(when);
          call(
            decideTest,
            person,
            { action: "approve", version: row("qa_tests", t.id).version },
            { kind: "material", id: t.id },
            `demo-lot-step-${t.id}-${person}`,
          );
        }
      },
      certificate = (lot, time, body) => {
        at(time);
        const login = technician(lot.project_id);
        call(
          certificateOf,
          login,
          {
            version: row("qa_material_lots", lot.id).version,
            fileId: picture(login, lot.project_id, "certificate-" + lot.reference, time),
            ...body,
          },
          { id: lot.id },
        );
      };
    // ---------- LOT-0029, cement for NH-44 ----------
    at("2026-12-14 10:30");
    const cementLot = receipt(d, { projectId: bridge, storeCode: "NH44-MS", itemCode: "CEM-00902", milli: 20000, vendor: "KCD", challanNo: "KCD/2291", madeOn: "2026-12-07" });
    certificate(cementLot, "2026-12-14 12:00", { certificateNo: "MTC/53/4471", brand: "OPC 53, week 50", batchNo: "W50/26" });
    sample(cementLot, "2026-12-14 12:30");
    send(cementLot, ["SETTING", "DAY3", "DAY7", "DAY28", "FINENESS"], "2026-12-14 16:00", "SSTL/1412");
    // ---------- LOT-0030, river sand for NH-44 ----------
    at("2026-12-15 11:00");
    const sandLot = receipt(d, { projectId: bridge, storeCode: "NH44-MS", itemCode: "AGG-00903", milli: 120000, vendor: "SKA", challanNo: "SKA/1302" });
    sample(sandLot, "2026-12-15 12:00");
    // ---------- LOT-0031, steel for Lakeview ----------
    at("2026-12-15 15:00");
    const steelCode = s.one("SELECT code FROM mdm_items WHERE company_id=? AND project_id=? AND name='TMT Fe550D · Reinforcement'", s.c, lake).code,
      steelLot = receipt(d, { projectId: lake, storeCode: "LVR-MS", itemCode: steelCode, milli: 18200, vendor: "DTT", challanNo: "DTT/0877" });
    certificate(steelLot, "2026-12-15 15:40", { certificateNo: "MTC/550D/8812", brand: "Fe550D, 16 mm", batchNo: "Heat H-26-4417" });
    sample(steelLot, "2026-12-15 16:00");
    // ---------- LOT-0032, bricks for Lakeview ----------
    at("2026-12-15 17:00");
    const brickLot = receipt(d, { projectId: lake, storeCode: "LVR-MS", itemCode: "BLK-00901", milli: 40000000, vendor: "TILES", challanNo: "FAB/0310" });
    sample(brickLot, "2026-12-15 17:30");
    // The order of the laboratory and the sealed package (ERP-109).
    at("2026-12-15 17:45");
    d.number("TRQ", 32);
    const order = call(
      orderTest,
      "sunitha.k",
      {
        projectId: lake,
        title: "Steel bars of LOT-0031",
        kind: "MATERIAL",
        samples: 3,
        laboratoryId: "SSTL",
        amountPaise: 450000,
        dueOn: "2026-12-19",
      },
      undefined,
      "demo-trq-32",
    );
    packAndSend(d, "prakash.t", {
      no: "TPS-0011",
      projectId: lake,
      orderId: order.id,
      tests: testsOf(steelLot).filter((t) => t.place === "LAB").map((t) => ({ kind: "material", id: t.id })),
      title: "LOT-0031, TMT 16 mm",
      testAsked: "Tensile strength, elongation and bend",
      pieces: 3,
      pieceUnit: "bars",
      element: "LOT-0031",
      sealNo: "S-2201",
      packed: "2026-12-15 18:00",
      sent: "2026-12-16 10:00",
      carrier: "Site vehicle, Ramulu",
      atLab: "2026-12-16 13:00",
    });
    d.number("TPS", 14);
    send(brickLot, ["STRENGTH", "WATER"], "2026-12-16 10:10", "SSTL/1431");
    result(steelLot, "WEIGHT", "2026-12-16 11:00", { values: { WEIGHT: 1580 } }, ["2026-12-16 12:00", "2026-12-16 17:00"]);
    result(sandLot, "SILT", "2026-12-16 15:00", { values: { SILT: 9500 } }, ["2026-12-16 16:00", "2026-12-17 09:30"]);
    at("2026-12-17 09:40");
    call(
      rejectLot,
      "murali.d",
      {
        version: row("qa_material_lots", sandLot.id).version,
        reason: "Silt content 9.50 %, the limit of the plan is 8.00 %",
        next: "RETURN",
      },
      { id: sandLot.id },
      "demo-lot-30",
    );
    result(brickLot, "STRENGTH", "2026-12-17 14:00", { values: { STRENGTH: 8400 } }, ["2026-12-17 16:00", "2026-12-18 09:00"]);
    result(brickLot, "WATER", "2026-12-17 14:10", { values: { WATER: 14200 } }, ["2026-12-17 16:05", "2026-12-18 09:02"]);
    result(brickLot, "SIZE", "2026-12-17 14:20", {}, ["2026-12-17 16:10", "2026-12-18 09:04"]);
    result(cementLot, "SETTING", "2026-12-17 14:50", { values: { INITIAL: 145000, FINAL: 260000 } }, ["2026-12-17 16:25", "2026-12-17 17:25"]);
    result(cementLot, "DAY3", "2026-12-17 15:00", { values: { STRENGTH: 29000 } }, ["2026-12-17 16:30", "2026-12-17 17:30"]);
    at("2026-12-17 17:40");
    call(
      acceptLot,
      "murali.d",
      {
        version: row("qa_material_lots", cementLot.id).version,
        reason: "Certificate and 3-day strength are good; the 7-day result follows on 21 Dec",
      },
      { id: cementLot.id },
    );
    if (decided) {
      at("2026-12-18 09:10");
      call(acceptLot, "murali.d", { version: row("qa_material_lots", brickLot.id).version }, { id: brickLot.id });
    }
    void [brick, cement];
    return changes() - before;
  });
}
