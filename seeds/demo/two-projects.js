export const projects = [
  {
    code: "LVR-A",
    name: "Lakeview Residency",
    short: "Lakeview",
    place: "Hyderabad",
    work: "G+14, 2 towers, 312 flats",
    value: 148,
    done: 62,
    dates: ["2025-03", "2027-09"],
    wbs: ["Tower A", "Tower B"],
    site: "Lakeview site",
    store: "Tower B store",
  },
  {
    code: "NH44-B",
    name: "NH-44 Bridge Package",
    short: "NH-44 Bridge",
    place: "Kurnool",
    work: "4-lane bridge, 1.2 km, 18 piers",
    value: 86,
    done: 38,
    dates: ["2025-06", "2027-12"],
    wbs: ["Foundations", "Piers", "Deck"],
    site: "NH-44 site",
    store: "Bridge store",
  },
];
export const people = [
  ["Ravi S", "Owner"],
  ["Suresh K", "Site engineer"],
  ["Anitha R", "Store keeper"],
  ["Naveen K", "Planner"],
  ["Prasad N", "Safety officer"],
  ["Kiran J", "Accountant"],
  ["Ramesh P", "Supervisor"],
  ["Venkat S", "Buyer"],
];
export const moduleRows = [seedCoreRows, seedIamRows];
export function seedTwoProjects(db, env = globalThis.process?.env ?? {}) {
  if (
    env.ERP_DEMO_SEED !== "true" ||
    [env.NODE_ENV, env.ERP_ENV].some((mode) =>
      ["production", "staging"].includes(mode),
    )
  )
    throw Error("Demo seeding disabled");
  const before = db.size;
  for (const row of [
    { code: "CLS", name: "CLS Infra" },
    ...projects,
    ...people.map(([name, role]) => ({ code: name, name, role })),
  ]) {
    if (!db.has(row.code)) db.set(row.code, row);
  }
  for (const load of moduleRows) load(db);
  return db.size - before;
}

function tasks(prefix, entries) {
  return entries.map(
    ([title, meta, label, status, date, owner, step, to], index) => ({
      id: prefix + (index + 1),
      project: projects[index < 3 ? 0 : 1].code,
      title,
      meta,
      label,
      status,
      date,
      owner,
      step,
      to: "/admin/" + to,
    }),
  );
}
export const coreRows = tasks("CORE-", [
  [
    "Holiday list 2027",
    "Lakeview calendar",
    "Draft",
    "In progress",
    "24 Dec",
    "Admin",
    0,
    "holidays",
  ],
  [
    "Bill number series",
    "RA/LKV/2026-27",
    "Live",
    "Done",
    "01 Apr",
    "Admin",
    3,
    "numbering",
  ],
  [
    "Material receipt number series",
    "GRN/LKV/2026-27",
    "Needs approval",
    "Waiting",
    "22 Dec",
    "Sridhar V",
    1,
    "numbering",
  ],
  [
    "Night shift calendar",
    "NH-44 · 7-day week",
    "Checked",
    "In progress",
    "20 Dec",
    "Admin",
    1,
    "holidays",
  ],
  [
    "GST place of supply",
    "Andhra Pradesh",
    "Missing on 3 items",
    "Late",
    "15 Dec",
    "Padma L",
    1,
    "parameters",
  ],
  [
    "Bill number series",
    "RA/NH44/2026-27",
    "Live",
    "Done",
    "01 Apr",
    "Admin",
    3,
    "numbering",
  ],
]);
export const iamRows = tasks("IAM-", [
  [
    "Site engineer access, Tower C",
    "New joiner",
    "Manager check",
    "In progress",
    "19 Dec",
    "Anitha R",
    1,
    "assignments",
  ],
  [
    "Remove old store keeper",
    "Left on 30 Nov",
    "Done",
    "Done",
    "01 Dec",
    "Admin",
    3,
    "assignments",
  ],
  [
    "Client viewer sign-in",
    "Lakeview client",
    "Admin check",
    "Waiting",
    "20 Dec",
    "Admin",
    2,
    "users",
  ],
  [
    "Surveyor access",
    "Temporary · 30 days",
    "Requested",
    "In progress",
    "21 Dec",
    "Venkat S",
    0,
    "assignments",
  ],
  [
    "3 accounts unused for 60 days",
    "Review needed",
    "Overdue",
    "Late",
    "10 Dec",
    "Admin",
    2,
    "users",
  ],
  [
    "Finance role for Naveen K",
    "Bills up to ₹10 L",
    "Done",
    "Done",
    "12 Dec",
    "Admin",
    3,
    "assignments",
  ],
]);
function insert(db, rows) {
  for (const row of rows) if (!db.has(row.id)) db.set(row.id, row);
}
export function seedCoreRows(db) {
  insert(db, coreRows);
}
export function seedIamRows(db) {
  insert(db, iamRows);
}
