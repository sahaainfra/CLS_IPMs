// Overhead and profit profiles of the demo. Every percentage is the company's own
// demo choice, not an authority's. Taxes have no rate here: the tax adviser confirms.
const line = (kind, pctMilli, note = null, basis = "RUNNING") => ({
  kind,
  pctMilli,
  basis,
  note,
});
const taxes = [
  { kind: "LABOUR_CESS", treatment: "OPEN" },
  { kind: "GST", treatment: "ADDED" },
  { kind: "ROYALTY", treatment: "OPEN" },
];
const sourceNote = "Demo profile, invented percentages";
const building = (office, site, finance, notes = {}) => [
  line("HEAD_OFFICE", office, notes.office, "DIRECT"),
  line("SITE_OVERHEAD", site, "Or worked per tender from the site plan"),
  line(
    "FINANCE",
    finance,
    "Interest on EMD, guarantees and retention, and 75 days to payment",
  ),
  line("CONTINGENCY", 1000),
  line("PROFIT", 8000, "Target of the board"),
  line("WATER", 1000, "Where the client does not supply"),
];
const versions = (facts, rows) =>
  rows.map(([day, reason, lines]) => ({
    ...facts,
    sourceNote,
    taxes,
    day,
    effectiveFrom: day,
    reason,
    lines,
  }));
export const profiles = [
  ...versions(
    {
      code: "OHP-01",
      name: "Building works",
      usedFor: "Item rate and lump sum building tenders",
      appliesTo: { discipline: "CIVIL" },
    },
    [
      ["2026-04-20", "First profile for buildings", building(3500, 6000, 1000)],
      [
        "2026-07-13",
        "Site overheads after the first quarter",
        building(3500, 6500, 1000),
      ],
      [
        "2026-12-01",
        "Head office overheads after the books of last year",
        building(4000, 6500, 1200, { office: "Last year's books give 4.03 %" }),
      ],
    ],
  ),
  // The finance cost of this one is worked out from its terms.
  ...versions(
    {
      code: "OHP-02",
      name: "Roads and bridges",
      usedFor: "Road and bridge tenders",
      appliesTo: { discipline: "ROADS" },
    },
    [
      [
        "2026-04-20",
        "First profile for roads and bridges",
        [
          line("HEAD_OFFICE", 3500, null, "DIRECT"),
          line("SITE_OVERHEAD", 5500),
          {
            ...line("FINANCE", null, "Interest on the money we wait for"),
            mode: "WORKED",
            workings: {
              interestMilli: 9000,
              marginMilli: 500,
              marginMonths: 24,
              retentionMilli: 5000,
              retentionMonths: 12,
              paymentDays: 30,
            },
          },
          line("CONTINGENCY", 1500),
          line("PROFIT", 7500),
        ],
      ],
    ],
  ),
  ...versions(
    {
      code: "OHP-03",
      name: "Percentage tenders of central departments",
      usedFor: "Bids above or below the estimated cost",
      appliesTo: { bidType: "PERCENTAGE", authorityKind: "CENTRAL" },
    },
    [
      [
        "2026-04-20",
        "First profile for percentage tenders",
        [
          line("HEAD_OFFICE", 3000, null, "DIRECT"),
          line("SITE_OVERHEAD", 5000),
          line("FINANCE", 1000),
          line("CONTINGENCY", 1000),
          line("PROFIT", 7000),
          line("WATER", 1000),
        ],
      ],
    ],
  ),
];
// What the demo books use in their own analysis. The books are invented extracts.
export const demoNorms = [
  ["CPWD-DSR-CIV", "OVERHEAD_PROFIT", 14000, "12"],
  ["CPWD-DSR-CIV", "WATER", 1000, "12"],
  ["MORTH-SDB", "PROFIT", 9000, "8"],
];
// Accounts gives ₹6.12 crore of head office and tendering on ₹152 crore of turnover.
export const bookYear = {
  year: "2025-26",
  headOfficePaise: 5_48_00_000_00,
  tenderingPaise: 64_00_000_00,
  turnoverPaise: 152_00_00_000_00,
  source: "Demo accounts of the year, invented figures",
};
