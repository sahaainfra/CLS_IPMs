// The safety inspections of the two projects up to 18 Dec 2026, 10:40: the types with
// their check lines, the own lines of Lakeview with their approval, and what was
// inspected. hse.js calls it in its own order of time. All of it is invented.
import { decideChange, requestChange, saveSchedule } from "../../src/server/modules/hse/checklistSettings.js";
import { liftingMachines } from "../../src/server/modules/hse/checks.js";
import { inspectEquipment, saveInspection } from "../../src/server/modules/hse/inspections.js";
import { hseScope } from "../../src/server/modules/hse/service.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  must = { stop: true, locked: true },
  line = (key, text, te, more = {}) => ({ key, text, te, ...more });
// [code, title, how often, what, lines]
const types = [
  ["DAILY_WALK", "Daily site walk", "DAY", "SITE", [
    line("EDGE", "Edge protection at every open edge", "ప్రతి ఓపెన్ అంచుకు రక్షణ ఉంది", must),
    line("HOUSE", "Housekeeping at stairs and access", "మెట్లు, దారులు శుభ్రంగా ఉన్నాయి"),
    line("FIRE", "Fire extinguishers in date", "ఫైర్ ఎక్స్‌టింగ్విషర్ల గడువు ఉంది", { locked: true, shows: "EXTINGUISHER" }),
    line("DB", "Electrical DBs closed and earthed", "కరెంట్ DBలు మూసి, ఎర్త్ చేసి ఉన్నాయి", must),
    line("PPE", "Helmet, shoes and vest worn", "హెల్మెట్, షూస్, జాకెట్ వేసుకున్నారు"),
    line("SCAFFOLD", "Scaffold tag green and in date", "పరంజా ట్యాగ్ గ్రీన్‌లో, గడువులో ఉంది", { shows: "SCAFFOLD" }),
    line("WAY", "Safe way up and down", "ఎక్కడానికి, దిగడానికి సేఫ్ దారి ఉంది"),
    line("NETS", "Safety nets in place", "సేఫ్టీ నెట్లు ఉన్నాయి"),
    line("LIGHT", "Light where people work", "పని చేసే చోట లైట్ ఉంది"),
    line("WATER", "Drinking water close to the work", "పని దగ్గర తాగే నీళ్లు ఉన్నాయి"),
    line("PERMIT", "Permit shown at the place of work", "పని చోట పర్మిట్ పెట్టారు"),
  ]],
  ["SCAFFOLD_WEEK", "Weekly scaffold inspection", "WEEK", "SCAFFOLD", [
    line("BASE", "Base plates and sole boards", "బేస్ ప్లేట్లు, కింద పలకలు సరిగా ఉన్నాయి", { stop: true }),
    line("TIES", "Ties and braces", "టైలు, బ్రేసులు సరిగా ఉన్నాయి", { stop: true }),
    line("PLATFORM", "Platform with rails and toe boards", "ప్లాట్‌ఫారంకి రెయిలింగ్, టో బోర్డులు ఉన్నాయి", must),
    line("WAY", "Way up and down", "ఎక్కే, దిగే దారి ఉంది"),
  ]],
  ["ELECTRICAL_WEEK", "Weekly electrical inspection", "WEEK", "SITE", [
    line("DB", "Electrical DBs closed and earthed", "కరెంట్ DBలు మూసి, ఎర్త్ చేసి ఉన్నాయి", must),
    line("ELCB", "ELCB trips at the test button", "టెస్ట్ బటన్ నొక్కితే ELCB ఆగుతోంది", { stop: true }),
    line("CABLE", "Cables off the ground and without open joints", "కేబుళ్లు నేల మీద లేవు, ఓపెన్ జాయింట్లు లేవు"),
    line("TOOLS", "Hand tools checked and tagged", "చేతి పనిముట్లు చెక్ చేసి ట్యాగ్ వేశారు"),
  ]],
  ["EXTINGUISHER_MONTH", "Monthly fire extinguisher check", "MONTH", "EXTINGUISHER", [
    line("PLACE", "At its place and easy to reach", "దాని చోట ఉంది, సులభంగా అందుతుంది"),
    line("PRESSURE", "Pressure in the green band", "ప్రెషర్ గ్రీన్‌లో ఉంది", { stop: true }),
    line("SEAL", "Pin and seal in place", "పిన్, సీల్ ఉన్నాయి"),
  ]],
  ["EQUIPMENT_MONTH", "Monthly check of first-aid boxes, eye wash and spill kits", "MONTH", "EQUIPMENT", [
    line("PLACE", "At its place and easy to reach", "దాని చోట ఉంది, సులభంగా అందుతుంది"),
    line("FULL", "Complete as its list says", "లిస్ట్ ప్రకారం అన్నీ ఉన్నాయి"),
  ]],
  ["CRANE_DAY", "Daily crane check before use", "DAY", "MACHINE", [
    line("HOOK", "Hook latch and wire ropes", "హుక్ లాచ్, వైర్ రోప్‌లు సరిగా ఉన్నాయి", { stop: true }),
    line("LIMIT", "Limit switches work", "లిమిట్ స్విచ్‌లు పని చేస్తున్నాయి", { stop: true }),
    line("CHART", "Load chart in the cabin", "క్యాబిన్‌లో లోడ్ చార్ట్ ఉంది"),
    line("SWING", "Nobody under the swing", "తిరిగే చోట కింద ఎవరూ లేరు"),
  ]],
];
// The own lines of Lakeview: [asked, approved, line, reason].
const own = [
  ["2026-11-20 10:00", "2026-11-20 16:00", line("REBAR", "Rebar ends capped", "రాడ్ల చివర్లకు క్యాపులు ఉన్నాయి"), "A worker was scratched at slab 12"],
  ["2026-11-25 10:00", "2026-11-25 15:30", line("WIND", "Wind at the top slab", "పై స్లాబ్ దగ్గర గాలి", { kind: "VALUE", unit: "km/h", most: 40000 }), "The limit of the crane is read on every walk"],
  ["2026-12-01 11:00", "2026-12-01 17:00", line("SLAB", "Photo of the slab edge", "స్లాబ్ అంచు ఫోటో", { kind: "PHOTO" }), "The client asks for the edge of every day"],
];
const all = (code, answers = {}) =>
  types.find((x) => x[0] === code)[4].map((l) => ({ key: l.key, answer: "YES", ...answers[l.key] }));
export const scaffoldRows = () => all("SCAFFOLD_WEEK");
/** The types, and the own lines of Lakeview. desk: { call, at }. */
export function seedCheckLists({ call, at }) {
  at("2026-11-10 10:00");
  for (const [code, title, every, subject, lines] of types)
    call(saveSchedule, "naveen.t", { code, title, every, subject, lines });
  for (const [asked, approved, ownLine, reason] of own) {
    at(asked);
    const { id } = call(requestChange, "anil.r", { projectId: lake, type: "DAILY_WALK", action: "ADD", line: ownLine, reason }, undefined, "demo-line-" + ownLine.key);
    at(approved);
    call(decideChange, "naveen.t", { action: "approve" }, { id }, "demo-line-yes-" + ownLine.key);
  }
}
/** What was inspected up to this morning, and the line that waits with Naveen T. */
export function seedInspections({ deps, who, call, at, photo, equipment, place }) {
  const safety = { [lake]: "anil.r", [bridge]: "farhan.s" };
  at("2026-12-05 11:00");
  for (const [projectId, tag] of [[lake, "FE-L-10"], [lake, "FE-L-11"], [bridge, "FE-N-06"]])
    call(inspectEquipment, safety[projectId], { place: place[projectId], rows: all("EXTINGUISHER_MONTH") }, { id: equipment(projectId, tag) }, "demo-check-" + tag);
  const walk = (projectId, type, time, rows) => {
    at(time);
    call(saveInspection, safety[projectId], { projectId, type, place: place[projectId], rows }, undefined, `demo-check-${type}-${projectId}-${time}`);
  };
  walk(lake, "ELECTRICAL_WEEK", "2026-12-15 15:00", all("ELECTRICAL_WEEK"));
  walk(bridge, "ELECTRICAL_WEEK", "2026-12-16 15:00", all("ELECTRICAL_WEEK"));
  for (const day of ["2026-12-16", "2026-12-17"]) {
    walk(lake, "DAILY_WALK", day + " 08:45", [
      ...all("DAILY_WALK"),
      { key: "REBAR", answer: "YES" },
      { key: "WIND", answer: "YES", valueMilli: day.endsWith("16") ? 14000 : 18500 },
      { key: "SLAB", answer: "YES", photoIds: [photo("anil.r", lake, "walk-" + day, day + " 08:40")] },
    ]);
    walk(bridge, "DAILY_WALK", day + " 08:30", all("DAILY_WALK", {
      FIRE: { answer: "NO", note: "FE-N-07 at the cage yard waits for its replacement" },
      NETS: { answer: "NA" },
    }));
  }
  at("2026-12-17 16:20");
  call(requestChange, "anil.r", {
    projectId: lake,
    type: "DAILY_WALK",
    action: "ADD",
    line: { text: "Debris chute closed at the end of shift", te: "షిఫ్ట్ అయ్యాక డెబ్రిస్ చ్యూట్ మూసేశారు" },
    reason: "Debris fell on the access road on Wednesday",
  }, undefined, "demo-line-debris");
  for (const projectId of [lake, bridge]) {
    at("2026-12-18 07:40");
    const login = safety[projectId],
      g = hseScope(deps, who(login), projectId, "hse.inspection.view", "ff.hse.p2107");
    for (const m of liftingMachines(g))
      call(saveInspection, login, { projectId, type: "CRANE_DAY", thingId: m.id, place: place[projectId], rows: all("CRANE_DAY") }, undefined, "demo-check-crane-" + m.id);
  }
}
