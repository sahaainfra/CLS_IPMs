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
const moved = /^Stores has moves of this item in (.+)\. The stock unit stays$/;
export const componentText = (lang) => (key) => {
  const unit = moved.exec(key)?.[1];
  return unit
    ? say(
        lang,
        "Stores has moves of this item in {unit}. The stock unit stays",
        {
          unit,
        },
      )
    : say(lang, keys[key] ?? key);
};
