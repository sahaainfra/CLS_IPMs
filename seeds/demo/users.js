import { provision } from "../../src/server/modules/iam/provision.js";
import { assignments } from "./catalog.js";
// People who join the demo with the Procurement step.
export const procurementPeople = [
  ["Rajesh B", "PROCMGR", "C"],
  ["Sunil T", "PROCIC", "A"],
  ["Anand K", "PROCIC", "B"],
];
// The storekeepers join with the Stores step.
export const storesPeople = [
  ["Naresh P", "SK", "A"],
  ["Yadagiri M", "SK", "B"],
];
// The quantity surveyors join with the Subcontracts step.
export const subcontractPeople = [
  ["Pavan R", "QS", "A"],
  ["Mounika S", "QS", "B"],
];
// The safety engineer joins with the no-dues of a work order.
export const safetyPeople = [["Rafi K", "HSEE", "AB"]];
// The document controller and the design coordinator join with the Drawings step.
export const drawingPeople = [
  ["Swathi K", "DOCCTRL", "AB"],
  ["Arvind S", "DESIGN", "AB"],
];
// The site supervisors: one holds a controlled copy, one named an old drawing.
export const sitePeople = [
  ["Raju B", "SUPERVISOR", "A"],
  ["Mahender G", "SUPERVISOR", "B"],
];
// The Billing and Commercial Manager joins with the Client billing step.
export const billingPeople = [["Harish N", "BILLMGR", "AB"]];
// The people of Quality, the technicians of the two site laboratories, and the
// client's consultant for NH-44, who has the partner portal only.
export const qualityPeople = [
  ["Sunitha K", "QCE", "A"],
  ["Rajesh V", "QCE", "B"],
  ["Murali D", "QCMGR", "AB"],
  ["Prakash T", "LABTECH", "A"],
  ["Yusuf M", "LABTECH", "B"],
  ["Sanjay M", "CONSULTANT", "B"],
];
// The people of Safety: an engineer at each site, the manager of both, and the safety
// persons of the clients' engineers, who have the partner portal only. Spectrum
// Consultants enters the name of its own person.
export const hsePeople = [
  ["Anil R", "HSEE", "A"],
  ["Farhan S", "HSEE", "B"],
  ["Naveen T", "HSEMGR", "AB"],
  ["Kavya P", "CLIENTHSE", "B"],
  ["Spectrum Safety", "CLIENTHSE", "A"],
];
// The Site Accountant of Lakeview joins with the Accounts step, after the papers
// of the earlier steps were made and approved without one, so the demo adds her
// last (scripts/seed-demo.mjs). From then on she checks counts, reconciliations
// and subcontractor bills at Lakeview. NH-44 has none: Naveen K covers its cash.
export const accountsPeople = [["Ramya K", "SACC", "A"]];
const earlierPeople = [
  ...assignments,
  ...procurementPeople,
  ...storesPeople,
  ...subcontractPeople,
  ...safetyPeople,
  ...drawingPeople,
  ...sitePeople,
  ...billingPeople,
  ...qualityPeople,
  ...hsePeople,
];
const add = (db, config, people, from = 0) => {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const count = () => db.prepare("SELECT total_changes() AS n").get().n,
    before = count();
  people.forEach(([name, role, scope], i) =>
    provision(db, {
      company: "CLS",
      name,
      role,
      login: name.toLowerCase().replace(" ", "."),
      mobile: String(from + i + 1).padStart(10, "0"),
      projects: [...scope].map(
        (x) => ({ A: "LVR-A", B: "NH44-B", C: null })[x],
      ),
      // E1001 (Harish M) operates the Lakeview plant.
      language: { "Naresh P": "te", "Kiran J": "te", "Harish M": "hi", "Ramesh P": "en" }[name] ?? "en",
      password: config.password,
    }),
  );
  return count() - before;
};
export const seedUsers = (db, config) => add(db, config, earlierPeople);
export const seedAccountsPeople = (db, config) =>
  add(db, config, accountsPeople, earlierPeople.length);
