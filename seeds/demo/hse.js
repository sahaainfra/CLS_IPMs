// Safety of the two projects up to 18 Dec 2026, 10:40: the permit types, the
// penalty schedule with demo rates, HIRA and JSA, the workers with their papers,
// permits, observations, incidents, inspections and one penalty of the client. All
// of it is invented, and all of it goes through the services. The safety budget is the
// scenario in hseMoney.js, because it would change the pages of the budget.
import { withCtr } from "../../src/server/modules/ctr/index.js";
import {
  saveEquipment,
  saveScaffold,
} from "../../src/server/modules/hse/checks.js";
import {
  closeFinding,
  passOn,
  recordDrill,
  recordInspection,
  recordPenalty,
  replyFinding,
  setPenaltyState,
} from "../../src/server/modules/hse/client.js";
import {
  addAction,
  classify,
  decideClosure,
  finishAction,
  investigate,
  reportIncident,
  sendClosure,
} from "../../src/server/modules/hse/incidents.js";
import { withHse } from "../../src/server/modules/hse/index.js";
import { putSettings } from "../../src/server/modules/hse/options.js";
import {
  authorisePermit,
  closePermit,
  handBack,
  issuePermit,
  refusePermit,
  requestPermit,
} from "../../src/server/modules/hse/permits.js";
import { decideRules, requestRules } from "../../src/server/modules/hse/penaltyRules.js";
import { savePermitType } from "../../src/server/modules/hse/permitTypes.js";
import {
  createHira,
  createJsa,
  createPlan,
  decideHira,
  decideJsa,
  decidePlan,
  sendHira,
  sendJsa,
  sendPlan,
} from "../../src/server/modules/hse/risk.js";
import { inspectScaffold } from "../../src/server/modules/hse/inspections.js";
import { series } from "../../src/server/modules/hse/service.js";
import {
  actionDone,
  closeObservation,
  raiseObservation,
} from "../../src/server/modules/hse/violations.js";
import {
  addCertificate,
  addInduction,
  addMedical,
  saveWorker,
} from "../../src/server/modules/hse/workers.js";
import { holdTalk } from "../../src/server/modules/hse/talks.js";
import { withQa } from "../../src/server/modules/qa/index.js";
import { series as siteSeries } from "../../src/server/modules/site/service.js";
import { actOnItem, createItem } from "../../src/server/modules/site/workItems.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { scaffoldRows, seedCheckLists, seedInspections } from "./hseChecks.js";
import { siteDesk } from "./site.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  place = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } };
const india = (time) => new Date(Date.parse(time.replace(" ", "T") + ":00+05:30")).toISOString();
const must = { stop: true, locked: true },
  line = (key, text, more = {}) => ({ key, text, ...more });
const names = { "BHV-W-087": "Srinu M", "BHV-W-101": "Narsimha K", "CLS-W-231": "Balaji T" };
// [code, title, high risk, certificates, hours, checklist, more]
const types = [
  ["WAH", "Work at height above 2 m", true, ["HEIGHT"], 12, [
    line("HARNESS", "Harness anchored to a rated point", must),
    line("EDGE", "Edge protection in place", must),
    line("ACCESS", "Safe way up and down"),
    line("BELOW", "Area below barricaded", { stop: true }),
  ], { ppe: ["Helmet", "Safety shoes", "Full-body harness"] }],
  ["HOT", "Hot work", true, ["WELDER"], 12, [
    line("FIRE", "Fire extinguisher within 10 m, not expired", must),
    line("SCREEN", "Welding screen in place", { stop: true }),
    line("CLEAR", "Nothing that burns nearby"),
    line("WATCH", "Fire watch named"),
  ], { conflicts: ["CSE"], ppe: ["Helmet", "Face shield", "Welding gloves", "Apron"] }],
  ["EXC", "Excavation deeper than 1.5 m", true, [], 14, [
    line("SIDES", "Sides sloped or shored", must),
    line("LADDER", "Ladder within reach", { stop: true }),
    line("EDGE", "Barricade around the pit"),
    line("WATER", "Water pumped out"),
  ], { ppe: ["Helmet", "Safety shoes", "Vest"] }],
  ["CSE", "Confined space", true, ["CONFINED_SPACE"], 8, [
    line("GAS", "Gas test within limits", must),
    line("RESCUE", "Rescue set and a person outside", must),
    line("AIR", "Air blown in"),
  ], { conflicts: ["HOT"], gasTest: true, isolation: true, ppe: ["Helmet", "Full-body harness"] }],
  ["ELE", "Electrical isolation", true, ["ELECTRICIAN"], 12, [
    line("LOCK", "Isolation locked and tagged", must),
    line("TEST", "Tested dead", must),
    line("EARTH", "Earthed"),
  ], { isolation: true, ppe: ["Helmet", "Insulated gloves"] }],
  ["LFT", "Heavy lift by crane", true, ["RIGGER"], 12, [
    line("CRANE", "Crane certificate in force", must),
    line("ZONE", "Lifting zone barricaded", must),
    line("SIGNAL", "Signalman named", { stop: true }),
    line("SLINGS", "Slings and shackles checked"),
  ], { ppe: ["Helmet", "Safety shoes", "Vest"] }],
  ["GEN", "General work", false, [], 12, [
    line("PPE", "PPE worn", { stop: true }),
    line("PLACE", "Place clean and lit"),
  ], { ppe: ["Helmet", "Safety shoes", "Vest"] }],
];
// [code, rule, Telugu, unit, severity, 1st, 2nd, 3rd in rupees]. 0: a written warning,
// and the third time of a worker ends on the removal list. Demo rates: the company
// enters its own.
const rules = [
  ["R-01", "Helmet, shoes or vest not worn", "హెల్మెట్, షూస్ లేదా జాకెట్ వేసుకోలేదు", "DEFAULT", "MEDIUM", 0, 2000, 5000],
  ["R-02", "Harness not anchored above 2 m", "2 మీటర్ల పైన బెల్ట్ కట్టుకోలేదు", "WORKER", "HIGH", 5000, 5000, 5000],
  ["R-03", "Work without an active permit", "పర్మిట్ లేకుండా పని", "DEFAULT", "CRITICAL", 25000, 25000, 25000],
  ["R-04", "Open edge, guard rail or toe board missing", "అంచు తెరిచి ఉంది, రెయిలింగ్ లేదా టో బోర్డు లేదు", "DEFAULT", "HIGH", 5000, 5000, 5000],
  ["R-05", "Expired fire extinguisher, unsafe tool or cable", "గడువు అయిపోయిన ఫైర్ ఎక్స్‌టింగ్విషర్, ప్రమాదకరమైన పనిముట్టు లేదా వైరు", "ITEM", "MEDIUM", 2000, 2000, 2000],
  ["R-06", "Housekeeping not done after notice", "చెప్పిన తర్వాత కూడా శుభ్రం చేయలేదు", "DAY", "LOW", 2000, 2000, 2000],
  ["R-07", "Worker without induction found working", "ఇండక్షన్ లేని వర్కర్ పని చేస్తూ కనిపించారు", "WORKER", "HIGH", 5000, 5000, 5000],
];
// The desk of this seed and of the scenario of the money.
export const hseDesk = (db, config, more = {}) => {
  const d = siteDesk(db, config, (x) => withHse(withQa(withCtr(x))), { ...siteSeries, ...series, ...more });
  return {
    ...d,
    // A call as the page makes it.
    call: (fn, login, body, params, key) =>
      fn(d.deps, { actor: d.who(login), body, params }, key),
  };
};
export function seedHseRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = hseDesk(db, config),
    { s, at, call } = d,
    changes = () => s.one("SELECT total_changes() n").n;
  // Without the site work of the demo there is nothing to protect.
  if (
    s.one("SELECT 1 FROM hse_permit_types WHERE company_id=?", s.c) ||
    !s.one("SELECT 1 FROM site_work_items WHERE company_id=? AND reference='WI-0102'", s.c)
  )
    return 0;
  const before = changes();
  return atomic(db, () => {
    const engineer = { [lake]: "anil.r", [bridge]: "farhan.s" },
      version = (table, id) => s.find(table, id).version,
      number = (prefix, n) => d.number(prefix, n),
      photos = (login, project, name, time, n) =>
        Array.from({ length: n }, (_, i) => d.photo(login, project, `${name}-${i + 1}`, time)),
      order = (reference) =>
        s.one("SELECT id FROM ctr_work_orders WHERE company_id=? AND reference=?", s.c, reference).id,
      bhavani = order("WOP-0001"),
      krishna = order("WOP-0002"),
      firmOf = (id) => s.find("ctr_work_orders", id).subcontractor_id;
    // ---------- what the company sets ----------
    at("2026-11-02 10:00");
    for (const [code, title, highRisk, certificates, maxHours, lines, more] of types)
      call(savePermitType, "naveen.t", { code, title, highRisk, certificates, maxHours, lines, ...more });
    const rule = ([code, words, te, unit, severity, ...amounts]) => ({
        code,
        words,
        te,
        unit,
        severity,
        warns: !amounts[0],
        removes: !amounts[0],
        demoRate: true,
        firstPaise: amounts[0] * 100,
        secondPaise: amounts[1] * 100,
        thirdPaise: amounts[2] * 100,
      }),
      schedule = (body, name, ...steps) => {
        const { id } = call(requestRules, "naveen.t", { projectId: lake, ...body }, undefined, "demo-rules-" + name);
        for (const [login, time] of steps) {
          at(time);
          call(decideRules, login, { action: "approve" }, { id }, `demo-rules-${name}-${login}`);
        }
      };
    schedule({ scope: "COMPANY", rules: rules.map(rule), reason: "The standard of the company, with demo rates until its own are entered" }, "company", ["mahesh.r", "2026-11-02 10:30"]);
    schedule({ scope: "WORK_ORDER", workOrderId: bhavani, rules: [rule(rules[1])], reason: "The table of the work order of Bhavani" }, "bhavani", ["ramesh.p", "2026-11-02 10:40"], ["mahesh.r", "2026-11-02 10:50"]);
    at("2026-11-02 11:00");
    call(putSettings, "mahesh.r", {
      key: "hse.opt.penalties",
      projectId: null,
      value: true,
      reason: "Penalties of the work orders, decided with the Project Directors",
    });
    // ---------- plan, HIRA and JSA ----------
    const extinguisherAt = { [lake]: "Tower B ground", [bridge]: "Cage yard" };
    for (const [projectId, manager] of [
      [lake, "ramesh.p"],
      [bridge, "venkat.s"],
    ]) {
      const login = engineer[projectId];
      at("2026-11-03 10:00");
      const { id } = call(createPlan, login, {
        projectId,
        title: "Site safety plan",
        permitTypes: projectId === lake ? ["WAH", "LFT", "GEN"] : ["EXC", "HOT", "WAH", "LFT", "GEN"],
        emergency: {
          assembly: projectId === lake ? "Main gate" : "Site office, pier P6",
          fire: "Extinguishers: " + extinguisherAt[projectId],
        },
      }, undefined, "demo-hse-plan-" + projectId);
      call(sendPlan, login, {}, { id }, "demo-hse-plan-send-" + projectId);
      at("2026-11-04 11:00");
      call(decidePlan, "naveen.t", { action: "approve" }, { id }, "demo-hse-plan-hse-" + projectId);
      at("2026-11-04 16:00");
      call(decidePlan, manager, { action: "approve" }, { id }, "demo-hse-plan-pm-" + projectId);
    }
    const hazard = (what, controls, before, after) => ({
      hazard: what,
      controls,
      likelihood: before[0],
      severity: before[1],
      residualLikelihood: after[0],
      residualSeverity: after[1],
    });
    // The JSA comes with the HIRA. The supervisor of the work makes it.
    const risk = (projectId, title, work, permitTypes, hazards, maker, location) => {
      const login = engineer[projectId];
      at("2026-11-05 10:00");
      const h = call(createHira, login, { projectId, title, ...work, permitTypes, hazards }, undefined, "demo-hira-" + title);
      call(sendHira, login, {}, { id: h.id }, "demo-hira-send-" + h.id);
      at("2026-11-06 10:00");
      call(decideHira, "naveen.t", { action: "approve" }, { id: h.id }, "demo-hira-ok-" + h.id);
      at("2026-11-09 09:00");
      const j = call(createJsa, maker, { projectId, title, location, ...work }, undefined, "demo-jsa-" + title);
      call(sendJsa, maker, {}, { id: j.id }, "demo-jsa-send-" + j.id);
      at("2026-11-09 15:00");
      call(decideJsa, login, { action: "approve" }, { id: j.id }, "demo-jsa-hse-" + j.id);
      at("2026-11-10 10:00");
      call(decideJsa, "naveen.t", { action: "approve" }, { id: j.id }, "demo-jsa-ok-" + j.id);
    };
    risk(lake, "Slab 14: edge shuttering and reinforcement", { activityId: d.activity(lake + ".04.002-TB-S14") }, ["WAH"], [
      hazard("Fall from the slab edge", "Guard rail, toe board and harness with double lanyard", [4, 5], [1, 5]),
      hazard("Things falling on people below", "Barricade and catch net", [4, 4], [2, 4]),
    ], "raju.b", "Tower B, slab 14");
    risk(lake, "Column shutters lifted by tower crane", { wbsCode: lake + ".03.004" }, ["LFT"], [
      hazard("Load drops or swings", "Tested slings, barricaded zone, signalman", [3, 5], [1, 5]),
    ], "kiran.j", "Tower B, columns level 12");
    risk(bridge, "Pile cap pit P7", { activityId: d.activity(bridge + ".03.002-P7") }, ["EXC"], [
      hazard("Sides of the pit fall in", "Sides sloped, ladder, barricade", [3, 5], [1, 5]),
    ], "mahender.g", "Pier P7, pile cap");
    risk(bridge, "Welding of the pile cages", { activityId: d.activity(bridge + ".03.002-PILE-P8") }, ["HOT"], [
      hazard("Fire", "Extinguisher within 10 m, fire watch", [3, 4], [1, 4]),
      hazard("Arc flash in the eyes", "Welding screen and face shield", [4, 3], [1, 3]),
    ], "gopal.k", "Cage yard");
    risk(bridge, "Staging of the pier shaft P6", { activityId: d.activity(bridge + ".04.001-P6") }, ["WAH"], [
      hazard("Fall from the staging", "Platform with rails, harness", [4, 5], [1, 5]),
    ], "mahender.g", "Pier P6");
    // ---------- workers ----------
    const gang = (projectId, prefix, from, count, trade, kind, workOrderId) => {
      const login = engineer[projectId];
      return Array.from({ length: count }, (_, n) => {
        const code = `${prefix}-W-${String(from + n).padStart(3, "0")}`;
        at("2026-11-10 09:00");
        const w = call(saveWorker, login, {
          projectId,
          code,
          name: names[code],
          trade,
          subcontractorId: workOrderId && firmOf(workOrderId),
        });
        call(addInduction, login, { from: "2026-11-10", validTo: "2027-11-09" }, { id: w.id });
        call(addMedical, login, {
          from: "2026-11-10",
          validTo: "2027-05-09",
          // One worker of ours works on the ground only.
          ...(code === "CLS-W-057" ? { result: "RESTRICTED", notTypes: ["WAH"] } : { result: "FIT" }),
        }, { id: w.id });
        // The height training of these two ended on 12 Dec.
        if (kind)
          call(addCertificate, login, {
            kind,
            from: "2025-12-13",
            validTo: ["BHV-W-114", "BHV-W-121"].includes(code)
              ? "2026-12-12"
              : kind === "CRANE_OPERATOR"
                ? "2027-01-09"
                : "2027-06-30",
          }, { id: w.id });
        return w.id;
      });
    };
    const [barBender] = gang(lake, "BHV", 87, 1, "Bar bender", null, bhavani),
      slabGang = gang(lake, "BHV", 101, 24, "Bar bender", "HEIGHT", bhavani),
      liftGang = gang(lake, "CLS", 1, 4, "Rigger", "RIGGER"),
      capGang = gang(bridge, "CLS", 201, 8, "Concrete gang", null),
      stagingGang = gang(bridge, "CLS", 221, 6, "Scaffolder", "HEIGHT"),
      weldGang = gang(bridge, "KRP", 1, 3, "Welder", "WELDER", krishna),
      // The rest of the people on site: 126 of 128 at Lakeview, 61 at NH-44.
      others = {
        [lake]: [
          ...gang(lake, "BHV", 125, 6, "Concrete gang", null, bhavani),
          ...gang(lake, "BHV", 133, 38, "Concrete gang", null, bhavani),
          ...gang(lake, "CLS", 5, 53, "Helper", null),
        ],
        [bridge]: [
          ...gang(bridge, "KRP", 4, 22, "Piling crew", null, krishna),
          ...gang(bridge, "CLS", 231, 1, "Crane operator", "CRANE_OPERATOR"),
          ...gang(bridge, "CLS", 232, 21, "Helper", null),
        ],
      };
    // ---------- scaffolds and equipment ----------
    seedCheckLists({ call, at });
    const scaffold = (projectId, tag, location, kind, days) => {
      const login = engineer[projectId];
      at("2026-11-11 10:00");
      const { id } = call(saveScaffold, login, { projectId, tag, location, kind, erectedBy: "Our scaffold gang" });
      for (const day of days) {
        at(day + " 09:30");
        call(inspectScaffold, login, {
          place: place[projectId],
          rows: scaffoldRows(),
        }, { id });
      }
    };
    for (const [tag, location, day] of [
      ["SCF-L-01", "Tower B, slab 14, grid A to C", "2026-12-14"],
      ["SCF-L-02", "Tower B, slab 14, grid D to F", "2026-12-14"],
      ["SCF-L-03", "Tower B, columns level 12", "2026-12-15"],
      // Due on 17 Dec and not done: its tag is red.
      ["SCF-L-04", "Tower B, east lift shaft", "2026-12-10"],
      ["SCF-L-05", "Tower A, west face", "2026-12-16"],
      ["SCF-L-06", "Club house", "2026-12-16"],
    ])
      scaffold(lake, tag, location, "Steel, double", [day]);
    scaffold(bridge, "SCF-N-01", "Pier P6", "Steel staging", ["2026-12-15"]);
    at("2026-11-11 11:00");
    for (const [projectId, tag, location, expiresOn, workOrderId] of [
      [lake, "FE-L-10", "Tower B ground", "2027-05-31"],
      [lake, "FE-L-11", "Tower B, level 6", "2026-12-26"],
      [bridge, "FE-N-06", "Batching plant BP-2", "2027-04-30"],
      [bridge, "FE-N-07", "Cage yard", "2026-11-30", krishna],
    ])
      call(saveEquipment, engineer[projectId], {
        projectId,
        tag,
        kind: "EXTINGUISHER",
        location,
        expiresOn,
        subcontractorId: workOrderId && firmOf(workOrderId),
      });
    const tool = (projectId, tag) =>
      s.one("SELECT id FROM hse_equipment WHERE company_id=? AND project_id=? AND tag=?", s.c, projectId, tag).id;
    seedInspections({ deps: d.deps, who: d.who, call, at, photo: d.photo, equipment: tool, place });
    at("2026-12-05 16:30");
    for (const [projectId, onSite, seconds] of [
      [lake, 121, 262],
      [bridge, 58, 214],
    ])
      call(recordDrill, engineer[projectId], {
        projectId,
        kind: "FIRE",
        heldAt: india("2026-12-05 16:00"),
        onSite,
        mustered: onSite,
        responseSeconds: seconds,
      });
    // ---------- observations ----------
    // [number, login, when, record]
    const see = (no, login, time, projectId, more) => {
      at(time);
      number("OBS", no);
      return call(raiseObservation, login, {
        projectId,
        seenAt: india(time),
        place: place[projectId],
        photoIds: photos(login, projectId, "OBS-" + no, time, 1),
        ...more,
      }, undefined, "demo-obs-" + no).id;
    };
    const done = (id, login, time, words) => {
      at(time);
      const { project_id: projectId, reference } = s.find("hse_observations", id);
      call(actionDone, login, {
        version: version("hse_observations", id),
        words,
        photoIds: photos(login, projectId, reference + "-done", time, 2),
      }, { id });
    };
    const close = (id, login, time) => {
      at(time);
      call(closeObservation, login, { version: version("hse_observations", id) }, { id });
    };
    const helmet = {
        kind: "UNSAFE_ACT",
        severity: "MEDIUM",
        finding: "Worker at the piling rig without a helmet",
        location: "Pier P8",
        workOrderId: krishna,
        ruleCode: "R-01",
        persons: 1,
      },
      first = see(438, "farhan.s", "2026-12-02 11:00", bridge, helmet);
    done(first, "mahender.g", "2026-12-02 11:30", "Helmet given, written warning to Krishna Piling");
    close(first, "farhan.s", "2026-12-02 16:00");
    // ---------- incidents ----------
    const incident = (no, login, time, happened, projectId, more) => {
      at(time);
      number("INC", no);
      return call(reportIncident, login, {
        projectId,
        happenedAt: india(happened),
        photoIds: photos(login, projectId, "INC-" + no, time, 1),
        ...more,
      }, undefined, "demo-inc-" + no).id;
    };
    const takeUp = (id, login, time) => {
      at(time);
      call(classify, login, { version: version("hse_incidents", id) }, { id });
    };
    const finish = (id, [taken, sent, manager, decided], cause, action) => {
      const { project_id: projectId } = s.find("hse_incidents", id),
        login = engineer[projectId];
      takeUp(id, login, taken);
      call(investigate, login, { version: version("hse_incidents", id), cause }, { id });
      const page = call(addAction, login, { words: action, ownerId: "CLS:kiran.j", dueOn: sent.slice(0, 10) }, { id });
      at(sent);
      call(finishAction, "kiran.j", { note: "Done and shown at the toolbox talk" }, { id: page.actions[0].id });
      call(sendClosure, login, {}, { id }, "demo-inc-send-" + id);
      at(manager);
      call(decideClosure, "naveen.t", { action: "approve" }, { id }, "demo-inc-hse-" + id);
      at(decided);
      call(decideClosure, "ramesh.p", { action: "approve" }, { id }, "demo-inc-pm-" + id);
    };
    const hydra = incident(59, "raju.b", "2026-12-09 15:20", "2026-12-09 15:05", lake, {
      kind: "NEAR_MISS",
      words: "A bundle of bars slipped while the hydra set it down, nobody near it",
      location: "Tower B ground",
    });
    finish(hydra, ["2026-12-09 17:00", "2026-12-10 17:00", "2026-12-11 10:00", "2026-12-11 12:00"],
      "One sling was too long for the bundle", "Two equal slings for every bundle of bars");
    at("2026-12-12 17:00");
    number("CSI", 7);
    const inspection = (login, body, key) => call(recordInspection, login, body, undefined, key),
      settle = (page, count, time, note) => {
        at(time);
        for (const f of page.findings.slice(0, count)) {
          call(replyFinding, "naveen.t", { reply: "Put right the same week, photo sent" }, { id: f.id });
          call(closeFinding, "naveen.t", { note }, { id: f.id });
        }
      };
    const audit = inspection("naveen.t", {
      projectId: lake,
      kind: "CLIENT",
      firm: "Spectrum Consultants",
      heldOn: "2026-12-12",
      title: "Monthly safety audit",
      findings: [
        ["Toe boards missing at the slab 13 edge", "Tower B, slab 13", "HIGH", "2026-12-14"],
        ["Two workers without gloves at the bar yard", "Bar yard", "MEDIUM", "2026-12-15"],
        ["Emergency numbers not at the hoist", "Tower B hoist", "LOW", "2026-12-16"],
        ["Housekeeping at Tower B ground", "Tower B ground", "MEDIUM", "2026-12-19"],
      ].map(([words, location, severity, dueOn]) => ({ words, location, severity, dueOn })),
    }, "demo-csi-7");
    number("CSP", 1);
    const penalty = call(recordPenalty, "naveen.t", {
      projectId: lake,
      noticeOn: "2026-12-12",
      firm: "Spectrum Consultants",
      words: "Toe boards missing at the slab 13 edge",
      location: "Tower B, slab 13",
      wbsCode: lake + ".04.002",
      amountPaise: 1000000,
    }, undefined, "demo-csp-1");
    at("2026-12-14 10:00");
    call(setPenaltyState, "naveen.t", { state: "ACCEPTED", version: penalty.version }, { id: penalty.id });
    call(passOn, "naveen.t", {
      workOrderId: bhavani,
      reason: "The slab 13 edge was the area of Bhavani on that day",
    }, { id: penalty.id }, "demo-csp-pass-1");
    const cut = incident(61, "raju.b", "2026-12-14 11:30", "2026-12-14 11:20", lake, {
      kind: "FIRST_AID",
      words: "Bar bender BHV-W-087 cut on the palm while cutting TMT, no cut-resistant gloves",
      location: "Bar yard",
      workOrderId: bhavani,
      workerIds: [barBender],
      firstAid: "Cleaned and dressed at the site, back to work the same day",
    });
    finish(cut, ["2026-12-14 15:00", "2026-12-15 17:30", "2026-12-16 10:00", "2026-12-16 12:30"],
      "Cotton gloves in place of cut-resistant ones", "Cut-resistant gloves for every bar bender");
    settle(audit, 3, "2026-12-15 17:00", "Mail of Spectrum Consultants, 15 Dec");
    // ---------- NH-44, 15 to 17 Dec ----------
    const second = see(447, "farhan.s", "2026-12-15 10:20", bridge, helmet);
    done(second, "mahender.g", "2026-12-15 10:45", "Helmet given, the worker talked to");
    close(second, "farhan.s", "2026-12-15 17:00");
    at("2026-12-15 17:30");
    number("CSI", 9);
    const check = inspection("naveen.t", {
      projectId: bridge,
      kind: "CLIENT",
      firm: "Kurnool Highway Consultants",
      inspector: "Kavya P",
      heldOn: "2026-12-15",
      title: "Safety inspection",
      findings: [
        ["Diversion board turned the wrong way at P7", "Pier P7", "MEDIUM", "2026-12-17"],
        ["First-aid box not full", "Site office", "LOW", "2026-12-18"],
        ["Diversion signs at the P5 approach not lit at night", "Pier P5 approach", "HIGH", "2026-12-20"],
      ].map(([words, location, severity, dueOn]) => ({ words, location, severity, dueOn })),
    }, "demo-csi-9");
    at("2026-12-17 17:00");
    for (const f of check.findings.slice(0, 2)) {
      call(replyFinding, "naveen.t", { reply: "Put right on 16 Dec, photo sent" }, { id: f.id });
      call(closeFinding, "kavya.p", {}, { id: f.id });
    }
    see(446, "farhan.s", "2026-12-16 10:00", bridge, {
      kind: "UNSAFE_CONDITION",
      severity: "MEDIUM",
      finding: "Loose cable across the way at batching plant BP-2",
      location: "Batching plant BP-2",
      dueAt: india("2026-12-17 10:00"),
    });
    // ---------- permits ----------
    // [asked, from, to]; the login of the work asks, the Safety Engineer issues.
    const ask = (no, login, [time, from, to], projectId, body) => {
      at(time);
      number("PTW", no);
      return call(requestPermit, login, {
        projectId,
        from: india(from),
        to: india(to),
        issuerId: "CLS:" + engineer[projectId],
        ...body,
      }, undefined, "demo-ptw-" + no).id;
    };
    const issue = (id, time) => {
      at(time);
      const p = s.find("hse_permits", id),
        login = engineer[p.project_id];
      call(issuePermit, login, {
        version: p.version,
        place: place[p.project_id],
        answers: Object.fromEntries(JSON.parse(p.lines_json).map((l) => [l.key, true])),
        photoIds: photos(login, p.project_id, p.reference, time, 2),
      }, { id }, "demo-ptw-issue-" + id);
    };
    const authorise = (id, login, time) => {
      at(time);
      call(authorisePermit, login, { version: version("hse_permits", id) }, { id }, "demo-ptw-ok-" + id);
    };
    const item = (reference) =>
      s.one("SELECT id FROM site_work_items WHERE company_id=? AND reference=?", s.c, reference).id;
    // The day before, handed back and closed in time.
    const slabDay = {
      type: "WAH",
      title: "Slab 14 Tower B: edge shuttering and reinforcement at 42 m",
      workItemId: item("WI-0101"),
      scaffoldTags: ["SCF-L-01", "SCF-L-02"],
      workerIds: slabGang,
    };
    const day17 = ask(309, "raju.b", ["2026-12-16 17:30", "2026-12-17 08:00", "2026-12-17 18:00"], lake, slabDay);
    issue(day17, "2026-12-17 07:30");
    authorise(day17, "ramya.d", "2026-12-17 07:45");
    at("2026-12-17 18:10");
    call(handBack, "raju.b", {
      safe: true,
      crewOut: true,
      note: "Work of the day done, edge protection in place",
      photoIds: photos("raju.b", lake, "PTW-0309-back", "2026-12-17 18:05", 2),
    }, { id: day17 });
    at("2026-12-17 18:40");
    call(closePermit, "anil.r", { place: place[lake] }, { id: day17 });
    const staging = ask(205, "mahender.g", ["2026-12-16 17:00", "2026-12-17 08:00", "2026-12-17 18:00"], bridge, {
      type: "WAH",
      title: "Staging of the pier shaft P6",
      activityId: d.activity(bridge + ".04.001-P6"),
      location: "Pier P6",
      scaffoldTags: ["SCF-N-01"],
      workerIds: stagingGang,
    });
    issue(staging, "2026-12-17 07:20");
    authorise(staging, "srikanth.m", "2026-12-17 07:40");
    const edge = see(451, "anil.r", "2026-12-17 15:20", lake, {
      kind: "UNSAFE_ACT",
      severity: "HIGH",
      finding: "Two workers at the slab 14 edge, harness not anchored",
      location: "Tower B, slab 14",
      workOrderId: bhavani,
      ruleCode: "R-02",
      persons: 2,
      wbsCode: lake + ".04.002",
      permitId: day17,
    });
    done(edge, "raju.b", "2026-12-17 15:45", "Both anchored, work stopped for ten minutes and the rule explained");
    close(edge, "anil.r", "2026-12-17 17:30");
    incident(62, "mahender.g", "2026-12-17 10:15", "2026-12-17 10:05", bridge, {
      kind: "NEAR_MISS",
      words: "Hydra reversing near pile P8-3 without a banksman, stopped by Mahender G",
      location: "Pier P8",
    });
    const sheet = incident(63, "kiran.j", "2026-12-17 16:50", "2026-12-17 16:40", lake, {
      kind: "NEAR_MISS",
      words: "A plywood sheet fell from the slab 14 edge into the barricaded zone, nobody hurt",
      location: "Tower B, slab 14",
      workOrderId: bhavani,
    });
    takeUp(sheet, "anil.r", "2026-12-17 17:40");
    call(addAction, "anil.r", {
      words: "Tie loose sheets at the end of each shift",
      ownerId: "CLS:raju.b",
      dueOn: "2026-12-20",
    }, { id: sheet });
    // ---------- 18 Dec ----------
    const pit = ask(208, "mahender.g", ["2026-12-18 04:30", "2026-12-18 05:00", "2026-12-18 19:00"], bridge, {
      type: "EXC",
      title: "Pile cap P7: work in the pit, 2.8 m deep, during the pour",
      activityId: d.activity(bridge + ".03.002-P7"),
      location: "Pier P7, pile cap",
      urgentReason: "The pour starts early for the night traffic",
      workerIds: capGang,
    });
    issue(pit, "2026-12-18 04:45");
    authorise(pit, "srikanth.m", "2026-12-18 04:55");
    const today = ask(311, "raju.b", ["2026-12-18 07:10", "2026-12-18 08:00", "2026-12-18 18:00"], lake, {
      ...slabDay,
      urgentReason: "Renewed for the second day of the same work",
    });
    issue(today, "2026-12-18 07:35");
    authorise(today, "ramya.d", "2026-12-18 07:50");
    const talk = (no, projectId, time, topic, workers, wbs, source) => {
      at(time);
      number("TBT", no);
      call(holdTalk, engineer[projectId], {
        projectId,
        heldAt: india(time),
        topic,
        location: wbs,
        workerIds: workers,
        source,
        photoIds: photos(engineer[projectId], projectId, "TBT-" + no, time, 1),
      }, undefined, "demo-tbt-" + no);
    };
    talk(236, bridge, "2026-12-18 07:30", "Working near excavations", [...capGang, ...stagingGang, ...weldGang, ...others[bridge]].slice(0, 58), "Site office");
    talk(418, lake, "2026-12-18 08:00", "Edge protection", [barBender, ...slabGang, ...liftGang, ...others[lake]].slice(0, 118), "Main gate", {
      type: "INCIDENT",
      id: sheet,
    });
    // The welding of the cages is a work item of its own: it waits for its permit.
    at("2026-12-18 08:05");
    number("WI", 207);
    const cage = createItem(d.deps, {
      actor: d.who("srikanth.m"),
      body: {
        projectId: bridge,
        kind: "PLAN",
        title: "Pile P8-4: welding of the reinforcement cage",
        ownerId: "CLS:gopal.k",
        supervisorId: "CLS:mahender.g",
        activityId: d.activity(bridge + ".03.002-PILE-P8"),
        workOrderItemId: d.orderItem("WOP-0002", 2),
        location: "Cage yard",
        dueOn: "2026-12-19",
      },
    }, "demo-item-207");
    const welding = {
      type: "HOT",
      workItemId: cage,
      urgentReason: "The cage is needed for the boring of P8-4",
      workerIds: weldGang,
    };
    const refused = ask(209, "gopal.k", ["2026-12-18 08:10", "2026-12-18 09:00", "2026-12-18 17:00"], bridge, welding);
    const open = see(452, "anil.r", "2026-12-18 08:15", lake, {
      kind: "UNSAFE_CONDITION",
      severity: "CRITICAL",
      finding: "Open edge without guard rail and toe board at slab 14, grid F",
      location: "Tower B, slab 14",
      workOrderId: bhavani,
      ruleCode: "R-04",
      wbsCode: lake + ".04.002",
      permitId: today,
    });
    see(453, "farhan.s", "2026-12-18 08:30", bridge, {
      kind: "UNSAFE_CONDITION",
      severity: "HIGH",
      finding: "Fire extinguisher FE-N-07 expired on 30 Nov, welding screen missing",
      location: "Cage yard",
      workOrderId: krishna,
      ruleCode: "R-05",
      permitId: refused,
      equipmentId: tool(bridge, "FE-N-07"),
    });
    at("2026-12-18 08:40");
    call(refusePermit, "farhan.s", {
      reason: "Fire extinguisher at the cage yard expired 30 Nov; welding screen missing",
    }, { id: refused }, "demo-ptw-refuse-209");
    // The gate: the work cannot start. The refusal stays in the log.
    at("2026-12-18 08:50");
    try {
      actOnItem(d.deps, {
        actor: d.who("gopal.k"),
        params: { id: cage },
        body: { action: "start", version: version("site_work_items", cage) },
      });
    } catch (e) {
      if (e.status !== 409 || !e.afterRollback) throw e;
      e.afterRollback();
    }
    done(open, "raju.b", "2026-12-18 09:05", "Guard rail and toe board fixed by Srinivas B of Bhavani");
    const crane = ask(312, "kiran.j", ["2026-12-18 09:20", "2026-12-18 14:00", "2026-12-18 18:00"], lake, {
      type: "LFT",
      title: "Tower crane TC-2: lift of the column shutters, level 12",
      workItemId: item("WI-0102"),
      machineIds: ["CLS:LVR-A:machine:TC-2"],
      workerIds: liftGang,
    });
    issue(crane, "2026-12-18 10:05");
    ask(210, "gopal.k", ["2026-12-18 10:15", "2026-12-18 11:00", "2026-12-18 18:00"], bridge, welding);
    for (const [prefix, next] of [["OBS", 454], ["INC", 64], ["PTW", 313], ["CSI", 10], ["TBT", 419], ["WI", 208]])
      number(prefix, next);
    return changes() - before;
  });
}
