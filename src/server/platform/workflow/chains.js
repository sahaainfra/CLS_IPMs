const pm = { code: "PM", role: "PM", label: "Project Manager" };
const finance = { code: "FIN", role: "ACCMGR", label: "Finance" };
const control = {
  code: "PCMGR",
  role: "PCMGR",
  label: "Project Controls Manager",
};
const pd = { code: "PD", role: "PD", label: "Project Director" };
const director = { code: "DIR", role: "DIR", label: "Director" };
const noMoney = {
  ...finance,
  when: { field: "money", equals: true },
  reason: "No money involved",
};
const standard = [
  pm,
  finance,
  pd,
  {
    ...director,
    when: { field: "amount", min: 50000000000 },
    reason: "Below ₹50 crore",
  },
];
export const chains = {
  BUD_BUDGET:[control,pm,{...finance,dueHours:24},...standard.slice(2)],BUD_CHANGE:[control,pm,{...finance,dueHours:24},{"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amountChange", "min": 201}, "reason": "Up to 2 %"},{"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "amountChange", "min": 501}, "reason": "Up to 5 %"}],BUD_CONTINGENCY:[pm,{...finance,dueHours:24},pd],BUD_POLICY:[pm,finance,pd],
  RA_PM: [pm], RA_DIR: [director], RA_COMMGR: [{code:"COMMGR",role:"COMMGR",label:"Commercial Manager"}],
  EST_COMMERCIAL: [{code:"COMMGR",role:"COMMGR",label:"Commercial Manager"},pd],
  RMC_REQUISITION: [{"code": "QC", "role": "QCE", "label": "QC"}, {"code": "PM", "role": "PM", "label": "PM"}, {"code": "PLANT", "role": "PLANTMGR", "label": "PLANT"}],
  PLANT_LOG: [{"code": "FOREMAN", "role": "FOREMAN", "label": "Foreman verifies"}, {"code": "PMSUP", "role": "PMSUP", "label": "PMV in-charge certifies"}],
  PLANT_SERVICE_CALL: [{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerIsPm", "equals": false}, "reason": "The Project Manager made the record", "dueHours": 48}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "makerIsPm", "equals": true}, "reason": "Not needed", "dueHours": 48}],
  PLANT_SERVICE_VISIT: [{"code": "PMSUP", "role": "PMSUP", "label": "Plant and Machinery Supervisor", "when": {"field": "makerIsSupervisor", "equals": false}, "reason": "The supervisor made the record", "dueHours": 48}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerIsPm", "equals": false}, "reason": "The Project Manager made the record", "dueHours": 48}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "noApproverLeft", "equals": true}, "reason": "Not needed", "dueHours": 48}],
  MDM_STEWARD: [{ code: "STEWARD", role: "MDSTEW", label: "Category steward" }],
  PAY_REVIEW:[{code:"HRMGR",role:"HRMGR",label:"HR Manager",when:{field:"makerRole",except:"HRMGR"}},{code:"DIR",role:"DIR",label:"Director"}],
  IT_REQUISITION: [{"code": "HRMGR", "role": "HRMGR", "label": "Department head", "when": {"field": "makerRole", "except": "HRMGR"}}, {"code": "COMMGR", "role": "COMMGR", "label": "Department head", "when": {"field": "makerRole", "equals": "HRMGR"}}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "reasonType", "except": "director"}}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "reasonType", "equals": "director"}}],
  OPS_RESTORE: [{"code": "SUPERADMIN", "role": "SUPERADMIN", "label": "Super Admin"}, {"code": "DIR", "role": "DIR", "label": "Director"}],
  OPS_DOWNLOAD: [{"code": "SUPERADMIN", "role": "SUPERADMIN", "label": "Super Admin"}],
  OPS_POLICY: [{"code": "DIR", "role": "DIR", "label": "Director"}],
  OPS_PROJECT_POLICY: [{"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "reasonType", "except": "director"}}, {"code": "SUPERADMIN", "role": "SUPERADMIN", "label": "Super Admin", "when": {"field": "reasonType", "equals": "director"}}],
  OPS_PROJECT_DOWNLOAD: [{"code": "SUPERADMIN", "role": "SUPERADMIN", "label": "Super Admin"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "reasonType", "equals": "readable"}}],
  MIS_COMPANY: [{"code": "HRMGR", "role": "HRMGR", "label": "Department head"}, {"code": "DIR", "role": "DIR", "label": "Director"}],
  MIS_PROJECT: [{"code": "PAY", "role": "PAY", "label": "Department in-charge"}, {"code": "HRMGR", "role": "HRMGR", "label": "Department head"}, {"code": "PM", "role": "PM", "label": "Project Manager"}],
  HR_WORK: [
    { ...pm, label: "Manager" },
    { code: "HRMGR", role: "HRMGR", label: "HR" },
  ],
  // Any one of the Director, the Project Director or the CFO decides.
  HR_JOINING: [
    {
      code: "HRMGR",
      role: "HRMGR",
      label: "HR check",
      when: { field: "makerRole", except: "HRMGR" },
      reason: "HR Manager made the entry",
    },
    { code: "MANAGEMENT", role: "DIR,PD,CFO", label: "Management" },
  ],
  IAM_ACCESS: [
    { ...pm, label: "Manager" },
    { code: "ITADM", role: "ITADM", label: "Admin" },
  ],
  CORE_HOLIDAY: [director],
  CORE_SIGNOFF: [
    { code: "SETTINGS_OWNER", role: "ITADM", label: "Company Settings owner" },
    director,
  ],
  // A change of a paper's format: the manager of its module, then the Director.
  CORE_FORMAT_PROCMGR: [{ code: "PROCMGR", role: "PROCMGR", label: "Procurement Manager" }, director],
  CORE_FORMAT_COMMGR: [{ code: "COMMGR", role: "COMMGR", label: "Commercial Manager" }, director],
  CORE_FORMAT_ACCMGR: [{ code: "ACCMGR", role: "ACCMGR", label: "Accounts Manager" }, director],
  CORE_FORMAT_HRMGR: [{ code: "HRMGR", role: "HRMGR", label: "HR Manager" }, director],
  CORE_SERIES_ADMIN: [
    { code: "ITADM", role: "ITADM", label: "IT Administrator" },
  ],
  CORE_SERIES: [
    { code: "SYSADM", role: "SYSADM", label: "System Administrator" },
  ],
  STANDARD_PROJECT: standard,
  PROJECT_CONTROL: [control, ...standard],
  PLAN_SCHEDULE: [{ ...control, dueHours: 48 }, { ...pm, dueHours: 48 }],
  PLAN_BASELINE: [
    { ...control, dueHours: 48 },
    { ...pm, dueHours: 48 },
    { ...noMoney, dueHours: 24, when: { field: "revisionType", op: "in", value: ["EOT", "SCOPE"] } },
    { ...pd, dueHours: 72 },
  ],
  PLAN_WEEKLY: [
    { code: "CM", label: "Construction Manager", role: "CM", dueHours: 48 },
    { ...pm, dueHours: 48 },
  ],
  PLAN_DELAY: [
    { ...pm, dueHours: 48 },
    { ...noMoney, dueHours: 24, when: { field: "impactDays", min: 1 } },
    { code: "COMMGR", label: "Commercial Manager", role: "COMMGR", dueHours: 72 },
  ],
  PLAN_LIGHT: [control, pm, noMoney],
  // Procurement, provisional until Step 24. The Procurement Manager's own document skips the first step.
  PROC_PLAN: [{"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager", "when": {"field": "makerRole", "except": "PROCMGR"}, "reason": "maker is the Procurement Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "money", "equals": true}, "reason": "nothing is committed"}],
  PROC_INDENT: [{"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}],
  PROC_ORDER: [{"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager", "when": {"field": "makerRole", "except": "PROCMGR"}, "reason": "maker is the Procurement Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 250000000}, "reason": "Below ₹25 lakh"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "amount", "min": 5000000000}, "reason": "Below ₹5 crore"}],
  PROC_RELEASE: [{"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager", "when": {"field": "makerRole", "except": "PROCMGR"}, "reason": "maker is the Procurement Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}],
  PROC_OPENING: [{"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director"}],
  STANDARD_PROJECT_NO_MONEY: [pm, noMoney, pd],
  FIN_MASTER: [
    {
      ...finance,
      code: "ACCMGR",
      label: "Accounts Manager (Finance) check",
      when: { field: "makerRole", except: "ACCMGR" },
      reason: "maker is the Accounts Manager",
    },
    { code: "CFO", role: "CFO", label: "CFO" },
  ],
  HR_PAY: [{ code: "HRMGR", role: "HRMGR", label: "HR Manager" }, director],
};
export const documentChains = {
  TEST_DOC: "STANDARD_PROJECT",
  BUD_BUDGET: "PROJECT_CONTROL",
  BUD_CHANGE: "PROJECT_CONTROL",
  BUD_CONTINGENCY: "PROJECT_CONTROL",
  PLAN_BASELINE: ({ revisionType }) =>
    ["EOT", "Scope"].includes(revisionType) ? "PROJECT_CONTROL" : "PLAN_LIGHT",
  PLAN_SCHEDULE: "PLAN_LIGHT",
  PLAN_LOOKAHEAD: "PLAN_LIGHT",
  PLAN_WEEKLY: "PLAN_LIGHT",
  FMC_CHANGE: "FIN_MASTER",
  HR_PAYROLL: "HR_PAY",
};
export function applies({ when }, context) {
  if (!when) return true;
  const value = context[when.field];
  if (when.op === "in") return when.value.includes(value);
  if ("min" in when) return value >= when.min;
  if ("except" in when) return value !== when.except;
  return value === when.equals;
}
