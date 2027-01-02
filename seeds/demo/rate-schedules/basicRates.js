// The company's basic rates of the demo by place, with lead and lift at Bhopal. Every
// rate, supplier, distance and date is invented. Made by the Estimation Engineer and
// released by the Estimation Manager, through the services.
import { releaseSheet, saveSheet } from "../../../src/server/modules/mdm/basicSheets.js";
import { releaseLeadLift, saveLeadLift } from "../../../src/server/modules/mdm/leadLift.js";
import { editions } from "../../../src/server/modules/mdm/books.js";
const resources = {
  CEM43: ["Cement OPC 43", "MATERIAL", "bag", "1.01", "QUOTATION", "Dealer quotation"],
  FE500D: ["Steel Fe500D", "MATERIAL", "MT", "1.02", "PURCHASE", "Last purchase order"],
  SAND: ["Sand", "MATERIAL", "cum", "1.03", "QUOTATION", "Quarry quotation"],
  AGG20: ["Aggregate 20 mm", "MATERIAL", "cum", "1.04", "QUOTATION", "Crusher quotation"],
  BRICK: ["Bricks", "MATERIAL", "nos", "1.05", "QUOTATION", "Kiln quotation"],
  MASON: ["Mason", "LABOUR", "day", "2.01", "WAGE", "Labour contractor"],
  BELDAR: ["Beldar", "LABOUR", "day", "2.02", "WAGE", "Labour contractor"],
  "EXC-09": ["Excavator 0.9 cum", "MACHINERY", "hour", null, "HIRE", "Hire agreement, with diesel"],
};
// The day of release, the place, and the rates in rupees with the day each counts from.
const sheets = [
  ["2026-08-14", { level: "CITY", state: "MP", city: "Bhopal" }, { SAND: [1450, "2026-08-12"] }],
  ["2026-10-01", { level: "CITY", state: "MP", city: "Bhopal" }, { MASON: [850, "2026-10-01"], BELDAR: [520, "2026-10-01"], AGG20: [1180, "2026-10-01"], BRICK: [7.4, "2026-10-01"] }],
  ["2026-12-02", { level: "CITY", state: "MP", city: "Bhopal" }, { CEM43: [385, "2026-12-02"] }],
  ["2026-12-05", { level: "STATE", state: "MP" }, { FE500D: [58400, "2026-12-05"], "EXC-09": [1650, "2026-11-20"] }],
  // The sets of two cities where we build already. Some of their rates are old.
  ["2026-09-04", { level: "CITY", state: "TS", city: "Hyderabad" }, { CEM43: [372, "2026-08-28"], FE500D: [59200, "2026-08-28"], SAND: [1620, "2026-09-02"], AGG20: [1310, "2026-09-02"], BRICK: [8.1, "2026-09-02"], BELDAR: [640, "2026-09-01"] }],
  ["2026-11-10", { level: "CITY", state: "TS", city: "Hyderabad" }, { MASON: [950, "2026-11-01"], "EXC-09": [1720, "2026-11-01"] }],
  ["2026-09-07", { level: "CITY", state: "AP", city: "Kurnool" }, { CEM43: [378, "2026-08-20"], FE500D: [58900, "2026-08-20"], SAND: [1280, "2026-09-05"], AGG20: [1090, "2026-09-05"], BRICK: [7.2, "2026-09-05"], MASON: [820, "2026-09-01"], BELDAR: [540, "2026-09-01"] }],
  ["2026-11-12", { level: "CITY", state: "AP", city: "Kurnool" }, { "EXC-09": [1580, "2026-11-02"] }],
];
// The three quotations behind the sand of Bhopal.
const survey = [
  ["Narmada Sand Traders, demo", 1450],
  ["Betwa Minerals, demo", 1510],
  ["Sehore Quarry Supplies, demo", 1485],
];
const place = { state: "MP", city: "Bhopal" },
  carriage = (paise, beyond) => ({
    carriageBasis: "TRANSPORT",
    slabs: [{ toKm: 50, paise }, { toKm: null, paise: beyond }],
  }),
  leads = [
    ["SAND", "QUARRY", "Narmada river quarry, demo", 38, 1000, carriage(420, 380)],
    ["AGG20", "QUARRY", "Crusher at Sehore road, demo", 22, 1000, carriage(420, 380)],
    ["BRICK", "DEPOT", "Kiln at Raisen road, demo", 14, 100000, carriage(35, 30)],
  ];
export function seedBasicRates({ s, maker, at, approve }) {
  if (s.one("SELECT 1 FROM ra_rate_sheets WHERE company_id=?", s.c)) return;
  const book = editions(s, "CPWD-BASIC").find((b) => b.state === "APPROVED"),
    itemOf = (code) => code && s.one("SELECT id FROM ra_sor_items WHERE book_id=? AND code=?", book.id, code).id;
  for (const [day, where, rates] of sheets) {
    const lines = Object.entries(rates).map(([code, [rupees, effective]]) => {
        const [name, kind, unit, item, basis, source] = resources[code],
          surveyed = code === "SAND" && where.city === "Bhopal";
        return {
          code,
          name,
          kind,
          unit,
          basis: surveyed ? "MARKET_SURVEY" : basis,
          source: source + ", demo",
          effective,
          atSource: ["SAND", "AGG20"].includes(code),
          bookItemId: itemOf(item),
          ...(surveyed
            ? { quotes: survey.map(([supplier, r]) => ({ supplier, paise: r * 100, date: effective })), chosen: 0 }
            : { ratePaise: Math.round(rupees * 100) }),
        };
      }),
      { id } = saveSheet(at(day), maker, { ...where, note: "Demo rates, invented figures", lines });
    releaseSheet(at(day), maker, id, "demo-" + id);
    approve(day, "OWN_RATE", id, ["prasad.v"]);
  }
  const day = "2026-12-02",
    add = (b) => {
      const { id } = saveLeadLift(at(day), maker, { ...place, effective: day, note: "Demo figures, invented", ...b });
      releaseLeadLift(at(day), maker, id, "demo-" + id);
      approve(day, "OWN_RATE", id, ["prasad.v"]);
    };
  for (const [code, sourceKind, sourceName, leadKm, perMilli, slabs] of leads)
    add({ kind: "LEAD", code, sourceKind, sourceName, leadKm, includedKm: 5, includedBasis: "COMPANY", includedNote: "Our rates include 5 km", perMilli, ...slabs });
  add({ kind: "LIFT", unit: "cum", liftBasis: "FLOOR", included: 5, includedBasis: "COMPANY", liftPaise: 1800 });
}
