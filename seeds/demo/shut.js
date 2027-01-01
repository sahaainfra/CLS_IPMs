// Shuttering of the two projects up to 18 Dec 2026, through the services. The
// counts of Lakeview are the owner's demo figures: 2,400 own plates, 1,800 own
// props, 600 cup-lock verticals and 900 ledgers on hire since 1 Oct, and 140
// hired props that stand idle since 6 Dec. Every cost, rate, date and name of a
// place is invented.
import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { withEngg } from "../../src/server/modules/engg/index.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import { withShut } from "../../src/server/modules/shut/index.js";
import { createBill } from "../../src/server/modules/shut/hireBills.js";
import { createItem } from "../../src/server/modules/shut/items.js";
import { createMove } from "../../src/server/modules/shut/moves.js";
import {
  createComponent,
  createPlace,
} from "../../src/server/modules/shut/places.js";
import { createSet } from "../../src/server/modules/shut/sets.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { lossType } from "../../src/shared/shuttering.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  slabs = lake + ".03.004",
  piles = bridge + ".03.002",
  photo = readFileSync(new URL("./challan.png", import.meta.url));
export function seedShutRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let clock = "";
    const changes = () => db.prepare("SELECT total_changes() AS n").get().n,
      before = changes(),
      deps = withShut(
        withInv(withEngg({ db, config, clock: () => Date.parse(clock) })),
      ),
      s = store(deps, { companyId: "CLS" }),
      who = (login) => s.person("CLS:" + login);
    if (s.one("SELECT 1 FROM shut_items WHERE company_id='CLS' LIMIT 1"))
      return 0;
    const at = (day, time = "09:30") => {
        clock = day + "T" + time + ":00+05:30";
      },
      partner = (code) =>
        s.one(
          "SELECT id FROM mdm_catalog WHERE company_id='CLS' AND page='partners' AND code=?",
          code,
        ).id,
      revision = (number, rev) =>
        s.one(
          "SELECT r.id FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no=? AND r.revision=?",
          number,
          rev,
        ).id,
      make = (call, login, body, ...key) =>
        call(deps, { actor: who(login), body }, ...key),
      // The keeper of each project.
      keeper = { [lake]: "naresh.p", [bridge]: "yadagiri.m" };
    const nos = (n) => n * 1000;
    let step = 0;
    const move = (projectId, kind, body, lines, picture = null) => {
      const key = "demo-shut-" + ++step,
        login = keeper[projectId];
      return make(
        createMove,
        login,
        {
          projectId,
          kind,
          day: clock.slice(0, 10),
          ...body,
          lines: lines.map(([item, n, more]) => ({
            itemId: item.id,
            quantityMilli: nos(n),
            ...more,
          })),
          ...(picture && {
            photos: [
              {
                purpose: picture,
                fileId: files(deps).generatedSitePhoto(
                  who(login),
                  { projectId, name: "shuttering.png", purpose: picture },
                  photo,
                  key + "-photo",
                ).id,
              },
            ],
          }),
        },
        key,
      );
    };
    at("2026-10-01");
    const item = (body) =>
        make(createItem, "naresh.p", { projectId: lake, unit: "NOS", ...body }),
      hired = (body) =>
        item({
          ownership: "RENTED",
          vendorId: partner("KEH"),
          agreementNo: "KEH/2026/41",
          rateBasis: "DAY",
          minimumDays: 30,
          ...body,
        }),
      plate = item({
        ownership: "OWN",
        code: "PLATE 600X1200",
        name: "Shuttering plate 600 × 1200",
        kind: "PLATE",
        areaMilli: 720,
        costPaise: 185000,
        boughtOn: "2025-04-10",
        lifeUses: 75,
      }),
      prop = item({
        ownership: "OWN",
        code: "PROP 3M",
        name: "Adjustable prop 3 m",
        kind: "PROP",
        costPaise: 115000,
        boughtOn: "2025-04-10",
        lifeUses: 200,
      }),
      vertical = hired({
        code: "CUP-V 3M KEH",
        name: "Cup-lock vertical 3 m, hired",
        kind: "CUP_VERTICAL",
        ratePaise: 120,
        damagePaise: 45000,
        lossPaise: 98000,
      }),
      ledger = hired({
        code: "CUP-L 1.2M KEH",
        name: "Cup-lock ledger 1.2 m, hired",
        kind: "CUP_LEDGER",
        ratePaise: 60,
        damagePaise: 18000,
        lossPaise: 42000,
      }),
      hiredProp = hired({
        code: "PROP 3M KEH",
        name: "Adjustable prop 3 m, hired",
        kind: "PROP",
        ratePaise: 150,
        damagePaise: 40000,
        lossPaise: 110000,
      });
    const place = (projectId, code, name, kind, wbsCode) =>
        make(createPlace, keeper[projectId], {
          projectId,
          code,
          name,
          kind,
          wbsCode,
        }).id,
      yard = place(lake, "LVR-SY", "Lakeview shuttering yard", "YARD"),
      slab13 = place(lake, "TB-S13", "Tower B, slab 13", "AREA", slabs),
      slab14 = place(lake, "TB-S14", "Tower B, slab 14", "AREA", slabs),
      level12 = place(lake, "TB-L12", "Tower B, level 12", "AREA", slabs),
      bridgeYard = place(bridge, "NH44-SY", "NH-44 shuttering yard", "YARD"),
      cap = place(bridge, "P7", "Pile cap P7", "AREA", piles),
      // The Site Engineer links the drawing: the Storekeeper does not read it.
      component = (placeId, code, name, revisionId, wbsCode = slabs) =>
        make(
          createComponent,
          wbsCode === piles ? "gopal.k" : "kiran.j",
          {
            projectId: wbsCode === piles ? bridge : lake,
            placeId,
            wbsCode,
            code,
            name,
            revisionId,
          },
        ).id;
    const slabDrawing = revision("LVR-STR-TB-112", "C"),
      columnDrawing = revision("LVR-STR-TB-208", "B"),
      s13 = component(slab13, "S13", "Slab 13", slabDrawing),
      s14 = component(slab14, "S14", "Slab 14", slabDrawing),
      columns = ["C01", "C02", "C03", "C04"].map((code) =>
        component(level12, code, "Column " + code, columnDrawing),
      );
    move(
      lake,
      "RECEIVE",
      { source: "HIRE", toPlaceId: yard, challanNo: "KEH-1187" },
      [
        [vertical, 640],
        [ledger, 900],
        [hiredProp, 140],
      ],
      "SHUT_PIECES",
    );
    at("2026-10-01", "11:00");
    move(lake, "RECEIVE", { source: "OPENING", toPlaceId: yard }, [
      [plate, 2400],
      [prop, 1800],
    ]);
    const slab = [
        [plate, 1000],
        [prop, 800],
        [vertical, 600],
        [ledger, 900],
      ],
      set = (code, name) =>
        make(createSet, "naresh.p", {
          projectId: lake,
          code,
          name,
          purpose: "One slab of Tower B",
          lines: slab.map(([i, n]) => ({
            itemId: i.id,
            quantityMilli: nos(n),
          })),
        }).id,
      setA = set("SHT-SLAB-A", "Slab shuttering set A");
    make(createSet, "naresh.p", {
      projectId: lake,
      code: "SHT-SLAB-B",
      name: "Slab shuttering set B",
      purpose: "One slab of Tower B, on our own props",
      lines: [
        { itemId: plate.id, quantityMilli: nos(1000) },
        { itemId: prop.id, quantityMilli: nos(900) },
      ],
    });
    // Eight plates came back from the repair shop before slab 13.
    at("2026-11-12");
    move(lake, "REPAIR", { fromPlaceId: yard }, [[plate, 8]]);
    at("2026-11-14");
    move(lake, "REPAIRED", { fromPlaceId: yard }, [
      [plate, 8, { repairPaise: 277400 }],
    ]);
    // 40 verticals went back on 19 Nov, after 49 days. The hirer billed them to the
    // end of the month all the same: 12 days too many.
    at("2026-11-19");
    move(
      lake,
      "RETURN",
      {
        fromPlaceId: yard,
        challanNo: "KEH-R-204",
        reason: "Counted and photographed, all good",
      },
      [[vertical, 40, { state: "READY" }]],
      "SHUT_PIECES",
    );
    at("2026-11-24");
    move(
      lake,
      "ISSUE",
      { fromPlaceId: yard, toPlaceId: slab13, setId: setA },
      [...slab, [hiredProp, 140]].map(([i, n]) => [i, n, { componentId: s13 }]),
    );
    // Slab 13 comes down. Its props of the hirer are not needed again.
    at("2026-12-06");
    move(lake, "DESHUTTER", { fromPlaceId: slab13, toPlaceId: yard }, [
      [plate, 988, { componentId: s13, outcome: "READY" }],
      [plate, 12, { componentId: s13, outcome: "REPAIR" }],
      ...[...slab.slice(1), [hiredProp, 140]].map(([i, n]) => [
        i,
        n,
        { componentId: s13, outcome: "READY" },
      ]),
    ]);
    at("2026-12-06", "15:00");
    move(
      lake,
      "ISSUE",
      { fromPlaceId: yard, toPlaceId: slab14, setId: setA },
      slab.map(([i, n]) => [i, n, { componentId: s14 }]),
    );
    at("2026-12-08");
    move(
      lake,
      "ISSUE",
      {
        fromPlaceId: yard,
        toPlaceId: level12,
        partnerId: partner("BHC"),
      },
      columns
        .slice(0, 3)
        .map((componentId) => [plate, 30, { componentId }]),
    );
    // The plates of the first column go on to the fourth one.
    at("2026-12-12");
    move(lake, "DESHUTTER", { fromPlaceId: level12, toPlaceId: yard }, [
      [plate, 30, { componentId: columns[0], outcome: "READY" }],
    ]);
    at("2026-12-12", "14:00");
    move(
      lake,
      "ISSUE",
      {
        fromPlaceId: yard,
        toPlaceId: level12,
        partnerId: partner("BHC"),
      },
      [[plate, 30, { componentId: columns[3] }]],
    );
    // Four plates of the repair heap are bent beyond repair.
    at("2026-12-15");
    const loss = move(
        lake,
        "LOSS",
        {
          fromPlaceId: yard,
          responsiblePartnerId: partner("BHC"),
          reason: "Bent when slab 13 came down",
        },
        [[plate, 4, { state: "REPAIR", outcome: "SCRAP" }]],
        "SHUT_DAMAGE",
      ),
      flow = workflow(deps);
    for (const [login, day] of [
      ["ramesh.p", "2026-12-15"],
      ["lakshmi.v", "2026-12-16"],
    ]) {
      at(day, "17:00");
      const approver = who(login),
        { taskId } = flow.protocol(approver, {
          docType: lossType,
          docId: loss.id,
        });
      flow.transition(
        approver,
        taskId,
        "act",
        { action: "approve", comment: "" },
        "demo-shut-loss-" + login,
      );
    }
    // The bridge has plates and props of its own.
    at("2026-11-02");
    move(bridge, "RECEIVE", { source: "OPENING", toPlaceId: bridgeYard }, [
      [plate, 480],
      [prop, 260],
    ]);
    const p7 = component(
      cap,
      "P7",
      "Pile cap P7",
      revision("NH44-STR-PC-07", "1"),
      piles,
    );
    at("2026-12-14");
    move(bridge, "ISSUE", { fromPlaceId: bridgeYard, toPlaceId: cap }, [
      [plate, 64, { componentId: p7 }],
    ]);
    // The bill of November, checked by the Storekeeper: rent only for the days
    // that the pieces were with us.
    at("2026-12-05", "11:00");
    const days = (n) => n * 1000;
    make(
      createBill,
      "naresh.p",
      {
        projectId: lake,
        kind: "RENT",
        vendorId: partner("KEH"),
        period: "2026-11",
        billNo: "KEH/INV/1126",
        billOn: "2026-12-02",
        cgstPaise: 409860,
        sgstPaise: 409860,
        lines: [
          { itemId: vertical.id, billedMilli: days(640 * 30), billedPaise: 2304000 },
          { itemId: ledger.id, billedMilli: days(900 * 30), billedPaise: 1620000 },
          { itemId: hiredProp.id, billedMilli: days(140 * 30), billedPaise: 630000 },
        ],
        // It waits as a draft for a look at the 12 days.
      },
      "demo-shut-bill-1126",
    );
    return changes() - before;
  });
}
