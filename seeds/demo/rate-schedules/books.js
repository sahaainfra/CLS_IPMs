// Short demo extracts of schedules of rates. Every rate, date and percentage here
// is invented for the demo. None is the authority's own figure.
export const demoNote = "Demo extract, invented figures";
// A chapter: its number, its name, the unit, and the items as a text with one
// changing part and the invented rate in rupees.
const chapter = (no, name, unit, text, items) =>
  items.map(([part, rupees], i) => ({
    chapter_id: String(no),
    chapterTitle: name,
    code: no + "." + String(i + 1).padStart(2, "0"),
    level: 1,
    full_description: name + ": " + text.replace("{}", part),
    unit,
    rate_paise: Math.round(rupees * 100),
  }));
// The chapter with headings and sub-items. A row: code, level, its own words,
// the unit, the invented rate of 2023 and of 2021 in rupees, and the labour in it.
const concrete = [
  [
    "5.1",
    1,
    "Providing and laying in position reinforced cement concrete, without shuttering and steel",
  ],
  ["5.1.1", 2, "All works up to plinth level, M20 grade", "cum", 8742.5, 7884],
  [
    "5.1.3",
    2,
    "All works up to plinth level, M25 grade",
    "cum",
    9120,
    8214,
    1386.4,
  ],
  [
    "5.1.4",
    2,
    "All works up to plinth level, M30 grade",
    "cum",
    9468.15,
    8536.4,
    1386.4,
  ],
  [
    "5.2",
    1,
    "Reinforced cement concrete above plinth level up to floor five level, without shuttering and steel",
  ],
  [
    "5.2.1",
    2,
    "Walls, columns, pillars and piers, M25 grade",
    "cum",
    10268.95,
    9242.1,
    1864.2,
  ],
  [
    "5.2.2",
    2,
    "Beams, slabs and lintels, M25 grade",
    "cum",
    9846,
    8880,
    1642.75,
  ],
  [
    "5.2.3",
    2,
    "Beams, slabs and lintels, M30 grade",
    "cum",
    10182.45,
    9196.3,
    1642.75,
  ],
  ["5.2.4", 2, "Staircases, M25 grade", "cum", 10346.1, 9318.6],
  [
    "5.3",
    2,
    "Centering and shuttering with props, foundations and footings",
    "sqm",
    412,
    371,
  ],
  [
    "5.4",
    2,
    "Centering and shuttering with props, suspended floors and roofs",
    "sqm",
    864.3,
    778.9,
  ],
  [
    "5.5",
    2,
    "Centering and shuttering with props, columns and pillars",
    "sqm",
    918.55,
    826.4,
  ],
  [
    "5.6",
    2,
    "Water-proofing compound mixed in the concrete",
    "kg",
    78.2,
    71.35,
  ],
  [
    "5.22",
    1,
    "Steel reinforcement for reinforced cement concrete, straightened, cut, bent, placed and tied",
  ],
  ["5.22.5", 2, "Welded wire fabric", "kg", 104.6, 95.2],
  [
    "5.22.6",
    2,
    "Thermo-mechanically treated bars, grade Fe500D",
    "kg",
    94.85,
    88.1,
    14.2,
  ],
  [
    "5.22.7",
    2,
    "Thermo-mechanically treated bars, grade Fe550D",
    "kg",
    97.4,
    null,
  ],
].map(([code, level, text, unit = "", rate, was, labour]) => ({
  chapter_id: "5",
  chapterTitle: "Reinforced cement concrete",
  code,
  level,
  text,
  unit,
  ...(unit
    ? { rate_paise: Math.round(rate * 100) }
    : { rateKind: "NOT_PRICED" }),
  ...(labour && {
    rateLabour: Math.round(labour * 100),
    rateMaterial: Math.round(rate * 100) - Math.round(labour * 100),
  }),
  was: was && Math.round(was * 100),
}));
const dsrCivil = [
  chapter(
    2,
    "Earth work",
    "cum",
    "Earth work by machine, {}, lift up to 1.5 m and lead up to 50 m",
    [
      ["foundation trenches in ordinary soil", 212.4],
      ["foundation trenches in hard soil", 268.15],
      ["foundation in soft rock without blasting", 486.9],
      ["over areas in ordinary soil", 184.35],
      ["over areas in hard soil", 231.7],
      ["pipe trenches in ordinary soil", 246.55],
      ["filling with available earth in layers", 158.2],
      ["filling with sand in plinth", 1164.8],
      ["surface dressing up to 150 mm", 38.75],
      ["extra for each further lift of 1.5 m", 46.3],
    ],
  ),
  chapter(4, "Concrete work", "cum", "Cement concrete without shuttering, {}", [
    ["1:5:10 with 40 mm aggregate", 5218.6],
    ["1:4:8 with 40 mm aggregate", 5562.35],
    ["1:3:6 with 20 mm aggregate", 6184.9],
    ["1:2:4 with 20 mm aggregate", 6892.75],
    ["1:1.5:3 with 20 mm aggregate", 7346.1],
    ["damp-proof course 40 mm thick", 7718.45],
    ["plinth protection 50 mm thick", 6438.2],
    ["levelling course under foundations", 5486.05],
    ["kerb laid in place", 7894.3],
    ["bed under floors", 5934.65],
  ]),
  // 14 priced items under their headings, as a book prints them.
  concrete,
  chapter(
    6,
    "Brick work",
    "cum",
    "Brick work with common burnt clay bricks, {}",
    [
      ["in foundations, cement mortar 1:4", 6284.7],
      ["in foundations, cement mortar 1:6", 6012.35],
      ["in superstructure, cement mortar 1:4", 7146.2],
      ["in superstructure, cement mortar 1:6", 6868.9],
      ["half-brick wall, cement mortar 1:4", 7482.55],
      ["honeycomb wall, cement mortar 1:4", 5964.1],
      ["tile brick facing", 8236.8],
      ["extra for each further floor", 214.65],
    ],
  ),
  chapter(11, "Flooring", "sqm", "Flooring laid and finished, {}", [
    ["cement concrete 40 mm thick", 486.3],
    ["cement concrete 50 mm thick", 562.75],
    ["Kota stone 25 mm thick", 1384.2],
    ["vitrified tiles 600 x 600 mm", 1462.85],
    ["ceramic tiles 300 x 300 mm", 1086.4],
    ["marble 18 mm thick", 2864.1],
    ["granite 18 mm thick", 3642.55],
    ["kota stone skirting", 1492.7],
    ["interlocking blocks 60 mm thick", 924.35],
    ["anti-skid tiles in toilets", 1174.9],
  ]),
  chapter(13, "Finishing", "sqm", "Finishing on walls and ceilings, {}", [
    ["12 mm cement plaster 1:4", 286.45],
    ["12 mm cement plaster 1:6", 262.1],
    ["15 mm cement plaster 1:4", 324.8],
    ["20 mm cement plaster 1:4", 392.35],
    ["6 mm cement plaster on ceilings", 248.6],
    ["neat cement punning", 78.2],
    ["wall care putty", 126.55],
    ["distemper, two coats", 96.4],
    ["acrylic emulsion, two coats", 148.75],
    ["weather-proof paint, two coats", 172.3],
    ["synthetic enamel, two coats", 138.9],
    ["white wash, three coats", 32.65],
  ]),
].flat();
const dsrElectrical = [
  chapter(1, "Wiring", "point", "Point wiring with copper conductor, {}", [
    ["light point, group A", 742.6],
    ["light point, group B", 1086.35],
    ["light point, group C", 1468.9],
    ["fan point", 1142.2],
    ["exhaust fan point", 1164.75],
    ["call bell point", 698.4],
    ["plug point 6 A", 486.15],
    ["power point 16 A", 1284.55],
    ["two-way light point", 1238.8],
    ["telephone point", 612.3],
  ]),
  chapter(2, "Switchgear", "each", "Supplying and fixing, {}", [
    ["MCB 6 A to 32 A, single pole", 268.45],
    ["MCB 40 A, double pole", 842.7],
    ["MCB 63 A, four pole", 1946.2],
    ["RCCB 40 A, double pole", 2684.55],
    ["RCCB 63 A, four pole", 4128.9],
    ["distribution board, 8 way", 3462.15],
    ["distribution board, 12 way", 4386.6],
    ["MCCB 100 A, three pole", 7842.35],
  ]),
  chapter(3, "Lighting", "each", "Supplying, fixing and testing, {}", [
    ["LED panel 36 W", 2186.4],
    ["LED downlight 15 W", 964.75],
    ["LED batten 20 W", 712.3],
    ["LED street light 90 W", 6842.15],
    ["ceiling fan 1200 mm", 2468.9],
    ["exhaust fan 300 mm", 2214.6],
  ]),
  chapter(
    4,
    "Earthing and lightning protection",
    "set",
    "Earthing complete, {}",
    [
      ["with GI pipe electrode", 6284.35],
      ["with copper plate electrode", 14862.7],
      ["with GI plate electrode", 7946.2],
      ["lightning conductor finial", 1842.5],
    ],
  ),
].flat();
const horticulture = [
  chapter(1, "Ground preparation", "sqm", "Ground made ready, {}", [
    ["trenching in ordinary soil up to 600 mm", 64.35],
    ["supply and spreading of good earth", 118.7],
    ["supply and mixing of manure", 46.2],
    ["fine dressing of ground", 12.85],
    ["uprooting of weeds", 8.4],
    ["rough dressing of ground", 9.65],
  ]),
  chapter(2, "Planting", "each", "Supply and planting, {}", [
    ["shade tree, height 2.4 m to 3 m", 486.2],
    ["flowering tree, height 1.8 m to 2.4 m", 392.55],
    ["shrub, height 450 mm to 600 mm", 86.4],
    ["hedge plant", 42.75],
    ["palm, height 1.5 m", 1264.3],
    ["climber", 74.6],
    ["ground cover plant", 24.15],
    ["tree guard of steel", 1842.9],
  ]),
].flat();
const mpBuildings = [
  chapter(1, "Earth work", "cum", "Earth work, {}", [
    ["foundation in ordinary soil", 196.4],
    ["foundation in hard soil", 252.85],
    ["foundation in disintegrated rock", 418.6],
    ["filling in plinth with available earth", 142.35],
    ["filling with murum", 386.7],
    ["sand filling", 1086.2],
    ["disposal of surplus earth up to 1 km", 98.55],
    ["anti-termite treatment", 214.9],
  ]),
  chapter(2, "Concrete", "cum", "Concrete, {}", [
    ["M10 levelling course", 5342.6],
    ["M15 in foundations", 5864.15],
    ["M20 in foundations", 6742.9],
    ["M25 in foundations", 7186.45],
    ["M25 in columns", 8014.3],
    ["M25 in beams and slabs", 7864.75],
    ["M30 in columns", 8362.2],
    ["M30 in beams and slabs", 8216.55],
    ["M25 in staircases", 8128.4],
    ["M30 in water tanks", 8946.1],
  ]),
  chapter(3, "Masonry", "cum", "Masonry, {}", [
    ["burnt brick in cement mortar 1:6, foundations", 5684.3],
    ["burnt brick in cement mortar 1:6, superstructure", 6242.75],
    ["fly-ash brick in cement mortar 1:6", 5468.2],
    ["half-brick partition 1:4", 6846.9],
    ["random rubble in cement mortar 1:6", 4962.35],
    ["coursed rubble in cement mortar 1:6", 5786.6],
    ["concrete block 200 mm", 5642.15],
    ["concrete block 100 mm", 6014.8],
  ]),
  chapter(4, "Finishing", "sqm", "Finishing, {}", [
    ["12 mm plaster 1:6", 238.6],
    ["15 mm plaster 1:6", 274.95],
    ["20 mm plaster 1:4", 362.4],
    ["wall putty", 112.75],
    ["distemper", 84.3],
    ["emulsion paint", 132.85],
    ["exterior paint", 156.2],
  ]),
  chapter(5, "Flooring", "sqm", "Flooring, {}", [
    ["cement concrete 50 mm", 512.4],
    ["Kota stone", 1246.85],
    ["vitrified tiles", 1384.6],
    ["ceramic wall tiles", 1128.3],
    ["paver blocks 60 mm", 846.75],
    ["granite", 3264.2],
    ["terrazzo tiles", 962.55],
  ]),
].flat();
// The 52 items of the roads book. The last figure marks the six items whose rate
// moves by more than a tenth in the edition that waits.
const apRoads = [
  chapter(2, "Site clearance", "each", "Clearing, {}", [
    ["trees 300 mm to 600 mm girth", 386.4],
    ["trees 600 mm to 900 mm girth", 742.15],
    ["trees 900 mm to 1800 mm girth", 1864.9],
    ["trees above 1800 mm girth", 3946.2],
    ["old culverts of brick", 1286.35],
    ["kilometre stones", 214.7],
    ["crash barrier post", 164.55],
  ]),
  chapter(3, "Earth work", "cum", "Road earth work, {}", [
    ["excavation in ordinary soil", 84.6],
    ["excavation in hard soil", 112.35],
    ["excavation in ordinary rock", 268.9],
    ["excavation in hard rock with blasting", 486.2],
    ["embankment from borrow", 246.75],
    ["embankment from roadway cutting", 98.4],
    ["subgrade from borrow", 284.15],
    ["earthen shoulders", 262.8],
    ["stripping of top soil", 46.3],
    ["back filling behind abutments", 1184.55],
  ]),
  chapter(4, "Sub-base and base", "cum", "Laid and compacted, {}", [
    ["granular sub-base, grading I", 2146.3],
    ["granular sub-base, grading III", 2084.75],
    ["granular sub-base, grading V", 2212.4],
    ["wet mix macadam", 2468.9],
    ["water bound macadam, grading II", 2386.15],
    ["water bound macadam, grading III", 2424.6],
    ["cement treated base", 3264.85],
    ["cement treated sub-base", 2946.2],
    ["crusher run macadam", 2286.35],
    ["lime treated soil", 684.7],
  ]),
  chapter(5, "Bituminous work", "cum", "Mixed and laid, {}", [
    ["dense bituminous macadam, grading I", 9864.3],
    ["dense bituminous macadam, grading II", 10248.6],
    ["bituminous macadam", 8946.15],
    ["bituminous concrete, grading I", 11486.9],
    ["bituminous concrete, grading II", 11864.25],
    ["semi-dense bituminous concrete", 10962.4],
    ["stone matrix asphalt", 13264.75],
    ["mastic asphalt", 14862.1],
  ]),
  chapter(8, "Traffic signs and markings", "sqm", "Supplied and fixed, {}", [
    ["thermoplastic marking 2.5 mm", 886.4],
    ["retro-reflective sign, informatory", 8642.15],
    ["retro-reflective sign, warning", 7486.9],
    ["retro-reflective sign, mandatory", 7864.3],
    ["painted marking, two coats", 164.55],
    ["kerb painting", 142.8],
    ["overhead sign plate", 12486.2],
  ]),
  chapter(12, "Foundations and structures", "cum", "Structural work, {}", [
    ["M35 in open foundation", 8462.3],
    ["M35 bored pile 1200 mm", 9864.75],
    ["M35 in pile cap", 8746.2],
    ["M40 in piers", 9684.9],
    ["M45 in pier caps", 10286.35],
    ["M40 in deck slab", 10146.6],
    ["M50 in girders", 12468.15],
    ["M30 in crash barrier", 9246.7],
    ["M25 in drains", 7864.4],
    ["M30 in approach slab", 8684.25],
  ]),
].flat();
const morth = [
  chapter(4, "Data book, sub-base and base", "cum", "Analysis of {}", [
    ["granular sub-base by mix in place", 2184.6],
    ["granular sub-base by plant mix", 2296.35],
    ["wet mix macadam by paver", 2542.8],
    ["cement treated base by plant mix", 3386.15],
  ]),
  chapter(5, "Data book, bituminous work", "cum", "Analysis of {}", [
    ["dense bituminous macadam by hot mix plant", 10146.9],
    ["bituminous concrete by hot mix plant", 11742.4],
    ["stone matrix asphalt", 13486.25],
    ["mastic asphalt by cooker", 15264.7],
  ]),
  chapter(12, "Data book, structures", "cum", "Analysis of {}", [
    ["bored pile 1200 mm with M35", 10064.35],
    ["pier in M40", 9864.8],
    ["deck slab in M40", 10342.15],
    ["prestressed girder in M50", 12764.6],
  ]),
].flat();
const mes = [
  chapter(3, "Excavation", "cum", "Excavation, {}", [
    ["over areas in soft soil", 176.4],
    ["over areas in hard soil", 224.85],
    ["trenches in soft soil", 208.3],
    ["trenches in hard soil", 262.75],
    ["returning and ramming", 124.6],
    ["removal to 50 m", 68.95],
  ]),
  chapter(4, "Concrete", "cum", "Concrete, {}", [
    ["1:4:8 in foundations", 5486.2],
    ["1:3:6 in sub-base", 6086.75],
    ["M25 in foundations", 7942.4],
    ["M25 in slabs", 8564.15],
    ["M30 in slabs", 8916.9],
    ["M30 in columns", 9046.35],
  ]),
  chapter(5, "Brickwork", "cum", "Brickwork, {}", [
    ["in cement mortar 1:4", 6942.6],
    ["in cement mortar 1:6", 6684.15],
    ["half brick thick 1:4", 7286.9],
    ["with fly-ash bricks", 6146.35],
    ["reinforced half brick", 7642.8],
    ["fair-faced", 7864.2],
  ]),
  chapter(14, "Plastering", "sqm", "Plastering, {}", [
    ["15 mm in cement mortar 1:6", 286.35],
    ["20 mm in cement mortar 1:6", 342.8],
    ["5 mm on concrete", 218.15],
    ["neat cement finish", 74.6],
    ["rough cast", 386.9],
    ["pebble dash", 442.25],
  ]),
  chapter(
    19,
    "Electrical and mechanical work",
    "each",
    "Supply and fixing, {}",
    [
      ["light point in conduit", 864.2],
      ["power point in conduit", 1386.75],
      ["distribution board, 8 way", 3642.4],
      ["ceiling fan 1200 mm", 2586.15],
      ["LED luminaire 40 W", 2264.9],
      ["earth electrode set", 6846.35],
    ],
  ),
].flat();
// An older year of the same items.
const older = (items, share) =>
  items.map((i) => ({ ...i, rate_paise: Math.round(i.rate_paise * share) }));
// The books of 2021 and 2023: Fe550D is new in 2023, plain mild steel is out.
const dsr2023 = [
    ...dsrCivil.map(({ was, ...i }) => i),
    {
      chapter_id: "5",
      code: "5.22.1",
      level: 2,
      text: "Mild steel and medium tensile steel bars",
      unit: "kg",
      deleted: true,
    },
  ],
  dsr2021 = [
    ...dsrCivil
      .filter((i) => i.was !== null)
      .map(({ was, rateLabour, rateMaterial, ...i }) =>
        was ? { ...i, rate_paise: was } : i.rateKind ? i : older([i], 0.91)[0],
      ),
    {
      chapter_id: "5",
      code: "5.22.1",
      level: 2,
      text: "Mild steel and medium tensile steel bars",
      unit: "kg",
      rate_paise: 8465,
    },
  ];
// A state book prints one rate for each of its regions. The two are invented.
const apRegions = apRoads.map((i) =>
  i.chapter_id === "3"
    ? {
        ...i,
        regionRates: {
          "Region 1": i.rate_paise,
          "Region 2": Math.round(i.rate_paise * 1.06),
        },
      }
    : i,
);
// The new roads edition: a small move everywhere, a large one on six items.
const large = new Set(["4.04", "5.02", "5.04", "5.05", "12.02", "12.07"]);
const apNext = apRoads.map((i) => ({
  ...i,
  rate_paise: Math.round(i.rate_paise * (large.has(i.code) ? 1.142 : 1.036)),
}));
const titles = {
  "CPWD-DSR-CIV": "Delhi Schedule of Rates (Civil)",
  "CPWD-DSR-EM": "Schedule of Rates (Electrical)",
  "CPWD-HORT": "Schedule of Rates (Horticulture)",
  "CPWD-BASIC": "Basic rates of materials, labour and carriage",
  "MPPWD-SOR-BLD": "SOR Building works",
  "MES-SSR": "Standard Schedule of Rates",
  "MORTH-SDB": "Standard Data Book",
  "APRB-SSR-RB": "SSR Roads and bridges",
};
const chaptersOf = (items) =>
  [...new Set(items.map((i) => i.chapter_id))].map((code) => ({
    code,
    title: items.find((i) => i.chapter_id === code).chapterTitle,
    ...(code === "5" &&
      items.some((i) => i.text) && {
        notes:
          "Demo note: the rates of concrete leave out shuttering and steel, which are measured apart.",
      }),
  }));
const book = (
  code,
  authority_id,
  discipline,
  book_kind,
  region_label,
  state_code,
  base_place,
  editions,
) =>
  editions.map(
    ([year_label, effective_from, items, release, source_note = demoNote]) => ({
      code,
      authority_id,
      discipline,
      book_kind,
      region_label,
      state_code,
      base_place,
      year_label,
      effective_from,
      items,
      chapters: chaptersOf(items),
      title: titles[code],
      release,
      source_note,
    }),
  );
// What the schedule itself counts for materials, labour and carriage. Ours stand beside
// them and never in them.
const basics = [
  ...[
    ["1.01", "Portland cement OPC 43 grade", "bag", 372],
    ["1.02", "Thermo-mechanically treated bars Fe 500D", "MT", 61200],
    ["1.03", "Coarse sand, at the source", "cum", 1380],
    ["1.04", "Stone aggregate 20 mm, at the source", "cum", 1240],
    ["1.05", "Common burnt clay bricks", "each", 7.9],
  ].map((x) => ["1", "Basic rates of materials", ...x]),
  ...[
    ["2.01", "Mason, skilled", "day", 910],
    ["2.02", "Beldar, unskilled", "day", 598],
  ].map((x) => ["2", "Basic rates of labour", ...x]),
  ...[
    ["3.01", "Sand and aggregate by truck, each kilometre up to 20 km", "cum", 4.6],
    ["3.02", "Sand and aggregate by truck, each kilometre beyond 20 km", "cum", 3.9],
  ].map((x) => ["3", "Carriage of materials", ...x]),
].map(([chapter_id, chapterTitle, code, full_description, unit, rupees]) => ({
  chapter_id,
  chapterTitle,
  code,
  level: 1,
  full_description,
  unit,
  rate_paise: Math.round(rupees * 100),
}));
// In the order they came. `release` is the day the edition was sent for release;
// without it the edition is a draft.
export const books = [
  book("CPWD-DSR-CIV", "CPWD", "CIVIL", "SOR", "Delhi", null, "Delhi", [
    ["2021", "2021-08-01", dsr2021, "2026-04-06"],
    ["2023", "2023-10-01", dsr2023, "2026-04-08"],
  ]),
  book("CPWD-DSR-EM", "CPWD", "ELECTRICAL", "SOR", "Delhi", null, "Delhi", [
    ["2023", "2023-10-01", dsrElectrical, "2026-04-08"],
  ]),
  book("CPWD-HORT", "CPWD", "HORTICULTURE", "SOR", "Delhi", null, "Delhi", [
    ["2023", "2023-10-01", horticulture, "2026-04-08"],
  ]),
  book("CPWD-BASIC", "CPWD", "CIVIL", "BASIC_RATES", "Delhi", null, "Delhi", [
    ["2023", "2023-10-01", basics, "2026-04-08"],
  ]),
  book(
    "MPPWD-SOR-BLD",
    "STATE-PWD-MP",
    "CIVIL",
    "SOR",
    "Madhya Pradesh",
    "MP",
    null,
    [["2025", "2025-04-01", mpBuildings, "2026-04-15"]],
  ),
  book("MES-SSR", "MES", "CIVIL", "SSR", "All stations", null, null, [
    [
      "2025",
      "2025-01-01",
      mes,
      "2026-04-15",
      "Demo extract, invented figures. Civil, electrical and mechanical",
    ],
  ]),
  book("MORTH-SDB", "MORTH", "ROADS", "DATA_BOOK", "All states", null, null, [
    [
      "2019",
      "2019-01-01",
      morth,
      "2026-04-15",
      "Demo extract, invented figures. 12 analyses",
    ],
  ]),
  book(
    "APRB-SSR-RB",
    "STATE-RB-AP",
    "ROADS",
    "SSR",
    "Andhra Pradesh",
    "AP",
    null,
    [
      ["2024-25", "2024-06-01", apRegions, "2026-04-15"],
      [
        "2025-26",
        "2025-06-01",
        apNext,
        null,
        "Demo extract, invented figures. Imported from Excel on 19 Dec 2026",
      ],
    ],
  ),
].flat();
// Slip 3 over the 2023 book: a new rate for the steel bars.
export const slips = [
  {
    book: "CPWD-DSR-CIV",
    year: "2023",
    day: "2026-06-10",
    number: "3",
    slipDate: "2026-06-08",
    effectiveFrom: "2026-06-15",
    note: demoNote,
    lines: [{ action: "CHANGE", code: "5.22.6", rate: 9640 }],
  },
];
export const costIndexes = [
  {
    code: "CPWD-DSR-CIV",
    year_label: "2023",
    place: "Bhopal",
    state_code: "MP",
    index_milli: 112000,
    effective_from: "2026-10-01",
    source_note: demoNote,
  },
  // The older year at the same place, so that its rates can be brought to 2023.
  {
    code: "CPWD-DSR-CIV",
    year_label: "2021",
    place: "Bhopal",
    state_code: "MP",
    index_milli: 123200,
    effective_from: "2026-10-01",
    source_note: demoNote,
  },
];
