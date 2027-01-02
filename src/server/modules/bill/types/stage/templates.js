// The stage schedules that a contract can take over (ERP-148): the two tables of the
// tender NIT 33/EEPCD/BPL/26-27 (PTC Shivpuri), which the owner shared, with its own
// numbers, words and percentages, and the schedule of the NH-44 bridge. They are read only.
// A contract gets a copy, through the protocol.
//
// A line is [S. No., %, words, { more }, lines below]. How its % is meant (`mode`) is said
// where a table starts: OF_PARENT, the share of the line above; OF_PART, the share of the
// whole part; OF_ITEM, the share of the item of the annexure, as the NIT prints a, b and c.
import { bridge, givenOf, retell } from "../../../../../client/modules/proj/billingBasis.js";
import { nitSource } from "../../nitTemplate.js";
const photos = ["PHOTOS"],
  papers = ["DRAWING"],
  vetted = ["DRAWING", "VETTING"],
  work = ["RFI", "PHOTOS"],
  tested = ["RFI", "TEST", "PHOTOS"],
  authority = ["AUTHORITY"],
  complete = ["COMPLETION", "AUTHORITY", "DRAWING"];
// The lines of a table with their codes, the level and the line above.
function grow(list, { prefix, parent = "", mode, level, annexure = "", unit = "%" }) {
  return list.flatMap(([sno, pct, name, more = {}, below = []]) => {
    const { own = sno.replace(/[^A-Za-z0-9.]/g, ""), inside, ...rest } = more,
      code = prefix + own,
      line = { code, name, sno, given: Math.round(pct * 100), parent, mode, level, annexure, proRata: true, proRataUnit: unit, evidence: work, ...rest };
    return [
      line,
      ...grow(below, {
        prefix: code + "-",
        parent: code,
        mode: "OF_ITEM",
        level: level === "ACTIVITY" ? "SUBACTIVITY" : level,
        annexure: line.annexure,
        unit: line.proRataUnit,
        ...inside,
      }),
    ];
  });
}
const drawings = [
  "1",
  1,
  "Detailed architectural and structural drawings, approval from statutory bodies, third party vetting and approval by the Engineer-in-Charge",
  { evidence: vetted },
  [
    ["a", 0.4, "On approval of all architectural drawings, including approval from the Engineer-in-Charge", { evidence: papers }],
    ["b", 0.6, "On approval of all structural and MEP drawings, including proof checking by third party and approval from the Engineer-in-Charge", { evidence: vetted }],
  ],
];
const foundation = (all, dig, build) => [
  "2",
  all,
  "Earth work in surface excavation, foundation and plinth including grade beams and slab, basement and earth filling",
  {},
  [
    ["a", dig, "Excavation"],
    ["b", build, "Completion of foundation up to plinth including grade beams and grade slab", { evidence: tested }],
  ],
];
const structure = (all, floors, name = "Basic structure including masonry walls", more = {}) => [
  "3",
  all,
  name,
  { evidence: tested, ...more },
  floors.map(([words, pct], i) => ["abcd"[i], pct, "On completion up to " + words, { evidence: tested }]),
];
const finishing = (all, [plaster, flooring, painting, doors, ceiling, rest], misc) => [
  "4",
  all,
  "Finishing works: plastering, flooring, doors and windows, interior and exterior painting",
  {},
  [
    ["a", plaster, "Plastering of walls at all floors"],
    ["b", flooring, "All type of flooring, skirting, wall panelling, wall tile, dado"],
    ["c", painting, "Painting, internal and external, with putty"],
    ["d", doors, "Doors and windows with glazing, external finishing and façade work"],
    ...(ceiling ? [["e", ceiling, "Fixing of false ceiling"]] : []),
    ["f", rest, "Miscellaneous works: " + misc],
  ],
];
const handover = [
  ["5", 7, "Sanitary and water supply fixtures and plumbing work, including overhead tanks", { evidence: tested }],
  ["6", 5, "Completion certificate, statutory clearances and licences, as-built drawings, handing over and closing of the agreement", { evidence: complete }],
];
const annexure = (no) => ({ inside: { mode: "OF_PARENT", level: "ACTIVITY", annexure: no }, annexure: no });
const outside = "railings, plinth protection, external ramps and steps",
  staff = [
    drawings,
    foundation(10, 3, 7),
    structure(47, [], undefined, { note: "Each floor level equally distributed, per floor" }),
    finishing(30, [5, 7, 6, 7, 1, 4], outside),
    ...handover,
  ];
// Table-1 prints the share of a block of the whole civil work: 23, 21, 34 and 3 are the
// 81 % of the building blocks.
const civil = grow(
  [
    [
      "1",
      81,
      "Building blocks",
      { own: "BB", inside: { mode: "OF_PART", level: "BLOCK" } },
      [
        [
          "(a)",
          23,
          "Administration and Academic Block",
          annexure("1(A)"),
          [
            drawings,
            foundation(9, 3, 6),
            structure(48, [["ground floor level (G)", 16], ["first floor level including mumty", 16], ["second floor level including mumty", 16]]),
            finishing(30, [7, 7, 6, 7, 0, 3], outside),
            ...handover,
          ],
        ],
        [
          "(b)",
          21,
          "Staff Quarters",
          { annexure: "1(B)", inside: { mode: "OF_PARENT", level: "SUBTYPE", annexure: "1(B)" } },
          [
            ["i", 16, "Type-II", annexure("1(B)"), staff],
            ["ii", 56, "Type-III", annexure("1(B)"), staff],
            ["iii", 22, "Type-IV", annexure("1(B)"), staff],
            ["iv", 6, "Type-V", annexure("1(B)"), staff],
          ],
        ],
        [
          "(c)",
          34,
          "Hostel Block",
          annexure("1(C)"),
          [
            drawings,
            foundation(9, 3, 6),
            structure(48, [["ground floor level (G)", 12], ["first floor level", 12], ["second floor level", 12], ["third floor level including mumty", 12]]),
            finishing(30, [5, 7, 6, 7, 1, 4], outside + ", badminton court"),
            ...handover,
          ],
        ],
        [
          "(d)",
          3,
          "Auditorium",
          annexure("1(D)"),
          [
            drawings,
            foundation(15, 5, 10),
            structure(30, [], "Basic structure including masonry walls and roofing"),
            finishing(42, [5, 12, 4, 7, 8, 6], "carpeting, " + outside),
            ...handover,
          ],
        ],
      ],
    ],
    [
      "2",
      19,
      "Misc. services (service block, development of compound, boundary wall, horticulture, STP)",
      { own: "MS", ...annexure("2") },
      [
        drawings,
        [
          "2",
          80,
          "All development works: water supply lines, internal roads, parking, sewerage, earth work, retaining wall, UG tank, STP",
          { proRataUnit: "m, m² or m³" },
          [
            [
              "A",
              20,
              "Service block, underground tank, STP, soak pit",
              {},
              [
                ["i", 9, "Excavation, PCC, RCC base slab, walls and top slab with waterproofing", { evidence: tested }],
                ["ii", 3, "External vertical and horizontal waterproofing", { evidence: tested }],
                ["iii", 4, "Finishing work, waterproofing"],
                ["iv", 4, "STP", { evidence: tested }],
              ],
            ],
            [
              "B",
              55,
              "Development of site",
              {},
              [
                ["i", 21, "Boundary wall including grill, concertina coil and gate"],
                ["ii", 17, "Development of land including filling, levelling and dressing"],
                ["iii", 17, "Horticulture work including filling of good earth"],
              ],
            ],
            ["C", 5, "Sewer lines with G.T. and manholes, domestic water line, landscaping and other miscellaneous work"],
          ],
        ],
        ["3", 9, "Internal roads and pathways, surface parking, trenches for services, kerb stones", { proRataUnit: "m, m² or m³" }],
        ["4", 10, "Commissioning of all civil related external services: water supply, drainage, sewerage, STP", { evidence: tested }],
      ],
    ],
  ],
  { prefix: "", mode: "OF_PARENT", level: "GROUP", unit: "%" },
);
// The lines that end a package of the E&M table. What is not in a package has no line.
const test = (no, pct) => [no, pct, "Testing of equipment", { evidence: ["TEST"] }],
  start = (no, pct) => [no, pct, "Commissioning of equipment", { evidence: ["TEST", "PHOTOS"] }],
  fix = (no, pct) => [no, pct, "Installation of the above", { evidence: work }],
  approval = (no, pct) => [no, pct, "Statutory approvals", { evidence: authority }],
  buy = (no, pct, name) => [no, pct, name, { evidence: ["INSPECTION", "PHOTOS"] }],
  block = { inside: { mode: "OF_PART", level: "SUBACTIVITY" }, level: "ACTIVITY" };
const services = grow(
  [
    [
      "1",
      30.1,
      "E&M works",
      { inside: { mode: "OF_PART", level: "ACTIVITY" } },
      [
        [
          "1.1",
          25.4,
          "Internal electrical installations including lightning conductor work",
          block,
          [
            buy("1.1.1", 6.55, "Supplying and laying of conduits and boxes of all floors, raceways"),
            buy("1.1.2", 5.7, "Supplying and drawing of wires for all floors"),
            buy("1.1.3", 3.6, "Supply of distribution panels, switchgears, DBs, MCBs and rising mains with accessories"),
            buy("1.1.4", 4.2, "Supply of indoor LED light fittings, emergency lights, illuminated signages"),
            buy("1.1.5", 0.8, "Supply of fans, exhaust and fresh air fans, sensors"),
            buy("1.1.6", 0.2, "Supply of earthing material, lightning conductor"),
            fix("1.1.7", 2.35),
            test("1.1.8", 1),
            start("1.1.9", 1),
          ],
        ],
        ["1.2", 1.3, "Water supply work", block, [buy("1.2.1", 0.75, "Supply of pumps, panel, cables, RO plant, water coolers and accessories"), fix("1.2.2", 0.25), test("1.2.3", 0.15), start("1.2.4", 0.15)]],
        ["1.3", 2.75, "LED street lighting", block, [buy("1.3.1", 2, "Supply of poles, boom barrier, fittings, cables"), fix("1.3.2", 0.25), test("1.3.3", 0.25), start("1.3.4", 0.25)]],
        ["1.4", 0.65, "Service connection and allied work", block, [["1.4.1", 0.4, "Liaising with the authorities", { evidence: authority }], approval("1.4.2", 0.25)]],
      ],
    ],
    ["2", 4.7, "Fire fighting system", {}, [buy("2.1", 1.3, "Supply of pipe, valves, hydrants"), buy("2.2", 2.2, "Supply of fire pumps, panel, cables"), fix("2.3", 0.5), test("2.4", 0.25), start("2.5", 0.25), approval("2.6", 0.1), ["2.7", 0.1, "Getting NOC from the authority", { evidence: authority }]]],
    ["3", 3.25, "Fire alarm system", {}, [buy("3.1", 0.75, "Supplying and laying conduits, wiring, cable"), buy("3.2", 1.25, "Supply of main FA panel, repeater panels, detectors, PA system, speakers, fire signages"), fix("3.3", 0.5), test("3.4", 0.25), start("3.5", 0.25), approval("3.6", 0.25)]],
    ["4", 7.75, "HVAC system", {}, [buy("4.1", 2, "Supply of units, outdoor and indoor"), buy("4.2", 2, "Supply of LT panel, cables, bus trunking"), buy("4.3", 1.5, "Supply of piping, valves, ducting, accessories"), buy("4.4", 1, "Supply of cable and equipment"), fix("4.5", 0.75), test("4.6", 0.25), start("4.7", 0.25)]],
    ["5", 18.75, "Sub-station", {}, [buy("5.1", 6.25, "Supply of transformer"), buy("5.2", 4.25, "Supply of main LT panel, HT panels, HT cable, APFC panel, switchgears"), buy("5.3", 3.25, "Supply of bus trunking, LT cables"), fix("5.4", 2), approval("5.5", 1), test("5.6", 1), start("5.7", 1)]],
    ["6", 3.75, "DG set", {}, [buy("6.1", 2.25, "Supply of DG set, synchronising panel, bus trunking, UG diesel tank, exhaust pipe"), fix("6.2", 0.75), test("6.3", 0.5), start("6.4", 0.25)]],
    ["7", 0.7, "UPS", {}, [buy("7.1", 0.4, "Supply of UPS"), fix("7.2", 0.1), test("7.3", 0.1), start("7.4", 0.1)]],
    ["8", 4, "CCTV", {}, [buy("8.1", 2.25, "Supply of CCTV controller, cameras, monitor, cabling"), fix("8.2", 1.25), test("8.3", 0.25), start("8.4", 0.25)]],
    [
      "9",
      3.35,
      "LAN system and IP EPABX system",
      { inside: { mode: "OF_PART", level: "ACTIVITY" } },
      [
        ["9.1", 2.05, "LAN system", block, [buy("9.1.1", 0.75, "Supply of conduit, OFC, CAT6A cables"), buy("9.1.2", 0.75, "Supply of switches, panels, racks, I/Os"), fix("9.1.3", 0.25), test("9.1.4", 0.15), start("9.1.5", 0.15)]],
        ["9.2", 1.3, "IP EPABX system", block, [buy("9.2.1", 0.75, "Supply of EPABX, server, telephone instruments, cabling, other hardware, software"), fix("9.2.2", 0.25), test("9.2.3", 0.15), start("9.2.4", 0.15)]],
      ],
    ],
    ["10", 4.4, "Lifts", {}, [buy("10.1", 2.5, "Supply of lifts"), buy("10.2", 0.8, "Supply of panel, cables"), fix("10.3", 0.5), test("10.4", 0.25), start("10.5", 0.25), approval("10.6", 0.1)]],
    ["11", 12.25, "Solar PV generation", {}, [buy("11.1", 8.75, "Supply of solar PV plates, inverter, cabling"), fix("11.2", 2.75), test("11.3", 0.5), start("11.4", 0.25)]],
    ["12", 2, "Audio visual conference", {}, [buy("12.1", 1.25, "Supply and laying of cabling, audio and video equipment, other hardware and software"), fix("12.2", 0.25), test("12.3", 0.25), start("12.4", 0.25)]],
    ["13", 5, "Final commissioning of all E&M equipment and handing over of the project", {}, [["13.1", 5, "Final commissioning of all E&M equipment and handing over of the project", { evidence: complete }]]],
  ],
  { prefix: "EM-", mode: "OF_PART", level: "GROUP" },
).map((x) => (x.mode === "OF_ITEM" ? { ...x, mode: "OF_PART", level: "ACTIVITY" } : x));
// The code of an E&M line is its number: EM-1.1.3.
const numbered = services.map((x) => ({ ...x, code: "EM-" + x.sno, parent: x.parent && "EM-" + x.sno.split(".").slice(0, -1).join(".") }));
// Step 11's schedule of the bridge in the same style. Its units are tenths of a percent of
// the part. A stage is paid in part only where the contract says so; this one does not.
const nh44 = bridge().map(({ units, ...x }, i, all) => ({
  ...x,
  sno: x.parent ? x.parent + "." + (all.slice(0, i).filter((y) => y.parent === x.parent).length + 1) : x.code,
  given: units
    ? Math.round((units * all.find((y) => y.code === x.parent).weight * 100) / all.filter((y) => y.parent === x.parent).reduce((n, y) => n + y.units, 0))
    : Math.round(x.weight * 100),
  mode: x.parent ? "OF_PART" : "OF_PARENT",
  level: x.parent ? "ACTIVITY" : "GROUP",
  evidence: /^0[1-3]/.test(x.code) ? tested : /^05-H/.test(x.code) ? ["TEST", "COMPLETION"] : x.parent ? work : photos,
}));
/** @type {Record<string, { label: string, source: string, notes: string[], points: any[], share?: any, lines: () => any[] }>} */
export const stageTemplates = {
  "NIT-PTC-CIVIL": {
    label: "Civil works of an EPC building contract",
    source: nitSource + ", schedule of stage payments for civil works: Table-1, Annexures 1(A) to 1(D) and 2",
    notes: [
      "An intermediate payment is pro rata to the share of the work done. The assessment made by the Engineer-in-Charge is final.",
      "Annexure 2 may also be paid by the proportionate quantity in m, m² or m³.",
    ],
    // The tender's schedule of quantities for the two lines of Table-1.
    share: [
      { code: "BB", item: "1.1", paise: 491519351 * 100 },
      { code: "MS", item: "2.1", paise: 113056071 * 100 },
    ],
    points: [],
    lines: () => retell(civil),
  },
  "NIT-PTC-EM": {
    label: "E&M works of an EPC building contract",
    source: nitSource + ", stages of payment for electrical and mechanical components",
    notes: ["The rate shown is the most that is payable on completion of an event. Less is paid pro rata as the Engineer-in-Charge decides."],
    points: [],
    lines: () => retell(numbered),
  },
  "BRIDGE-NH44": {
    label: "Bridge with piles, piers and girders",
    source: "Contract of the NH-44 bridge package",
    notes: ["A stage is paid only when it is complete."],
    points: [],
    lines: () => retell(nh44),
  },
};
const show = (bp) => (bp / 100).toFixed(2) + " %";
// What the tender says in two ways. Table-1 is compared with the schedule of quantities.
export function templatePoints({ share, points, lines }) {
  if (!share) return points;
  const total = share.reduce((n, x) => n + x.paise, 0),
    rows = lines(),
    said = share.map((x) => rows.find((r) => r.code === x.code)),
    works = share.map((x) => Math.round((x.paise * 10000) / total));
  return said.every((r, i) => givenOf(r) === works[i])
    ? points
    : [
        ...points,
        `Table-1 gives ${said.map((r) => r.name.split(" (")[0] + " " + show(givenOf(r))).join(" and ")}; the schedule of quantities gives ${share
          .map((x, i) => "item " + x.item + " " + show(works[i]))
          .join(" and ")}. Which base does the Engineer-in-Charge apply?`,
      ];
}
