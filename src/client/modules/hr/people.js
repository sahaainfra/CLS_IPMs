import {
  projects,
  assignments,
  titles,
} from "../../../../seeds/demo/catalog.js";
export const designations = [
  ["SE", "Site engineer", "G4", 6],
  ["PM", "Project manager", "G8", 12],
  ["QS", "Quantity surveyor", "G5", 7],
  ["HR", "HR officer", "G4", 6],
  ["AC", "Accountant", "G3", 5],
  ["SS", "Site supervisor", "G3", 5],
  ["PL", "Planner", "G5", 7],
  ...["ACC", "PLAN", "PAY", "MDSTEW", "SYSADM", "HRMGR", "DIR"].map((code) => [
    code,
    titles[code],
    "",
    0,
  ]),
].map(([code, name, grade, level]) => ({
  code,
  name,
  grade,
  level,
  active: true,
}));
export const designation = (p) =>
  designations.find((d) => d.code === p.designationId);
export const job = (p) =>
  p.kind === "Staff" ? designation(p)?.name || "Without designation" : p.trade;
export function groupByDesignation(list) {
  const groups = new Map();
  for (const p of list) {
    const key = job(p);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  return groups;
}
export const proofs = ["ID proof", "Address proof", "Photo", "Bank account"];
export function marks(person) {
  return proofs.map((type) => ({
    type,
    state: person.docs?.[type] || "Missing",
  }));
}
const names = [
  "Harish M",
  "Swathi G",
  "Kiran J",
  "Anitha R",
  "Mahesh T",
  "Raju P",
  "Padma L",
  "Sridhar V",
  "Anil B",
  "Gita M",
  "Suresh K",
  "Ravi S",
  "Venkat D",
  "Lakshmi D",
  "Arjun P",
  "Asha N",
];
export const roster = projects.flatMap(({ code }, i) => {
  const staff = i ? 18 : 34,
    own = i ? 60 : 120;
  return Array.from({ length: i ? 176 : 322 }, (_, j) => {
    const worker = j >= staff;
    const id = (worker ? "W" : "E") + ((i ? 2001 : 1001) + j);
    const missing = worker && j >= staff + own && j < staff + own + (i ? 4 : 2);
    const baseName =
      i && j === 8
        ? "Gopal K"
        : i && j === 10
          ? "Naveen K"
          : i && j === 11
            ? "Venkat S"
            : names[(j + i * 8) % names.length];
    const name = baseName + (j >= names.length ? " · " + id : "");
    const assigned = assignments.find(([person]) => person === name);
    return {
      id,
      project: code,
      name,
      kind: worker
        ? j < staff + own
          ? "Own workers"
          : "Subcontract"
        : "Staff",
      designationId:
        worker || j >= staff - (i + 1)
          ? ""
          : (assigned?.[1] ?? designations[j % 7].code),
      trade: ["Mason", "Fitter", "Helper", "Carpenter"][j % 4],
      present: j < (i ? 169 : 305),
      docs: Object.fromEntries(
        proofs.map((t, k) => [
          t,
          (!k && missing) || (k === 3 && j % 5 === 1)
            ? "Missing"
            : k === 1 && j % 3 === 0
              ? "Pending"
              : "Verified",
        ]),
      ),
    };
  });
});
export function metrics(list) {
  return [
    list.length,
    list.filter((p) => p.present).length,
    list.filter((p) => marks(p)[0].state === "Missing").length,
    list.filter((p) => p.kind === "Staff" && !p.designationId).length,
  ];
}
export const alerts = [
  [
    "Staff documents",
    "Harish M",
    "Driving licence",
    "28 Dec 2026",
    "Due",
    4,
    "E1001",
    0,
  ],
  [
    "Staff documents",
    "Anil B",
    "Medical certificate",
    "12 Dec 2026",
    "Expired",
    4,
    "E2001",
    1,
  ],
  [
    "Contractor licences",
    "Krishna Labour",
    "CLRA licence",
    "30 Dec 2026",
    "Expiring",
    41,
    "",
    1,
  ],
  ["Certifications", "Kiran J", "First aid", "04 Jan 2027", "Due", 51, "", 0],
].map(([group, name, what, date, state, target, id, i]) => ({
  group,
  name,
  what,
  date,
  state,
  target,
  id,
  project: projects[i].code,
}));
