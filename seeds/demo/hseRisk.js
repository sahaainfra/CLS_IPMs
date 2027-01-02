// The safety plan, the HIRA and the JSA of the two projects, and the work of the next days
// that needs a permit (ERP-117). hse.js calls them in the order of the story.
import { briefCrew } from "../../src/server/modules/hse/jsa.js";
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
import { createItem } from "../../src/server/modules/site/workItems.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  engineer = { [lake]: "anil.r", [bridge]: "farhan.s" };
// The hospitals are names of the demo. 112 is the emergency number of the country.
const emergency = {
  [lake]: {
    contacts: [
      { name: "Anil R", role: "Safety Engineer" },
      { name: "Ramya D", role: "Construction Manager" },
      { name: "Ambulance, fire and police", phone: "112" },
    ],
    hospital: { name: "City Hospital (demo)", metres: 4200, minutes: 12 },
    assembly: [{ place: "Main gate" }, { place: "Tower A parking" }],
    aiders: [{ name: "Anil R" }, { name: "Kiran J" }],
    firstAid: "Box at the site office and on the slab at work",
    fire: "Extinguishers at Tower B ground, hose reel at the main gate, 112 is called first",
  },
  [bridge]: {
    contacts: [
      { name: "Farhan S", role: "Safety Engineer" },
      { name: "Srikanth M", role: "Construction Manager" },
      { name: "Ambulance, fire and police", phone: "112" },
    ],
    hospital: { name: "District Hospital (demo)", metres: 11500, minutes: 20 },
    assembly: [{ place: "Site office, pier P6" }],
    aiders: [{ name: "Farhan S" }, { name: "Mahender G" }],
    firstAid: "Box at the site office and at the cage yard",
    fire: "Extinguishers at the cage yard, 112 is called first",
  },
};
export function seedPlans({ call, at }) {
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
      emergency: emergency[projectId],
    }, undefined, "demo-hse-plan-" + projectId);
    call(sendPlan, login, {}, { id }, "demo-hse-plan-send-" + projectId);
    at("2026-11-04 11:00");
    call(decidePlan, "naveen.t", { action: "approve" }, { id }, "demo-hse-plan-hse-" + projectId);
    at("2026-11-04 16:00");
    call(decidePlan, manager, { action: "approve" }, { id }, "demo-hse-plan-pm-" + projectId);
  }
}
const hazard = (what, who, controls, before, after) => ({
  hazard: what,
  who,
  controls,
  likelihood: before[0],
  severity: before[1],
  residualLikelihood: after[0],
  residualSeverity: after[1],
});
export function seedHira({ call, at, number, d }) {
  const act = (code) => d.activity(code);
  for (const [no, projectId, title, work, permitTypes, hazards, jsa] of [
    [21, lake, "RCC slab edge work, shuttering and reinforcement", { activityIds: [act(lake + ".04.002-TB-S14")] }, ["WAH"], [
      hazard("Fall from the slab edge", "Shuttering and bar bending crew", "Edge protection with toe board, anchored harness with double lanyard, safety nets", [4, 5], [2, 4]),
      hazard("Things falling on people below", "Everybody below the tower", "Area below barricaded, catch net", [4, 4], [2, 4]),
    ], [198, "raju.b", "Slab 14: edge shuttering and reinforcement", "Tower B, slab 14"]],
    [22, lake, "Tower crane lifts", { wbsCode: lake + ".03.004" }, ["LFT"], [
      hazard("Load drops or swings", "Riggers and people under the hook", "Tested slings, lifting zone barricaded, one signalman", [3, 5], [1, 5]),
    ], [199, "kiran.j", "Column shutters lifted by tower crane", "Tower B, columns level 12"]],
    [31, bridge, "Pile cage fabrication and welding", { activityIds: [act(bridge + ".03.002-PILE-P8")] }, ["HOT"], [
      hazard("Fire", "Welders and the cage yard", "Extinguisher within 10 m, nothing that burns nearby, fire watch", [3, 4], [1, 4]),
      hazard("Arc flash in the eyes", "Welders and passers-by", "Welding screen and face shield", [4, 3], [1, 3]),
    ], [114, "gopal.k", "Welding of the pile cages", "Cage yard"]],
    [32, bridge, "Pile cap excavation and dewatering", { activityIds: [act(bridge + ".03.002-P7"), act(bridge + ".03.002-P8")] }, ["EXC"], [
      hazard("Sides of the pit fall in", "Crew in the pit", "Sides sloped or shored, spoil 1.5 m away from the edge", [3, 5], [1, 5]),
      hazard("Fall into the pit", "Everybody at the pier", "Barricade around the pit, ladder within reach", [3, 4], [1, 4]),
      hazard("Water in the pit", "Crew in the pit", "Pump running with one spare, electric cables above the water", [3, 3], [1, 3]),
    ], [115, "mahender.g", "Pile cap pit P7", "Pier P7, pile cap", act(bridge + ".03.002-P7")]],
    [33, bridge, "Staging of the pier shafts", { activityIds: [act(bridge + ".04.001-P6")] }, ["WAH"], [
      hazard("Fall from the staging", "Staging and shuttering crew", "Platform with rails, harness", [4, 5], [1, 5]),
    ], [116, "mahender.g", "Staging of the pier shaft P6", "Pier P6"]],
  ]) {
    const login = engineer[projectId];
    at("2026-11-05 10:00");
    number("HIRA", no);
    const h = call(createHira, login, { projectId, title, ...work, permitTypes, hazards }, undefined, "demo-hira-" + no);
    call(sendHira, login, {}, { id: h.id }, "demo-hira-send-" + no);
    at("2026-11-06 10:00");
    call(decideHira, "naveen.t", { action: "approve" }, { id: h.id }, "demo-hira-ok-" + no);
    // The JSA comes with the HIRA. The supervisor of the work makes it.
    const [jsaNo, maker, name, location, activityId] = jsa;
    at("2026-11-09 09:00");
    number("JSA", jsaNo);
    const j = call(createJsa, maker, { projectId, title: name, location, activityId: activityId ?? work.activityIds?.[0], wbsCode: work.wbsCode }, undefined, "demo-jsa-" + jsaNo);
    release(call, at, login, maker, j.id, jsaNo, ["2026-11-09 09:10", "2026-11-09 15:00", "2026-11-10 10:00"]);
  }
}
function release(call, at, login, maker, id, no, [sent, checked, released]) {
  at(sent);
  call(sendJsa, maker, {}, { id }, "demo-jsa-send-" + no);
  at(checked);
  call(decideJsa, login, { action: "approve" }, { id }, "demo-jsa-hse-" + no);
  at(released);
  call(decideJsa, "naveen.t", { action: "approve" }, { id }, "demo-jsa-ok-" + no);
}
// The JSA of one work item with its crew, who are briefed before the work.
export function seedItemJsa({ call, at, number, s }, { no, login, maker, projectId, title, item, workers, steps, times }) {
  at(times[0]);
  number("JSA", no);
  const j = call(createJsa, maker, { projectId, title, workItemId: item, workerIds: workers, steps }, undefined, "demo-jsa-" + no);
  release(call, at, login, maker, j.id, no, times.slice(1, 4));
  if (!times[4]) return;
  at(times[4]);
  call(briefCrew, maker, {
    steps: j.steps.map((_, n) => n),
    crew: workers.map((id) => ({ code: s.find("hse_workers", id).code, how: "CARD" })),
  }, { id: j.id }, "demo-jsa-brief-" + no);
}
// The work of 19 and 21 Dec. The 20th is a Sunday.
export function seedNextDays({ at, number, d }) {
  const plan = (no, login, body) => {
    number("WI", no);
    createItem(d.deps, { actor: d.who(login), body: { kind: "PLAN", ...body } }, "demo-item-" + no);
  };
  at("2026-12-18 09:30");
  for (const [no, day] of [
    [106, "2026-12-19"],
    [107, "2026-12-21"],
  ])
    plan(no, "ramya.d", {
      projectId: lake,
      title: `Slab 14 Tower B: edge shuttering and reinforcement, ${Number(day.slice(8))} Dec`,
      ownerId: "CLS:kiran.j",
      holderId: "CLS:raju.b",
      supervisorId: "CLS:raju.b",
      foreman: "Srinivas B",
      activityId: d.activity(lake + ".04.002-TB-S14"),
      workOrderItemId: d.orderItem("WOP-0001", 0),
      location: "Tower B, slab 14",
      heightMilli: 42000,
      day,
      dueOn: day,
    });
  plan(199, "srikanth.m", {
    projectId: bridge,
    title: "Pile cap P8: excavation and dewatering, 21 Dec",
    ownerId: "CLS:mahender.g",
    activityId: d.activity(bridge + ".03.002-P8"),
    location: "Pier P8, pile cap",
    depthMilli: 2800,
    day: "2026-12-21",
    dueOn: "2026-12-21",
  });
}
