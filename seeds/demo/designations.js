import { titles } from "./catalog.js";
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
