import { projects, assignments, hrRows } from "./catalog.js";
import { designations } from "./designations.js";
export const proofs = ["ID proof", "Address proof", "Photo", "Bank account"];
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
      !i && j === 14
        ? "Ramesh P"
        : i && j === 8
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
      gang:
        j >= staff + own ? (i ? "Krishna Labour" : "Lakeview Staffing") : null,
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
const details = {
  "HR-1": { kind: "onboarding", subject: "E1001" },
  "HR-2": {
    kind: "leave",
    subject: "E1003",
    start: "2026-12-24",
    end: "2026-12-26",
    quantityMilli: 3000,
  },
  "HR-3": { kind: "induction", quantityMilli: 18000 },
  "HR-4": { kind: "proof", quantityMilli: 4000 },
  "HR-5": { kind: "designation", quantityMilli: 2000 },
  "HR-6": { kind: "hiring", candidates: 0 },
};
const expiryRecords = [
  {
    project: "LVR-A",
    category: "contractor",
    contractor: "Lakeview Staffing",
    document: "CLRA licence",
    expires: "2027-03-31",
  },
  {
    project: "LVR-A",
    category: "staff",
    person: "E1001",
    document: "Driving licence",
    expires: "2026-12-28",
  },
  {
    project: "NH44-B",
    category: "staff",
    person: "E2001",
    document: "Medical certificate",
    expires: "2026-12-12",
  },
  {
    project: "NH44-B",
    category: "contractor",
    contractor: "Krishna Labour",
    document: "CLRA licence",
    expires: "2026-12-30",
  },
  {
    project: "LVR-A",
    category: "certificate",
    person: "E1003",
    document: "First aid",
    expires: "2027-01-04",
  },
];
const snapshot = "2026-12-18";
export const alerts = expiryRecords
  .filter((a) => a.category === "staff")
  .map((a) => ({
    id: a.person,
    what: a.document,
    date: new Date(a.expires).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }),
    state: a.expires < snapshot ? "Expired" : "Due",
  }));

export const hrProjects = projects.map(({ code: projectId }, i) => {
  const people = roster.filter((p) => p.project === projectId);
  return {
    projectId,
    manager: i ? "venkat.s" : "ramesh.p",
    asOf: snapshot,
    attendance: {
      shifts: i
        ? {
            name: "Night shift",
            start: "20:00",
            end: "05:00",
            breakMinutes: 60,
          }
        : { name: "Day shift", start: "08:00", end: "17:00", breakMinutes: 60 },
      policies: {
        name: i ? "Bridge roster" : "Office hours",
        minimumHoursMilli: 8000,
        graceMinutes: i ? 15 : 10,
      },
      employee: i ? "E2001" : "E1001",
      effectiveFrom: "2026-12-01",
      induction: !i,
    },
    applicants: i
      ? [
          [
            "Uma A",
            "Planning engineer",
            5000,
            "Interview",
            "",
            84000000,
            "2027-01-05",
            true,
          ],
          ["Kavya R", "Safety officer", 4000, "Screening", ""],
        ]
      : [
          [
            "Rohit N",
            "Site engineer",
            3000,
            "Screening",
            "HR-7",
            62500000,
            "2027-01-02",
          ],
          ["Aruna S", "Site engineer", 6000, "Interview", "HR-7"],
        ],
    people,
    expiries: expiryRecords
      .filter((a) => a.project === projectId)
      .map((a) => ({ person: null, contractor: null, ...a })),
    requisitions: i
      ? [
          {
            code: "HR-6",
            positions: 1,
            urgent: true,
            justification: "Road works",
          },
        ]
      : [
          {
            code: "HR-7",
            positions: 2,
            urgent: false,
            justification: "Tower C",
          },
        ],
    work: hrRows
      .filter((r) => r.project === projectId)
      .map((r) => ({
        ...details[r.id],
        code: r.id,
        title: r.title,
        reference: r.meta,
        stage: r.step,
        due: "2026-12-" + String(r.date).slice(0, 2),
        owner: people.find((p) => p.name === r.owner)?.id,
      }))
      .concat(
        i
          ? []
          : [
              {
                code: "HR-7",
                title: "Site engineer",
                kind: "hiring",
                reference: "Tower C · 2 openings",
                owner: "E1002",
                stage: 1,
                candidates: 0,
                due: "2027-01-02",
              },
            ],
      ),
  };
});
