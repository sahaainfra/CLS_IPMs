// Overhead and profit profiles of the demo. Every percentage is invented. Taxes
// are not here: their rates come from the dated tax masters.
const line = (kind, name, pctMilli, basis = "DIRECT") => ({
  kind,
  name,
  pctMilli,
  basis,
});
const lines = (site, office, profit, contingency) => [
  line("SITE_OVERHEAD", "Site overheads", site),
  line("HEAD_OFFICE", "Head office overheads", office),
  line("CONTINGENCY", "Contingency", contingency),
  line("PROFIT", "Contractor's profit", profit, "RUNNING"),
];
const sourceNote = "Demo profile, invented percentages";
const profile = (code, name, usedFor, versions) =>
  versions.map(([day, reason, ...figures]) => ({
    code,
    name,
    usedFor,
    sourceNote,
    day,
    reason,
    lines: lines(...figures),
  }));
export const profiles = [
  profile(
    "OHP-01",
    "Building works",
    "Item rate and lump sum building tenders",
    [
      ["2026-04-20", "First profile for buildings", 6200, 3100, 8300, 1100],
      [
        "2026-07-13",
        "Site overheads after the first quarter",
        6700,
        3100,
        8300,
        1100,
      ],
      [
        "2026-10-12",
        "Head office overheads after the half year",
        6700,
        3400,
        8300,
        1300,
      ],
    ],
  ),
  profile("OHP-02", "Roads and bridges", "Road and bridge tenders", [
    [
      "2026-04-20",
      "First profile for roads and bridges",
      5400,
      2900,
      7600,
      1700,
    ],
  ]),
  profile(
    "OHP-03",
    "Percentage tenders of central departments",
    "Bids above or below the estimated cost",
    [
      [
        "2026-04-20",
        "First profile for percentage tenders",
        4900,
        2700,
        6800,
        900,
      ],
    ],
  ),
].flat();
