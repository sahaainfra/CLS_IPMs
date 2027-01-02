// Quality of the two projects up to 18 Dec 2026, 10:40: the inspection and test
// plans with their points, requests for inspection, pour cards, cube sets, NCRs
// and a laboratory test. All of it is invented, and all of it goes through the
// services. The quality budget is the scenario in qaBudget.js, because its lines
// and costs would change the budget pages.
import { seedPourLoads } from "./pourLoads.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { withQa } from "../../src/server/modules/qa/index.js";
import {
  saveAnswers,
  startInspection,
} from "../../src/server/modules/qa/inspections.js";
import {
  createItp,
  decideItp,
  planPoints,
  saveChecklist,
  sendItp,
} from "../../src/server/modules/qa/itps.js";
import { debitMake } from "../../src/shared/debitNotes.js";
import { saveCost } from "../../src/server/modules/qa/ncrCost.js";
import { openNcr } from "../../src/server/modules/qa/ncrs.js";
import {
  planRepair,
  rectify,
  sendClosure,
} from "../../src/server/modules/qa/ncrWork.js";
import { putSettings } from "../../src/server/modules/qa/options.js";
import {
  checkCard,
  checksFor,
  finishPour,
  raiseCard,
  releaseCard,
  sendCard,
  startPour,
} from "../../src/server/modules/qa/pourCards.js";
import { signRequest } from "../../src/server/modules/qa/consultant.js";
import { decide } from "../../src/server/modules/qa/inspect.js";
import { raiseRequest } from "../../src/server/modules/qa/requests.js";
import { series } from "../../src/server/modules/qa/service.js";
import {
  castCubes,
  enterCubeResult,
  orderTest,
} from "../../src/server/modules/qa/tests.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { siteDesk } from "./site.js";
import { checklistStory, lakeShuttering } from "./qaChecklists.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  // Where the phone is: at the point of the site on the map.
  place = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } };
const india = (time) =>
  new Date(Date.parse(time.replace(" ", "T") + ":00+05:30")).toISOString();
const ok = (key, text, more = {}) => ({ key, text, ...more });
// The limit of the sediment is the one of the story. Every other line asks for
// what the drawing says and gives no figure.
const lists = {
  "CL-SHUT": [
    "Staging and shuttering",
    [
      ok("LINE", "Line, level and plumb as per drawing", { hold: true }),
      ok("PROPS", "Props and bracing firm", { hold: true, locked: true }),
      ok("JOINTS", "Joints tight, no gaps"),
      ok("CLEAN", "Clean and oiled"),
    ],
  ],
  "CL-REBAR": [
    "Reinforcement and cover",
    [
      ok("BARS", "Bar size, number and spacing as per drawing", { hold: true, locked: true }),
      ok("COVER", "Cover blocks in place, cover as per drawing", { hold: true, locked: true }),
      ok("LAPS", "Laps and anchorage as per drawing", { hold: true }),
      ok("CLEAN", "Clean, no loose rust or oil"),
    ],
  ],
  "CL-EMBED": [
    "Embedments",
    [
      ok("SLEEVES", "Sleeves and conduits as per drawing"),
      ok("FIXED", "Fixed so that they do not move"),
    ],
  ],
  "CL-FINISH": [
    "De-shuttering and finish",
    [ok("SURFACE", "Surface sound, no honeycombing"), ok("SIZE", "Size and level as per drawing")],
  ],
  "CL-BORE": [
    "Bored pile",
    [
      ok("DEPTH", "Depth and founding strata as per drawing", { hold: true, locked: true }),
      ok("SEDIMENT", "Sediment at the bottom", {
        kind: "VALUE",
        unit: "mm",
        most: 50000,
        hold: true,
        locked: true,
      }),
    ],
  ],
};
const itps = {
  "ITP-RCC-01": [
    "RCC slabs, beams and columns",
    [
      ["Staging and shuttering", "SHUTTERING", "SHUTTERING", "HOLD", "CL-SHUT", true],
      ["Reinforcement and cover", "REINFORCEMENT", "STEEL", "HOLD", "CL-REBAR", true, true],
      ["Embedments", "EMBEDMENTS", "CONCRETE", "WITNESS", "CL-EMBED", true],
      ["Before the pour, and the pour card", "PRE_POUR", "CONCRETE", "HOLD"],
      ["Pouring and cubes", "POUR", "CONCRETE", "SURVEILLANCE"],
      ["Curing", "CURING", "CONCRETE", "REVIEW"],
      ["De-shuttering and finish", "STRIKING", "CONCRETE", "WITNESS", "CL-FINISH"],
    ],
  ],
  "ITP-PILE-01": [
    "Bored piles",
    [
      ["Boring depth and founding strata", "BORE_DEPTH", null, "WITNESS"],
      ["Bore cleaning before the cage", "BORE_CLEANING", null, "HOLD", "CL-BORE", true],
      ["Cage and cover", "REINFORCEMENT", "STEEL", "HOLD", "CL-REBAR", true],
      ["Tremie concreting and cubes", "POUR", "CONCRETE", "SURVEILLANCE"],
    ],
  ],
};
// The labels of the three cubes of a test, as they are scanned before its result.
export const cubeLabels = (s, testId) =>
  s
    .all("SELECT id FROM qa_cube_labels WHERE company_id=? AND test_id=? AND deleted_at IS NULL ORDER BY cube_no", s.c, testId)
    .map((l) => "qa_cube_labels:" + l.id);
// The desk of this seed and of the scenario of the budget.
export const qaDesk = (db, config) => {
  const d = siteDesk(db, config, (x) => withQa(withCtr(x)), { ...series, SDN: debitMake });
  return {
    ...d,
    // A call as the page makes it.
    call: (fn, login, body, params, key) =>
      fn(d.deps, { actor: d.who(login), body, params }, key),
  };
};
export function seedQaRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = qaDesk(db, config),
    { s, at, call } = d,
    changes = () => s.one("SELECT total_changes() n").n;
  // Without the site work and the drawings of the demo there is nothing to inspect.
  if (
    s.one("SELECT 1 FROM qa_itps WHERE company_id=?", s.c) ||
    !s.one("SELECT 1 FROM site_work_items WHERE company_id=? AND reference='WI-0102'", s.c)
  )
    return 0;
  const before = changes();
  return atomic(db, () => {
    const version = (table, id) => s.find(table, id).version,
      number = (prefix, n) => d.number(prefix, n),
      photos = (login, project, name, time, n) =>
        Array.from({ length: n }, (_, i) =>
          d.photo(login, project, `${name}-${i + 1}`, time),
        );
    // ---------- the plans ----------
    at("2026-11-12 10:00");
    for (const [login, projectId, names] of [
      ["sunitha.k", lake, ["ITP-RCC-01"]],
      ["rajesh.v", bridge, ["ITP-RCC-01", "ITP-PILE-01"]],
    ])
      for (const reference of names) {
        const [title, steps] = itps[reference],
          list = (name) =>
            name &&
            (s.one(
              "SELECT id FROM qa_checklists WHERE company_id=? AND project_id=? AND reference=?",
              s.c,
              projectId,
              name,
            )?.id ??
              call(saveChecklist, login, {
                projectId,
                reference: name,
                title: lists[name][0],
                lines:
                  projectId === lake && name === "CL-SHUT" ? lakeShuttering : lists[name][1],
              }));
        const id = call(createItp, login, {
          projectId,
          reference,
          title,
          steps: steps.map(([title, kind, purpose, type, checklist, clearsPour, consultant]) => ({
            title,
            kind,
            purpose,
            type,
            checklistId: list(checklist),
            clearsPour,
            consultant,
          })),
        });
        call(sendItp, login, {}, { id }, "demo-itp-send-" + projectId + reference);
      }
    at("2026-11-13 11:30");
    for (const { id } of s.all("SELECT id FROM qa_itps WHERE company_id=? ORDER BY project_id,reference", s.c))
      call(decideItp, "murali.d", { action: "approve" }, { id }, "demo-itp-" + id);
    const lineChanges = checklistStory(d);
    lineChanges.locks();
    at("2026-11-14 10:00");
    for (const key of ["qa.opt.consultant_witness", "qa.opt.third_party"])
      call(putSettings, "venkat.s", {
        key,
        projectId: bridge,
        value: true,
        reason: "The contract asks for the Authority's Engineer at the hold points",
      });
    at("2026-11-16 10:00");
    const itp = (projectId, reference) =>
        s.one(
          "SELECT id FROM qa_itps WHERE company_id=? AND project_id=? AND reference=?",
          s.c,
          projectId,
          reference,
        ).id,
      // The points of one place, as { step: id }. steps are in the order of the work.
      plan = (projectId, reference, work, steps) => {
        const ids = call(planPoints, projectId === lake ? "sunitha.k" : "rajesh.v", {
          itpId: itp(projectId, reference),
          ...work,
          steps: steps.map(([no, title, plannedOn, elements]) => ({ no, title, plannedOn, elements })),
        });
        return Object.fromEntries(steps.map(([no], i) => [no, ids[i]]));
      },
      rest = [
        [4, "Before the pour, and the pour card"],
        [5, "Pouring and cubes"],
        [6, "Curing"],
      ],
      strike = [7, "De-shuttering and finish"];
    const slab = (n) => ({
        activityId: d.activity(`${lake}.04.002-TB-S${n}`),
        location: `Tower B, slab ${n}`,
      }),
      columns = (level) => ({
        wbsCode: lake + ".03.004",
        location: `Tower B · Columns, level ${level}`,
      }),
      slab12 = plan(lake, "ITP-RCC-01", slab(12), [
        [7, "Beam B14, slab 12: finish after the repair", null, ["B14"]],
      ]),
      slab13 = plan(lake, "ITP-RCC-01", slab(13), [
        [1, "Slab 13 staging and shuttering"],
        [3, "Slab 13 embedments"],
        [2, "Beam B15, slab 13 reinforcement", null, ["B15"]],
        ...rest.slice(0, 2),
        [6, "Slab 13 curing"],
        strike,
      ]),
      slab14 = plan(lake, "ITP-RCC-01", slab(14), [
        [1, "Slab 14 staging and shuttering"],
        [2, "Slab 14 reinforcement", "2026-12-21"],
        [3, "Slab 14 embedments", "2026-12-21"],
        ...rest,
        strike,
      ]),
      level12 = plan(lake, "ITP-RCC-01", columns(12), [
        [2, "Columns C1 to C24, level 12 reinforcement"],
        [1, "Columns C1 to C24, level 12 shuttering and cover"],
        ...rest,
        strike,
      ]),
      core = plan(
        lake,
        "ITP-RCC-01",
        { wbsCode: lake + ".03.004", location: "Tower B · Lift shaft core walls" },
        [[2, "Lift core walls, level 12 reinforcement"], [1, "Lift core walls, level 12 shuttering"], ...rest, strike],
      ),
      cap = (n) => ({
        activityId: d.activity(`${bridge}.03.002-P${n}`),
        location: `Pier P${n}, pile cap`,
      }),
      cap7 = plan(bridge, "ITP-RCC-01", cap(7), [
        [2, "Pile cap P7 reinforcement"],
        [1, "Pile cap P7 shuttering"],
        ...rest,
        strike,
      ]),
      cap8 = plan(bridge, "ITP-RCC-01", cap(8), [
        [2, "Pile cap P8 reinforcement", "2026-12-21"],
        [1, "Pile cap P8 shuttering"],
        ...rest,
        strike,
      ]),
      pile = (n) =>
        plan(
          bridge,
          "ITP-PILE-01",
          {
            activityId: d.activity(bridge + ".03.002-PILE-P8"),
            location: `Pier P8, pile P8-${n}`,
          },
          [
            [1, `Pile P8-${n} boring depth and founding strata`],
            [2, `Pile P8-${n} bore cleaning before the cage`],
            [3, `Pile P8-${n} cage and cover`],
            [4, `Pile P8-${n} tremie concreting and cubes`],
          ],
        ),
      [pile1, pile2, pile3] = [1, 2, 3].map(pile);
    void [slab14, cap8];
    // ---------- requests for inspection ----------
    // [when, who] of the request and of the decision. wanted is the time asked for.
    const itemOf = (reference) =>
        s.one(
          "SELECT id FROM site_work_items WHERE company_id=? AND reference=?",
          s.c,
          reference,
        ).id,
      rfi = (no, login, raised, wanted, pointId, more = {}) => {
        const projectId = s.find("qa_planned_points", pointId ?? s.find("qa_inspection_requests", more.reinspectionOfId).point_id).project_id;
        at(raised);
        number("RFI", Number(no));
        return call(
          raiseRequest,
          login,
          {
            projectId,
            pointId,
            requestedFor: india(wanted),
            inspectorId: projectId === lake ? "CLS:sunitha.k" : "CLS:rajesh.v",
            photoIds: photos(login, projectId, "RFI-" + no, raised, 2),
            ...more,
          },
          undefined,
          "demo-rfi-" + no,
        ).id;
      },
      // bad: { line: value or true } of the lines that are not OK.
      judge = (id, start, end, result = "APPROVED", more = {}, values = {}, bad = []) => {
        const { project_id: projectId, reference } = s.find("qa_inspection_requests", id),
          login = projectId === lake ? "sunitha.k" : "rajesh.v";
        at(start);
        const inspection = call(startInspection, login, { place: place[projectId] }, { id });
        if (inspection.lines.length)
          call(
            saveAnswers,
            login,
            {
              version: inspection.version,
              answers: inspection.lines.map(({ key, kind, photo }) => ({
                key,
                answer: bad.includes(key) ? "NOT_OK" : "OK",
                ...(kind === "VALUE" && { valueMilli: values[key] }),
                ...((photo || bad.includes(key)) && {
                  photoIds: photos(login, projectId, reference + "-" + key, start, bad.includes(key) ? 2 : 1),
                }),
              })),
            },
            { id: inspection.id },
          );
        at(end);
        call(
          decide,
          login,
          {
            version: version("qa_inspection_requests", id),
            result,
            place: place[projectId],
            photoIds: photos(login, projectId, reference + "-QC", end, 3),
            ...more,
          },
          { id },
          "demo-decide-" + reference,
        );
        return id;
      };
    // ---------- pour cards ----------
    const requisition = (projectId, code) =>
        s.one(
          "SELECT id FROM rmc_pours WHERE company_id=? AND project_id=? AND source_code=?",
          s.c,
          projectId,
          code,
        )?.id,
      card = (no, login, time, projectId, body) => {
        at(time);
        number("PC", no);
        return call(raiseCard, login, { projectId, ...body }, undefined, "demo-card-" + no).id;
      },
      release = (id, maker, sent, checker, checked, manager, released) => {
        at(sent);
        call(sendCard, maker, {}, { id }, "demo-card-send-" + id);
        at(checked);
        call(
          checkCard,
          checker,
          {
            version: version("qa_pour_cards", id),
            checks: checksFor(s.find("qa_pour_cards", id)),
          },
          { id },
          "demo-card-check-" + id,
        );
        at(released);
        call(releaseCard, manager, { version: version("qa_pour_cards", id) }, { id }, "demo-card-release-" + id);
      },
      cubes = (pourCardId, projectId, login, times, tickets = []) =>
        times.forEach((time, n) => {
          at(time);
          call(castCubes, login, { projectId, pourCardId, ticketId: tickets[n], castAt: india(time) }, undefined, "demo-cube-" + time);
        });
    // Lakeview
    judge(rfi("134", "raju.b", "2026-12-09 08:30", "2026-12-09 13:00", slab13[1], {
      workOrderItemId: d.orderItem("WOP-0001", 1),
    }), "2026-12-09 13:10", "2026-12-09 14:00");
    // ---------- NCR-0019 ----------
    at("2026-12-09 16:30");
    number("NCR", 19);
    const honeycomb = call(
      openNcr,
      "sunitha.k",
      {
        projectId: lake,
        kind: "WORKMANSHIP",
        severity: "MAJOR",
        defect: "Honeycombing at beam B14 of slab 12, found when the shuttering came off",
        location: "Tower B, slab 12",
        activityId: d.activity(lake + ".04.002-TB-S12"),
        workOrderItemId: d.orderItem("WOP-0001", 1),
      },
      undefined,
      "demo-ncr-19",
    ).id;
    at("2026-12-10 09:40");
    call(
      planRepair,
      "murali.d",
      {
        version: version("qa_ncrs", honeycomb),
        disposition: "REPAIR",
        costOwner: "SUBCONTRACTOR",
        plan: "Our gang chips the loose concrete and repairs it with polymer mortar",
        planBy: "Our masons",
        dueOn: "2026-12-12",
      },
      { id: honeycomb },
      "demo-ncr-19-plan",
    );
    judge(rfi("135", "raju.b", "2026-12-10 08:15", "2026-12-10 12:30", slab13[3]), "2026-12-10 12:30", "2026-12-10 13:10");
    const beam = rfi("136", "raju.b", "2026-12-11 09:10", "2026-12-11 13:15", slab13[2], {
      workOrderItemId: d.orderItem("WOP-0001", 0),
    });
    judge(beam, "2026-12-11 11:10", "2026-12-11 11:40", "REJECTED", {
      reasonCode: "COVER",
      remark: "Cover blocks missing under bottom bars of B15",
      next: "CORRECTED",
      correction: "Cover blocks placed under B15 bottom bars, ready 12 Dec",
    }, {}, ["COVER"]);
    judge(rfi("137", "raju.b", "2026-12-12 08:20", "2026-12-12 12:30", undefined, {
      reinspectionOfId: beam,
    }), "2026-12-12 12:20", "2026-12-12 12:45");
    at("2026-12-12 17:00");
    call(
      rectify,
      "kiran.j",
      {
        version: version("qa_ncrs", honeycomb),
        words: "Repaired by our gang on 12 Dec",
        photoIds: photos("kiran.j", lake, "ncr-19-repaired", "2026-12-12 16:50", 2),
      },
      { id: honeycomb },
    );
    // The gang and the material at the rates of the project: ₹18,600.00. Subcontracts
    // makes the draft debit note SDN-0003 of it.
    at("2026-12-12 17:20");
    const itemId = (code) => s.one("SELECT id FROM mdm_items WHERE company_id=? AND code=?", s.c, code).id;
    number("SDN", 3);
    call(
      saveCost,
      "kiran.j",
      {
        version: version("qa_ncrs", honeycomb),
        labour: [{ trade: "Mason", skill: "Skilled", daysMilli: 16000 }],
        material: [
          { itemId: itemId("CEM-00019"), quantityMilli: 500 },
          { itemId: itemId("ITM-00123"), quantityMilli: 250 },
        ],
      },
      { id: honeycomb },
    );
    const repaired = judge(
      rfi("138", "kiran.j", "2026-12-13 08:10", "2026-12-13 12:15", slab12[7]),
      "2026-12-13 12:00",
      "2026-12-13 12:30",
    );
    at("2026-12-13 15:00");
    call(sendClosure, "sunitha.k", { reinspectionId: repaired }, { id: honeycomb }, "demo-ncr-19-close");
    const slab13card = card(51, "kiran.j", "2026-12-12 15:00", lake, {
      title: "Slab 13 Tower B",
      element: "Slab 13",
      grade: "M30",
      volumeMilli: 199250,
      plannedAt: india("2026-12-14 05:30"),
      ...slab(13),
    });
    release(slab13card, "kiran.j", "2026-12-13 09:00", "sunitha.k", "2026-12-13 16:30", "ramesh.p", "2026-12-13 18:10");
    at("2026-12-14 05:45");
    call(startPour, "kiran.j", { at: india("2026-12-14 05:40") }, { id: slab13card });
    cubes(slab13card, lake, "prakash.t", ["06:10", "07:30", "08:50", "10:10", "11:30", "12:50", "14:10"].map((x) => "2026-12-14 " + x));
    at("2026-12-14 15:20");
    call(finishPour, "kiran.j", { at: india("2026-12-14 15:10"), volumeMilli: 199250 }, { id: slab13card });
    judge(rfi("139", "kiran.j", "2026-12-14 08:30", "2026-12-14 15:30", level12[2]), "2026-12-14 15:30", "2026-12-14 16:20");
    judge(rfi("140", "kiran.j", "2026-12-14 16:40", "2026-12-15 09:00", slab13[6]), "2026-12-15 09:00", "2026-12-15 09:30");
    judge(rfi("141", "kiran.j", "2026-12-15 08:40", "2026-12-15 13:00", core[2]), "2026-12-15 13:00", "2026-12-15 13:45");
    judge(rfi("142", "raju.b", "2026-12-15 10:00", "2026-12-15 15:00", slab14[1], {
      workItemId: itemOf("WI-0101"),
    }), "2026-12-15 15:00", "2026-12-15 15:30");
    // NH-44
    judge(rfi("210", "gopal.k", "2026-12-10 07:30", "2026-12-10 12:00", pile1[2], {
      workOrderItemId: d.orderItem("WOP-0002", 0),
    }), "2026-12-10 12:00", "2026-12-10 12:30", "APPROVED", {}, { SEDIMENT: 35000 });
    judge(rfi("211", "gopal.k", "2026-12-11 07:30", "2026-12-11 12:00", pile1[3]), "2026-12-11 11:30", "2026-12-11 12:05");
    judge(rfi("212", "gopal.k", "2026-12-12 07:30", "2026-12-12 12:00", pile2[2], {
      workOrderItemId: d.orderItem("WOP-0002", 0),
    }), "2026-12-12 12:10", "2026-12-12 12:40", "APPROVED", {}, { SEDIMENT: 40000 });
    lineChanges.pileHeads();
    const cap7steel = judge(
      rfi("213", "gopal.k", "2026-12-16 08:00", "2026-12-16 14:00", cap7[2]),
      "2026-12-16 14:00",
      "2026-12-16 14:50",
    );
    at("2026-12-16 15:30");
    call(
      signRequest,
      "sanjay.m",
      {
        version: version("qa_inspection_requests", cap7steel),
        result: "SIGNED",
        note: "Seen at the pile cap",
        designation: "Resident Engineer",
        organisation: "Kurnool Highway Consultants (Authority's Engineer)",
        place: place[bridge],
      },
      { id: cap7steel },
    );
    judge(rfi("214", "mahender.g", "2026-12-17 07:40", "2026-12-17 11:45", cap7[1]), "2026-12-17 10:30", "2026-12-17 11:00");
    // ---------- NCR-0020 and its cores ----------
    number("CUB", 41);
    at("2026-11-17 16:00");
    const shaft = call(
      castCubes,
      "yusuf.m",
      {
        projectId: bridge,
        grade: "M35",
        location: "Pier P6, shaft",
        wbsCode: bridge + ".04.001",
        plantId: s.one("SELECT id FROM rmc_plants WHERE company_id=? AND project_id=?", s.c, bridge)?.id,
        castAt: india("2026-11-17 15:20"),
      },
      undefined,
      "demo-cube-p6",
    );
    const result = (test, day, strengthsMilli, key) => {
      at(day + " 16:00");
      return call(
        enterCubeResult,
        "yusuf.m",
        { version: version("qa_cube_tests", test.id), strengthsMilli, testedOn: day, labels: cubeLabels(s, test.id) },
        { id: test.id },
        key,
      );
    };
    result(shaft.tests[0], "2026-11-24", [22100, 21800, 22300], "demo-cube-p6-7");
    number("NCR", 20);
    result(shaft.tests[1], "2026-12-15", [29900, 30300, 30400], "demo-cube-p6-28");
    const weak = s.one("SELECT id FROM qa_ncrs WHERE company_id=? AND reference='NCR-0020'", s.c).id;
    at("2026-12-16 11:00");
    number("TRQ", 31);
    call(
      orderTest,
      "murali.d",
      {
        projectId: bridge,
        title: "Core test, pier P6 shaft",
        kind: "CORE",
        samples: 3,
        ncrId: weak,
        laboratoryId: "SSTL",
        amountPaise: 2400000,
        dueOn: "2026-12-22",
      },
      undefined,
      "demo-trq-31",
    );
    // ---------- NCR-0022 ----------
    const dirty = rfi("215", "gopal.k", "2026-12-17 07:30", "2026-12-17 11:30", pile3[2], {
      workOrderItemId: d.orderItem("WOP-0002", 0),
    });
    number("NCR", 22);
    judge(dirty, "2026-12-17 09:50", "2026-12-17 10:15", "REJECTED", {
      reasonCode: "SEDIMENT",
      remark: "Sediment 150 mm at the bottom, limit 50 mm",
      next: "NCR",
    }, { SEDIMENT: 150000 }, ["SEDIMENT"]);
    const sediment = s.one("SELECT id FROM qa_ncrs WHERE company_id=? AND reference='NCR-0022'", s.c).id;
    at("2026-12-17 10:40");
    call(
      planRepair,
      "murali.d",
      {
        version: version("qa_ncrs", sediment),
        disposition: "REWORK",
        costOwner: "SUBCONTRACTOR",
        plan: "Krishna Piling flushes the bore again at its own cost",
        planBy: "Krishna Piling",
        dueOn: "2026-12-17",
      },
      { id: sediment },
      "demo-ncr-22-plan",
    );
    at("2026-12-17 16:00");
    call(
      rectify,
      "gopal.k",
      {
        version: version("qa_ncrs", sediment),
        words: "Bore flushed again at 16:00",
        photoIds: photos("gopal.k", bridge, "ncr-22-repaired", "2026-12-17 15:55", 1),
      },
      { id: sediment },
    );
    // At their own cost: nothing for us.
    call(saveCost, "gopal.k", { version: version("qa_ncrs", sediment) }, { id: sediment });
    const clean = judge(
      rfi("216", "gopal.k", "2026-12-17 16:10", "2026-12-17 17:00", undefined, {
        reinspectionOfId: dirty,
        urgentReason: "The rig and the cage wait at the pile",
      }),
      "2026-12-17 16:55",
      "2026-12-17 17:10",
      "APPROVED",
      {},
      { SEDIMENT: 30000 },
    );
    at("2026-12-17 17:40");
    call(sendClosure, "rajesh.v", { reinspectionId: clean }, { id: sediment }, "demo-ncr-22-close");
    // ---------- the pours that wait, and the one of today ----------
    card(52, "kiran.j", "2026-12-17 11:00", lake, {
      title: "Slab 14 Tower B",
      element: "Slab 14",
      grade: "M30",
      volumeMilli: 199250,
      plannedAt: india("2026-12-22 06:00"),
      ...slab(14),
    });
    card(53, "kiran.j", "2026-12-17 11:20", lake, {
      title: "Columns C1 to C24, level 12 Tower B",
      element: "Columns C1 to C24",
      grade: "M40",
      volumeMilli: 24000,
      plannedAt: india("2026-12-20 07:00"),
      requisitionId: requisition(lake, "PR-12"),
      ...columns(12),
    });
    const cap7card = card(47, "gopal.k", "2026-12-17 15:00", bridge, {
      title: "Pile cap P7",
      element: "Pile cap P7",
      grade: "M35",
      volumeMilli: 142000,
      plannedAt: india("2026-12-18 05:30"),
      requisitionId: requisition(bridge, "PC-P7"),
      ...cap(7),
    });
    release(cap7card, "gopal.k", "2026-12-17 15:20", "rajesh.v", "2026-12-17 17:55", "venkat.s", "2026-12-17 18:30");
    at("2026-12-18 05:35");
    call(startPour, "gopal.k", { at: india("2026-12-18 05:30") }, { id: cap7card });
    // The loads that came since then, and the cubes of three of them.
    const loads = seedPourLoads(s, requisition(bridge, "PC-P7"));
    cubes(cap7card, bridge, "yusuf.m", ["06:20", "08:00", "09:40"].map((x) => "2026-12-18 " + x), [loads[1], loads[8], loads[15]]);
    lineChanges.shutterOil();
    // The one that waits this morning.
    rfi("144", "raju.b", "2026-12-18 08:40", "2026-12-18 12:00", level12[1], {
      workItemId: itemOf("WI-0102"),
      urgentReason: "The columns are poured on 20 Dec at 07:00",
    });
    lineChanges.waiting();
    // The next numbers, after those of the story.
    number("RFI", 218);
    number("NCR", 23);
    number("PC", 54);
    return changes() - before;
  });
}
