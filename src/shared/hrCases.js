export const casePages = [
  ["review", "expenses/approvals", "hr.expense.review"],
  ["analysis", "expenses/analysis", "hr.expense.analyse"],
  ["policy", "expenses/policies", "hr.employee.view"],
  ["exit", "exit/resign", "hr.self.request"],
  ["exits", "exit/separations", "hr.cases.manage"],
  ["separation", "exit/separation", "hr.cases.manage"],
  ["clearance", "exit/clearances", "hr.self.request"],
  ["grievances", "grievances", "hr.self.request"],
  ["grievance", "grievances/new", "hr.self.request"],
  ["complaint", "grievances/grievance", "hr.self.request"],
  ["discipline", "disciplinary", "hr.cases.manage"],
  ["mine", "disciplinary/mine", "hr.self.request"],
];
export const caseForms = ["policy", "exit", "grievance", "discipline"];
export const actions = {
  exit: "submit",
  clearance: "complete",
  grievance: "submit",
  complaint: "resolve",
  discipline: "issue",
  mine: "respond",
};
