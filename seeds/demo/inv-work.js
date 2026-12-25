import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { repository } from "../../src/server/modules/core/numbering/repository.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import {
  acknowledgeIssue,
  createIssue,
} from "../../src/server/modules/inv/issues.js";
import {
  allocate,
  createRequisition,
} from "../../src/server/modules/inv/requisitions.js";
import {
  countLine,
  createCount,
  submitCount,
} from "../../src/server/modules/inv/counts.js";
import { createReconciliation } from "../../src/server/modules/inv/reconciliations.js";
import { recordScrap } from "../../src/server/modules/inv/scraps.js";
import { createGatePass } from "../../src/server/modules/inv/gatePasses.js";
import {
  createTransfer,
  dispatchTransfer,
} from "../../src/server/modules/inv/transfers.js";
import { writeEntry } from "../../src/server/modules/plant/entries.js";
import { withPlant } from "../../src/server/modules/plant/index.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import {
  atomic,
  offset,
  store,
} from "../../src/server/modules/updates/store.js";
import {
  gatepassType,
  reqType,
  transferType,
} from "../../src/shared/stores.js";
// What the sites asked for and took. Every quantity and date is invented demo
// data.
const tmt = "TMT Fe550D · Reinforcement";
// The tools a seed of Stores works with: a clock, the people, the approvals
// and the next number of a series.
function desk(db, config) {
  let at = "2026-12-01T05:00:00Z";
  const deps = withBudget(
      withProc(withInv(withPlant({ db, config, clock: () => Date.parse(at) }))),
    ),
    s = store(deps, { companyId: "CLS" }),
    person = (login) => s.person("CLS:" + login),
    f = workflow(deps);
  return {
    deps,
    s,
    person,
    setTime: (t) => (at = t),
    number(prefix, n) {
      const repo = repository(
          db,
          person("sridhar.v"),
          new Date(at).toISOString(),
        ),
        series = repo.series(prefix),
        counter = repo.counter(series.id, "", "");
      if (counter) repo.advanceCounter(counter, {}, n);
      repo.advanceSeries(series, n);
    },
    decide(docType, doc, login, time, comment) {
      at = time;
      const who = person(login),
        { taskId } = f.protocol(who, { docType, docId: doc.id });
      f.transition(
        who,
        taskId,
        "act",
        { action: "approve", comment },
        "demo-" + doc.reference + "-" + login,
      );
    },
    storeId: (code) =>
      s.one(
        "SELECT id FROM inv_stores WHERE company_id=? AND code=?",
        s.c,
        code,
      ).id,
    itemId: (project, name) =>
      s.one(
        "SELECT id FROM mdm_items WHERE company_id=? AND project_id=? AND name=? AND deleted_at IS NULL",
        s.c,
        project,
        name,
      ).id,
  };
}
const samplePhoto = readFileSync(new URL("./challan.png", import.meta.url));
// What left the stores until 17 Dec 2026. The first slips are steel of two
// slabs, then one slip a day for each batching plant, the steel of a pier and
// the diesel of the machines. The numbers belong to the kinds, so each slip is
// made with its own number and all of them in the order of their days.
const cementOf = { "LVR-A": "Cement OPC 53 grade", "NH44-B": "Bulk cement" },
  plantWork = { "LVR-A": "LVR-A.01", "NH44-B": "NH44-B.01" },
  days = Array.from({ length: 17 }, (_, i) => i),
  onDay = (i) => offset("2026-12-01", i);
// Litres of each fill and the days it was given. The meter runs on evenly.
const fills = [
  ["EX-4", 195000, [0, 1, 3, 4, 6, 7, 9, 10, 13, 14], 2180000, 9000],
  ["EX-4", 180000, [16], 2276000, 0],
  ["TP-08", 200000, [1, 4, 7, 9, 11, 15], 48210000, 310000],
  ["EQ-05", 195000, [0, 3, 6, 9, 12, 15], 61400000, 280000],
  ["EQ-15", 270000, [1, 4, 6, 9, 12, 14], 3120000, 40000],
];
function slips() {
  const steel = [
    [1, 1, "LVR-A", "LVR-MS", "LVR-A.04.002", 14400, "Slab 12 Tower B", 1],
    [2, 2, "LVR-A", "LVR-MS", "LVR-A.04.002", 12400, "Slab 13 Tower B", 2],
    [20, 8, "NH44-B", "NH44-MS", "NH44-B.02", 9400, "Pier P6 shaft", 3],
  ].map(
    ([number, i, projectId, code, wbsCode, quantityMilli, purpose, req]) => ({
      number,
      day: onDay(i),
      projectId,
      steel: { code, wbsCode, quantityMilli, purpose, req },
    }),
  );
  const last = (i, each, rest) => (i === 16 ? rest : each);
  const plant = days.flatMap((i) => [
    {
      number: 3 + i,
      day: onDay(i),
      projectId: "LVR-A",
      plant: [
        ["LVR-MS", "Cement OPC 53 grade", last(i, 18700, 18800)],
        ["LVR-YD", "20 mm aggregate", last(i, 32000, 36000)],
        ["LVR-YD", "M-sand", last(i, 10300, 11200)],
      ],
    },
    {
      number: 21 + i,
      day: onDay(i),
      projectId: "NH44-B",
      plant: [["NH44-MS", cementOf["NH44-B"], last(i, 8700, 8800)]],
    },
  ]);
  const diesel = fills
    .flatMap(([tag, litres, on, meter, step]) =>
      on.map((i, k) => ({
        day: onDay(i),
        projectId: "NH44-B",
        fuel: { tag, litres, meter: meter + k * step },
      })),
    )
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((r, i) => ({ number: 38 + i, ...r }));
  return [...steel, ...plant, ...diesel].sort(
    (a, b) => a.day.localeCompare(b.day) || a.number - b.number,
  );
}
// Makes the slips up to a day. The receipts of the demo call it between their
// loads, so that the item card reads in the order of the days.
export function seedIssueRows(
  db,
  config = loadConfig(process.env),
  upTo = "2026-12-17",
) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const d = desk(db, config),
      { deps, s, person, setTime } = d,
      count = () => s.one("SELECT total_changes() n").n,
      before = count(),
      keeper = { "LVR-A": "naresh.p", "NH44-B": "yadagiri.m" };
    for (const slip of slips()) {
      const { number, day, projectId } = slip,
        reference = "ISS-" + String(number).padStart(4, "0"),
        key = "demo-" + reference,
        who = person(keeper[projectId]);
      if (day > upTo || has(s, "inv_issue_slips", reference)) continue;
      const body = slip.steel
        ? allocatedSteel(d, slip, who)
        : slip.plant
          ? {
              kind: "PLANT",
              storeId: d.storeId(slip.plant[0][0]),
              plantId: "CLS:" + projectId + ":rmc:plants",
              lines: slip.plant.map(([code, name, quantityMilli]) => ({
                storeId: d.storeId(code),
                itemId: d.itemId(projectId, name),
                wbsCode: plantWork[projectId],
                quantityMilli,
              })),
            }
          : {
              kind: "MACHINE",
              storeId: d.storeId("NH44-FT1"),
              machineId: "CLS:NH44-B:machine:" + slip.fuel.tag,
              issuedTo: "CLS:srinu.m",
              meterMilli: slip.fuel.meter,
              operator: "Operator of " + slip.fuel.tag,
              lines: [
                {
                  itemId: d.itemId(projectId, "HSD diesel"),
                  quantityMilli: slip.fuel.litres,
                },
              ],
            };
      // The stock before the ERP was approved at 2.30 pm of the first day.
      const hour = day === "2026-12-01" ? "T10" : "T04";
      setTime(day + hour + ":30:00Z");
      d.number("ISS", number);
      const made = createIssue(deps, who, body, key);
      setTime(day + hour + ":55:00Z");
      const { issued_to } = s.find("inv_issue_slips", made.id);
      acknowledgeIssue(deps, s.person(issued_to), made.id, {}, key + "-ack");
    }
    // The next slip follows the last one of the demo.
    if (count() > before)
      d.number("ISS", 38 + fills.flatMap((f) => f[2]).length);
    if (upTo === "2026-12-17") fuelEntry(d);
    return count() - before;
  });
}
// The requisition that a steel slip meets. The slabs asked for theirs in
// November, before the stock was in the ERP; the plan of December is not theirs.
function allocatedSteel(d, slip, keeper) {
  const { deps, s, person, setTime } = d,
    { code, wbsCode, quantityMilli, purpose, req } = slip.steel,
    reference = "SRQ-" + String(req).padStart(4, "0"),
    maker = slip.projectId === "LVR-A" ? "kiran.j" : "gopal.k",
    pm = slip.projectId === "LVR-A" ? "ramesh.p" : "venkat.s";
  const asked = req < 3 ? "2026-11-29" : offset(slip.day, -1),
    before = (time) => asked + "T" + time + ":00Z";
  setTime(before("05:00"));
  d.number("SRQ", req);
  const { id } = createRequisition(
    deps,
    person(maker),
    {
      projectId: slip.projectId,
      storeId: d.storeId(code),
      needBy: req < 3 ? "2026-11-30" : slip.day,
      purpose,
      lines: [
        { wbsCode, itemId: d.itemId(slip.projectId, tmt), quantityMilli },
      ],
    },
    "demo-" + reference,
  );
  const now = () => s.find("inv_requisitions", id);
  if (now().state === "SUBMITTED") {
    const doc = { id, reference };
    d.decide(
      reqType,
      doc,
      slip.projectId === "LVR-A" ? "naresh.p" : "yadagiri.m",
      before("07:00"),
    );
    if (now().state === "SUBMITTED")
      d.decide(reqType, doc, pm, before("09:00"));
  }
  setTime(slip.day + "T03:30:00Z");
  const line = s.one(
    "SELECT id FROM inv_requisition_lines WHERE company_id=? AND requisition_id=?",
    s.c,
    id,
  );
  allocate(deps, keeper, id, {
    lines: [{ lineId: line.id, quantityMilli }],
  });
  return {
    kind: "WBS",
    storeId: d.storeId(code),
    lines: [{ requisitionLineId: line.id, quantityMilli }],
  };
}
// The machine side of the diesel of 17 Dec: the supervisor's entry names the
// slip of the store.
function fuelEntry(d) {
  const { deps, s, person, setTime } = d,
    slip = s.one(
      "SELECT reference FROM inv_issue_slips WHERE company_id=? AND machine_id='CLS:NH44-B:machine:EX-4' AND day='2026-12-17' AND deleted_at IS NULL",
      s.c,
    )?.reference;
  if (
    !slip ||
    s.one(
      "SELECT 1 FROM plant_fuel_receipts WHERE company_id=? AND slip=?",
      s.c,
      slip,
    )
  )
    return;
  const maker = person("srinu.m"),
    storeId = s.one(
      "SELECT site_store_id AS id FROM inv_stores WHERE company_id=? AND code='NH44-FT1'",
      s.c,
    ).id;
  const add = (kind, day, fields) => {
    setTime(day + "T08:00:00Z");
    const key = "demo-" + kind + "-" + day,
      row = writeEntry(
        deps,
        maker,
        kind,
        { projectId: "NH44-B", storeId, day, ...fields },
        "create",
      );
    writeEntry(
      deps,
      maker,
      kind,
      { projectId: "NH44-B", ...row },
      "submit",
      key,
    );
    for (const login of ["venkat.s", "mahesh.r"])
      d.decide(
        "PLANT_ENTRY",
        { id: row.id, reference: key },
        login,
        day + "T10:00:00Z",
      );
  };
  add("fuel-dip", "2026-12-16", { litres: "2280", note: "Evening dip" });
  add("fuel-issue", "2026-12-17", {
    machineId: "CLS:NH44-B:machine:EX-4",
    slip,
    litres: "180",
    note: "Pier excavation",
  });
}
const has = (s, table, reference) =>
  s.one(
    `SELECT 1 FROM ${table} WHERE company_id=? AND reference=? AND deleted_at IS NULL`,
    s.c,
    reference,
  );
export function seedReqRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const d = desk(db, config),
      { deps, s, person, setTime } = d,
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (!has(s, "inv_requisitions", "SRQ-0014")) {
      setTime("2026-12-16T05:00:00Z");
      d.number("SRQ", 14);
      const steel = createRequisition(
        deps,
        person("kiran.j"),
        {
          projectId: "LVR-A",
          storeId: d.storeId("LVR-MS"),
          needBy: "2026-12-20",
          purpose: "Slab 12 Tower B",
          lines: [
            {
              wbsCode: "LVR-A.04.002",
              itemId: d.itemId("LVR-A", tmt),
              quantityMilli: 18000,
            },
          ],
        },
        "demo-SRQ-0014",
      );
      d.decide(reqType, steel, "naresh.p", "2026-12-16T09:00:00Z");
      d.decide(reqType, steel, "ramesh.p", "2026-12-17T05:00:00Z");
      setTime("2026-12-17T06:00:00Z");
      allocate(deps, person("naresh.p"), steel.id, {
        lines: [{ lineId: steel.lines[0].id, quantityMilli: 11620 }],
      });
    }
    // The approach slab is not in the budget, so it stops there.
    if (!has(s, "inv_requisitions", "SRQ-0016")) {
      setTime("2026-12-18T04:00:00Z");
      d.number("SRQ", 16);
      createRequisition(
        deps,
        person("gopal.k"),
        {
          projectId: "NH44-B",
          storeId: d.storeId("NH44-MS"),
          needBy: "2026-12-28",
          purpose: "Approach slab A1",
          lines: [
            {
              wbsCode: "NH44-B.05",
              itemId: d.itemId("NH44-B", tmt),
              quantityMilli: 6000,
            },
          ],
        },
        "demo-SRQ-0016",
      );
    }
    return count() - before;
  });
}
// The pump in the repair shop and the cement on its way from the other site. The
// e-way bill, the driver and the photo are samples.
export function seedTransferRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const d = desk(db, config),
      { deps, s, person, setTime } = d,
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (!has(s, "inv_gate_passes", "GP-0001")) {
      setTime("2026-12-14T04:00:00Z");
      d.number("GP", 1);
      const pass = createGatePass(
        deps,
        person("naresh.p"),
        {
          storeId: d.storeId("LVR-MS"),
          kind: "RETURNABLE",
          partyName: "Sri Sai Motor Rewinding",
          reason: "Rewinding of the motor",
          lines: [
            {
              description: "Dewatering pump 5 HP",
              unit: "Nos",
              quantityMilli: 1000,
              valuePaise: 6200000,
              expectedBackOn: "2026-12-21",
            },
          ],
        },
        "demo-GP-0001",
      );
      d.decide(gatepassType, pass, "ramesh.p", "2026-12-14T06:00:00Z");
    }
    if (!has(s, "inv_transfers", "STO-0001")) {
      setTime("2026-12-16T04:30:00Z");
      d.number("STO", 1);
      const cement = createTransfer(
          deps,
          person("naresh.p"),
          {
            fromStoreId: d.storeId("NH44-MS"),
            toStoreId: d.storeId("LVR-MS"),
            reason: "Cement until the next load of PO-0412",
            needBy: "2026-12-18",
            lines: [
              {
                itemId: d.itemId("NH44-B", "Bulk cement"),
                toItemId: d.itemId("LVR-A", "Cement OPC 53 grade"),
                toWbsCode: "LVR-A.01",
                quantityMilli: 40000,
              },
            ],
          },
          "demo-STO-0001",
        ),
        ok = (login, time) => d.decide(transferType, cement, login, time);
      ok("venkat.s", "2026-12-16T09:00:00Z");
      ok("ramesh.p", "2026-12-17T03:30:00Z");
      ok("lakshmi.v", "2026-12-17T04:30:00Z");
      setTime("2026-12-17T08:00:00Z");
      const keeper = person("yadagiri.m"),
        photo = files(deps).generatedSitePhoto(
          keeper,
          { projectId: "NH44-B", name: "truck.png", purpose: "DISPATCH" },
          samplePhoto,
          "demo-STO-0001-photo",
        );
      dispatchTransfer(
        deps,
        keeper,
        cement.id,
        {
          vehicleNo: "AP 21 TX 6620",
          driverName: "Demo Driver",
          ewayBillNo: "000000000001",
          photos: [{ purpose: "DISPATCH", fileId: photo.id }],
        },
        "demo-STO-0001-out",
      );
    }
    return count() - before;
  });
}
// The scrap of two slabs and the count of the yard. The photo is a sample. The
// 0.640 MT of scrap is shared by what each slab was given.
export function seedCountRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const d = desk(db, config),
      { deps, s, person, setTime } = d,
      keeper = person("naresh.p"),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (!s.one("SELECT 1 FROM inv_scraps WHERE company_id=? LIMIT 1", s.c))
      for (const [slip, quantityMilli] of [
        ["ISS-0001", 344],
        ["ISS-0002", 296],
      ]) {
        setTime("2026-12-17T10:30:00Z");
        recordScrap(
          deps,
          keeper,
          {
            storeId: d.storeId("LVR-YD"),
            itemId: d.itemId("LVR-A", tmt),
            quantityMilli,
            fromIssueId: s.one(
              "SELECT id FROM inv_issue_slips WHERE company_id=? AND project_id='LVR-A' AND reference=?",
              s.c,
              slip,
            ).id,
            note: "Cut pieces and bar ends",
          },
          "demo-scrap-" + slip,
        );
      }
    if (!has(s, "inv_counts", "CNT-0001")) {
      setTime("2026-12-18T01:30:00Z");
      d.number("CNT", 1);
      d.number("ADJ", 1);
      const yard = createCount(
          deps,
          keeper,
          {
            storeId: d.storeId("LVR-YD"),
            items: [d.itemId("LVR-A", "20 mm aggregate")],
          },
          "demo-CNT-0001",
        ),
        photo = files(deps).generatedSitePhoto(
          keeper,
          { projectId: "LVR-A", name: "stack.png", purpose: "COUNT" },
          samplePhoto,
          "demo-CNT-0001-photo",
        );
      countLine(
        deps,
        keeper,
        yard.id,
        yard.lines[0].id,
        {
          countedMilli: 161800,
          note: "Measured as a stack",
          reason: "MEASUREMENT",
          photos: [{ purpose: "COUNT", fileId: photo.id }],
        },
        "demo-CNT-0001-line",
      );
      submitCount(deps, keeper, yard.id, {}, "demo-CNT-0001-send");
    }
    return count() - before;
  });
}
// The reconciliation that the Storekeeper of Lakeview started on 18 Dec: the
// cement and the steel of the month so far. It waits as a draft.
export function seedReconRows(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const d = desk(db, config),
      { deps, s, person, setTime } = d,
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (!has(s, "inv_reconciliations", "MRC-0001")) {
      setTime("2026-12-18T05:00:00Z");
      d.number("MRC", 1);
      createReconciliation(
        deps,
        person("naresh.p"),
        {
          projectId: "LVR-A",
          storeId: "ALL",
          from: "2026-12-01",
          to: "2026-12-18",
          items: ["Cement OPC 53 grade", tmt].map((n) => d.itemId("LVR-A", n)),
        },
        "demo-MRC-0001",
      );
    }
    return count() - before;
  });
}
