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
export function seedUsers(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  [
    ...assignments,
    ...procurementPeople,
    ...storesPeople,
    ...subcontractPeople,
    ...safetyPeople,
    ...drawingPeople,
    ...sitePeople,
    ...billingPeople,
    ...qualityPeople,
  ].forEach(([name, role, scope], i) =>
    provision(db, {
      company: "CLS",
      name,
      role,
      login: name.toLowerCase().replace(" ", "."),
      mobile: String(i + 1).padStart(10, "0"),
      projects: [...scope].map(
        (x) => ({ A: "LVR-A", B: "NH44-B", C: null })[x],
      ),
      // E1001 (Harish M) operates the Lakeview plant.
      language: { "Naresh P": "te", "Kiran J": "te", "Harish M": "hi", "Ramesh P": "en" }[name] ?? "en",
      password: config.password,
    }),
  );
}
