// The cube tests of the two projects up to 18 Dec 2026 (ERP-108): the columns of
// level 11, abutment A1, the shafts of P5 and P6, and the machines of the two site
// laboratories. All of it is invented, and all of it goes through the services. The
// lots of material are the scenario in qaLots.js, because their receipts would
// change the pages of Stores and of the budget.
import { addEquipment } from "../../src/server/modules/qa/labEquipment.js";
import { castCubes, enterCubeResult } from "../../src/server/modules/qa/tests.js";
import {
  decideTest,
  sendResult,
  sendSample,
} from "../../src/server/modules/qa/testSteps.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { cubeLabels, qaDesk } from "./qa.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  india = (time) =>
    new Date(Date.parse(time.replace(" ", "T") + ":00+05:30")).toISOString();
export function seedQaTestRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = qaDesk(db, config),
    { s, at, call } = d,
    changes = () => s.one("SELECT total_changes() n").n;
  // It continues the story of Quality.
  if (
    s.one("SELECT 1 FROM qa_lab_equipment WHERE company_id=?", s.c) ||
    !s.one("SELECT 1 FROM qa_cube_samples WHERE company_id=?", s.c)
  )
    return 0;
  const before = changes();
  return atomic(db, () => {
    const test = (id) => s.find("qa_cube_tests", id),
      step = (login, id, time, action = "approve") => {
        at(time);
        call(
          decideTest,
          login,
          { action, version: test(id).version },
          { kind: "cube", id },
          `demo-cube-step-${id}-${login}`,
        );
      };
    // ---------- pier P6: the sets that ERP-101 tested go through their steps ----------
    for (const t of s.all(
      "SELECT t.id,t.age_days FROM qa_cube_tests t JOIN qa_cube_samples x ON x.id=t.sample_id WHERE t.company_id=? AND x.location='Pier P6, shaft' AND t.state='TESTED' ORDER BY t.age_days",
      s.c,
    )) {
      const day = t.age_days === 7 ? "2026-11-24" : "2026-12-15";
      at(day + " 16:10");
      if (test(t.id).paper === "NONE")
        call(sendResult, "yusuf.m", {}, { kind: "cube", id: t.id }, "demo-cube-send-" + t.id);
      step("rajesh.v", t.id, day + " 17:00");
      step("murali.d", t.id, t.age_days === 7 ? "2026-11-25 10:00" : "2026-12-16 10:30");
    }
    // ---------- the cubes that were cast before the story begins ----------
    const sets = (projectId, login, day, n, body) => {
        at(day + " 18:00");
        return Array.from({ length: n }, (_, i) =>
          call(
            castCubes,
            login,
            { projectId, ...body, castAt: india(`${day} ${10 + i}:00`) },
            undefined,
            `demo-set-${body.location}-${i}`,
          ),
        );
      },
      result = (login, set, age, day, strengthsMilli, equipmentId) => {
        at(day + " 10:10");
        const { id } = set.tests.find((t) => t.ageDays === age);
        call(
          enterCubeResult,
          login,
          { version: test(id).version, strengthsMilli, testedOn: day, equipmentId, labels: cubeLabels(s, id) },
          { id },
          "demo-set-result-" + id,
        );
        return id;
      },
      plant = (projectId) =>
        s.one("SELECT id FROM rmc_plants WHERE company_id=? AND project_id=?", s.c, projectId)?.id;
    const p5 = sets(bridge, "yusuf.m", "2026-11-12", 1, {
        grade: "M35",
        location: "Pier P5, shaft",
        wbsCode: bridge + ".04.001",
        plantId: plant(bridge),
      }),
      level11 = sets(lake, "prakash.t", "2026-11-20", 3, {
        grade: "M40",
        location: "Tower B · Columns, level 11",
        wbsCode: lake + ".03.004",
        plantId: plant(lake),
      }),
      a1 = sets(bridge, "yusuf.m", "2026-12-09", 2, {
        grade: "M35",
        location: "Abutment A1, wall",
        plantId: plant(bridge),
      });
    // ---------- the machines ----------
    const machine = (login, projectId, body) => {
      at("2026-11-14 10:00");
      return call(addEquipment, login, { projectId, ...body }).id;
    };
    const ctm1 = machine("sunitha.k", lake, {
        reference: "CTM-1",
        kind: "COMPRESSION",
        make: "2000 kN digital",
        calibratedOn: "2026-05-04",
        validTo: "2027-05-03",
        certificateNo: "CAL/26/1187",
      }),
      ctm2 = machine("rajesh.v", bridge, {
        reference: "CTM-2",
        kind: "COMPRESSION",
        make: "2000 kN digital",
        calibratedOn: "2026-01-12",
        validTo: "2027-01-11",
        certificateNo: "CAL/26/0214",
      });
    machine("sunitha.k", lake, {
      reference: "SCALE-1",
      kind: "WEIGHING",
      calibratedOn: "2026-06-15",
      validTo: "2027-06-14",
    });
    // ---------- the results ----------
    const checked = (id, login, day, next) => {
      step(login, id, day + " 17:00");
      step("murali.d", id, next + " 10:00");
    };
    checked(result("yusuf.m", p5[0], 7, "2026-11-19", [27900, 28400, 28300], ctm2), "rajesh.v", "2026-11-19", "2026-11-20");
    for (const [i, set] of level11.entries())
      checked(
        result("prakash.t", set, 7, "2026-11-27", [31800 + i * 200, 32100, 32400], ctm1),
        "sunitha.k",
        "2026-11-27",
        "2026-11-28",
      );
    checked(result("yusuf.m", p5[0], 28, "2026-12-10", [42300, 42700, 42800], ctm2), "rajesh.v", "2026-12-10", "2026-12-11");
    // Abutment A1: sent, and nothing has come back.
    for (const set of a1) {
      at("2026-12-10 11:00");
      const { id } = set.tests[0];
      call(
        sendSample,
        "yusuf.m",
        { version: test(id).version, laboratoryId: "SSTL", sentOn: "2026-12-10", labReference: "TPS-0010" },
        { kind: "cube", id },
        "demo-a1-send-" + id,
      );
    }
    // Columns of level 11 this morning: they wait for Sunitha K.
    for (const [i, values] of [
      [49400, 49600, 49800],
      [48700, 48900, 49100],
      [48900, 49100, 49300],
    ].entries())
      result("prakash.t", level11[i], 28, "2026-12-18", values, ctm1);
    return changes() - before;
  });
}
