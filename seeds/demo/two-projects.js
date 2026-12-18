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
export const moduleRows = [];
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
