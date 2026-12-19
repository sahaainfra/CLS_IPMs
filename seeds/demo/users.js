import { provision } from "../../src/server/modules/iam/provision.js";
const assignments = [
  ["Ravi S", "DIR", "AB"],
  ["Mahesh R", "PD", "AB"],
  ["Ramesh P", "PM", "A"],
  ["Venkat S", "PM", "B"],
  ["Sravani T", "PCMGR", "AB"],
  ["Kavitha N", "PCE", "AB"],
  ["Lakshmi V", "ACCMGR", "C"],
  ["Suresh B", "CFO", "C"],
  ["Naveen K", "ACC", "BC"],
  ["Anil M", "COMMGR", "AB"],
  ...["Lakshmi K", "Suresh V", "Vamsi D", "Naveen R"].map((name) => [
    name,
    "EST",
    "AB",
  ]),
  ["Anitha R", "PLAN", "A"],
  ["Prasad N", "PLAN", "B"],
  ["Kiran J", "SE", "A"],
  ["Gopal K", "SE", "B"],
  ["Harish M", "SE", "A"],
  ["Suresh K", "HRMGR", "C"],
  ["Swathi G", "PAY", "C"],
  ["Ganesh P", "PMSUP", "A"],
  ["Srinu M", "PMSUP", "B"],
  ["Padma L", "MDSTEW", "C"],
  ["Gopal R", "MDSTEW", "C"],
  ["Sridhar V", "SYSADM", "C"],
  ["Admin CLS", "ITADM", "C"],
  ["Raju K", "SK", "AB"],
  ["Meena V", "FINEX", "AB"],
];
export function seedUsers(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  assignments.forEach(([name, role, scope], i) =>
    provision(db, {
      company: "CLS",
      name,
      role,
      login: name.toLowerCase().replace(" ", "."),
      mobile: String(i + 1).padStart(10, "0"),
      projects: [...scope].map(
        (x) => ({ A: "LVR-A", B: "NH44-B", C: null })[x],
      ),
      password: config.password,
    }),
  );
}
