// Subcontractor labour and the monthly proofs: the words and rights that the
// server and the pages share.
export const labourFlag = "ff.ctr.p1714",
  labourView = "ctr.labour.view",
  labourPath = "/ctr/sub-labour",
  compliancePath = "/ctr/sub-compliance",
  labourOption = "ctr.opt.labour_compliance",
  wagesOption = "ctr.opt.wages_on_behalf",
  shortfallLimit = "ctr.sub.shortfall_pct",
  dueDay = "ctr.sub.due_days",
  waiverType = "CTR_PAY_WAIVER";
// What the subcontractor brings each month. The register holds the last three.
export const complianceItems = {
  PF: { label: "PF challan and ECR", file: true },
  ESI: { label: "ESI challan", file: true },
  WAGES: { label: "Wage register", file: true },
  BANK: { label: "Bank proof of wages paid", file: true },
  LICENCE: { label: "Labour licence", register: true },
  INSURANCE: { label: "Insurance", register: true },
  BOCW: { label: "BOCW registration", register: true },
};
export const itemStates = {
  OK: "OK",
  MISSING: "Missing",
  NA: "Not applicable",
};
export const skills = [
  "Unskilled",
  "Semi-skilled",
  "Skilled",
  "Highly skilled",
];
// Who does what. The right to see the page is one; these are the roles that
// act on it.
export const labourRoles = {
  committed: ["QS", "PROCIC", "PM"],
  diary: ["SE", "PM"],
  enter: ["QS", "HRMGR", "COMMGR"],
  verify: ["COMMGR", "HRMGR"],
  waive: ["PM", "ACCMGR"],
};
