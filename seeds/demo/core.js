import { coreRows } from "./catalog.js";
import { numberSeries } from "./numbering.js";
const holidays = [
  ["01-01", "New Year's Day"],
  ["01-14", "Sankranti"],
  ["01-26", "Republic Day"],
  ["04-14", "Ambedkar Jayanti"],
  ["05-01", "Labour Day"],
  ["08-15", "Independence Day"],
  ["10-02", "Gandhi Jayanti"],
  ["11-01", "Company holiday"],
  ["12-25", "Christmas"],
  ["12-31", "Year-end holiday"],
];
const common =
  "PRJ WBS EMP ATT LEV VEN SUP EST RA BOQ CTR BUD DPR PR PO GRN INV BILL";
const details = {
  "CORE-1": {
    kind: "calendar",
    calendarYear: 2027,
    calendarStep: "Draft",
    holidays: [
      ...holidays,
      ["01-15", "Project holiday"],
      ["06-02", "Telangana Formation Day"],
    ],
  },
  "CORE-2": { kind: "series", series: "RA", live: true },
  "CORE-3": { kind: "series", series: "GRN", live: false },
  "CORE-4": {
    kind: "calendar",
    calendarYear: 2027,
    calendarStep: "Checked",
    days: 7,
    shift: "Night",
    holidays,
  },
  "CORE-5": { kind: "gst", items: ["CEM-00001", "STL-00001", "CEM-00002"] },
  "CORE-6": { kind: "series", series: "RA", live: true },
};
const logins = {
  Admin: "admin.cls",
  "Sridhar V": "sridhar.v",
  "Padma L": "padma.l",
};
export const setups = [
  ["LVR-A", "LKV", common + " SCH ACT WO SUB MR RFQ"],
  ["NH44-B", "NH44", common],
].map(([projectId, prefix, keys]) => ({
  projectId,
  prefix,
  year: 2026,
  closedYears: [2024, 2025],
  parameters:
    projectId === "LVR-A"
      ? [
          ["invoice_rounding", "Rupee", "In review"],
          ["working_week", "Monday–Saturday", "In review"],
          ["default_store", "Tower B store", "Draft"],
        ]
      : [
          ["working_week", "Monday–Sunday", "Live"],
          ["invoice_rounding", "Rupee", "Draft"],
        ],
  series: keys
    .split(" ")
    .map((key) => numberSeries.find((s) => s.series === key)),
  records: coreRows
    .filter((r) => r.project === projectId)
    .map((r) => ({
      ...r,
      ...details[r.id],
      login: logins[r.owner],
      due:
        "2026-" +
        (r.date.endsWith("Apr") ? "04" : "12") +
        "-" +
        r.date.slice(0, 2),
    })),
}));
