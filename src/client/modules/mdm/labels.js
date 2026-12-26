import { say } from "../../../shared/words/say.js";
const keys = {
  earning: "Earning",
  deduction: "Deduction",
  "employer contribution": "Employer share",
  "attendance-based": "Attendance-based",
  taxable: "Taxable",
  pfWage: "PF wage",
  esiWage: "ESI wage",
  pt: "PT",
  active: "Active",
  fixed: "Fixed",
  formula: "Formula",
  Open: "Open|button",
  Loading: "Loading|page",
  Record: "Record|noun",
};
export const componentText = (lang) => (key) => say(lang, keys[key] ?? key);
