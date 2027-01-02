import { matrix10 } from "../../../../seeds/base/approval-matrix-10.js";
import { shutChains } from "../../../../seeds/base/approval-matrix-shut.js";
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
  WORD_CHANGE: [{code:"WORDS",role:"SYSADM,ITADMIN,ITADM,DIR",label:"Language approver"}],
  BUD_BUDGET:[control,pm,{...finance,dueHours:24},...standard.slice(2)],BUD_CHANGE:[control,pm,{...finance,dueHours:24},{"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amountChange", "min": 201}, "reason": "Up to 2 %"},{"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "amountChange", "min": 501}, "reason": "Up to 5 %"}],BUD_CONTINGENCY:[pm,{...finance,dueHours:24},pd],BUD_POLICY:[pm,finance,pd,{"code": "CFO", "role": "CFO", "label": "CFO", "when": {"field": "sharing", "equals": true}, "reason": "Only the sharing of the head office cost"}],
  RA_PM: [pm], RA_DIR: [director], RA_COMMGR: [{code:"COMMGR",role:"COMMGR",label:"Commercial Manager"}],
  EST_COMMERCIAL: [{code:"COMMGR",role:"COMMGR",label:"Commercial Manager"},pd],
  RMC_REQUISITION: [{"code": "QC", "role": "QCE", "label": "QC"}, {"code": "PM", "role": "PM", "label": "PM"}, {"code": "PLANT", "role": "PLANTMGR", "label": "PLANT"}],
  PLANT_LOG: [{"code": "FOREMAN", "role": "FOREMAN", "label": "Foreman verifies"}, {"code": "PMSUP", "role": "PMSUP", "label": "PMV in-charge certifies"}],
  PLANT_SERVICE_CALL: [{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerIsPm", "equals": false}, "reason": "The Project Manager made the record", "dueHours": 48}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "makerIsPm", "equals": true}, "reason": "Not needed", "dueHours": 48}],
  PLANT_SERVICE_VISIT: [{"code": "PMSUP", "role": "PMSUP", "label": "Plant and Machinery Supervisor", "when": {"field": "makerIsSupervisor", "equals": false}, "reason": "The supervisor made the record", "dueHours": 48}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerIsPm", "equals": false}, "reason": "The Project Manager made the record", "dueHours": 48}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "noApproverLeft", "equals": true}, "reason": "Not needed", "dueHours": 48}],
  MDM_STEWARD: [{ code: "STEWARD", role: "MDSTEW", label: "Category steward" }],
  MDM_PARTNER_CHANGE: [{"code": "FIN", "role": "ACCMGR", "label": "Accounts Manager"}, {"code": "CFO", "role": "CFO", "label": "Finance Head", "when": {"field": "bank", "equals": true}, "reason": "No change of the bank account"}],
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
  PROC_ORDER: [{"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager", "when": {"field": "makerRole", "except": "PROCMGR"}, "reason": "maker is the Procurement Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"any": [{"field": "amount", "min": 250000000}, {"field": "termsDeviation", "equals": true}]}, "reason": "Below ₹25 lakh"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"any": [{"field": "amount", "min": 5000000000}, {"field": "termCategories", "op": "some", "value": ["PAYMENT", "DISPUTES"]}]}, "reason": "Below ₹5 crore"}],
  PROC_RELEASE: [{"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager", "when": {"field": "makerRole", "except": "PROCMGR"}, "reason": "maker is the Procurement Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "termsDeviation", "equals": true}, "reason": "All terms standard"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "termCategories", "op": "some", "value": ["PAYMENT", "DISPUTES"]}, "reason": "Payment and disputes clauses standard"}],
  PROC_TC_LIBRARY: [{"code": "CFO", "role": "CFO", "label": "CFO"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "termCategories", "op": "some", "value": ["PAYMENT", "DISPUTES"]}, "reason": "Payment and disputes clauses not changed"}],
  PROC_OPENING: [{"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director"}],
  // Stores, provisional until Step 24. The rows of wf_definitions decide.
  INV_OPENING: [{"code": "PM", "role": "PM", "label": "Project Manager check"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 1000000000}, "reason": "Below ₹1 crore"}],
  INV_REQ: [{"code": "SK", "role": "SK", "label": "Storekeeper check"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "exception", "equals": true}, "reason": "In the plan, within budget and below ₹5 lakh"}],
  INV_GRN: [{"code": "SE", "role": "SE", "label": "Site Engineer check", "when": {"field": "measured", "equals": true}, "reason": "Not received by measurement"}, {"code": "QCE", "role": "QCE", "label": "Quality release", "when": {"field": "hold", "equals": true}, "reason": "No item on quality hold"}],
  INV_GRN_EXCEPTION: [{"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "financePaise", "min": 1000000}, "reason": "Cash purchase below ₹10,000"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "noOrder", "equals": true}, "reason": "The order will follow"}],
  INV_ISSUE: [{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "freeIssue", "equals": true}, "reason": "No free issue above the limit"}],
  INV_RETURN: [{"code": "SK", "role": "SK", "label": "Storekeeper check"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "damagedPaise", "min": 2500000}, "reason": "Damage below ₹25,000"}],
  INV_TRANSFER: [{"code": "PMFROM", "role": "PM", "label": "Project Manager, sending"}, {"code": "PMTO", "role": "PM", "label": "Project Manager, receiving", "when": {"field": "betweenProjects", "equals": true}, "reason": "Within one project"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "betweenProjects", "equals": true}, "reason": "Within one project"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "betweenPaise", "min": 50000000}, "reason": "Below ₹5 lakh"}],
  INV_GATEPASS: [{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "approval", "equals": true}, "reason": "Returnable and below ₹50,000"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "sale", "equals": true}, "reason": "No sale value"}],
  INV_ADJUST: [{"code": "SACC", "role": "SACC", "label": "Site Accountant check", "when": {"field": "siteAccountant", "equals": true}, "reason": "no Site Accountant on this project"}, {"code": "QCE", "role": "QCE", "label": "Quality check", "when": {"field": "shelfLife", "equals": true}, "reason": "Not past its shelf life"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 10000000}, "reason": "Below ₹1 lakh"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "amount", "min": 100000000}, "reason": "Below ₹10 lakh"}],
  INV_VALUE_REDUCTION: [{"code": "PM", "role": "PM", "label": "Project Manager check"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"field": "amount", "min": 10000000}, "reason": "Below ₹1 lakh in the month"}],
  INV_RECON: [{"code": "SE", "role": "SE", "label": "Site Engineer check", "when": {"field": "makerRole", "except": "SE"}, "reason": "The Storekeeper checks it"}, {"code": "SK", "role": "SK", "label": "Storekeeper check", "when": {"field": "makerRole", "except": "SK"}, "reason": "The Site Engineer checks it"}, {"code": "SACC", "role": "SACC", "label": "Site Accountant check", "when": {"field": "siteAccountant", "equals": true}, "reason": "no Site Accountant on this project"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "recovery", "equals": true}, "reason": "Nothing to recover"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "excessPaise", "min": 10000000}, "reason": "Excess below ₹1 lakh"}],
  INV_REORDER: [{"code": "PM", "role": "PM", "label": "Project Manager"}],
  INV_SCRAP: [{"code": "SE", "role": "SE", "label": "Site Engineer check"}],
  // Subcontracts, provisional until Step 24. The rows of wf_definitions decide.
  CTR_SUB_CHANGE: [{ code: "COMMGR", role: "COMMGR", label: "Commercial Manager" }],
  CTR_SUB_REG: [{"code": "STEWARD", "role": "MDSTEW", "label": "PAN, GST and firm documents"}, {"code": "BANK", "role": "MDSTEW", "label": "Bank account"}, {"code": "HRMGR", "role": "HRMGR", "label": "Labour licence, PF, ESI and insurance"}, {"code": "PM", "role": "PM", "label": "Project Manager of the first project"}, {"code": "COMMGR", "role": "COMMGR", "label": "Commercial Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "director", "equals": true}, "reason": "Not class A"}],
  CTR_WORK_CS: [{"code": "COMMGR", "role": "COMMGR", "label": "Commercial Manager check"}, {"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager", "when": {"field": "makerRole", "except": "PROCMGR"}, "reason": "maker is the Procurement Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 250000000}, "reason": "Below ₹25 lakh"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "directorPaise", "min": 5000000000}, "reason": "Below ₹5 crore and no line below cost"}],
  CTR_WO_RELEASE: [{"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager", "when": {"field": "makerRole", "except": "PROCMGR"}, "reason": "maker is the Procurement Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "negative", "equals": true}, "reason": "No negative margin"}],
  CTR_WO: [{"code": "COMMGR", "role": "COMMGR", "label": "Commercial Manager check"}, {"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager", "when": {"field": "makerRole", "except": "PROCMGR"}, "reason": "maker is the Procurement Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 250000000}, "reason": "Below ₹25 lakh"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "directorPaise", "min": 5000000000}, "reason": "Below ₹5 crore and no line below cost"}],
  CTR_WO_OPENING: [{"code": "COMMGR", "role": "COMMGR", "label": "Commercial Manager check"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director"}],
  CTR_JMS: [{"code": "QS", "role": "QS", "label": "Quantity Surveyor check"}, {"code": "PM", "role": "PM", "label": "Project Manager test-check", "when": {"field": "testCheck", "equals": true}, "reason": "No line to test-check"}],
  CTR_SUB_BILL: [{"code": "SE", "role": "SE", "label": "Site Engineer check"}, {"code": "SACC", "role": "SACC", "label": "Site Accountant check", "when": {"field": "siteAccountant", "equals": true}, "reason": "no Site Accountant on this project"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "directorPaise", "min": 250000000}, "reason": "Net below ₹25 lakh"}],
  CTR_ADVANCE: [{"code": "GUARANTEE", "role": "ACC", "label": "Bank guarantee check"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 100000000}, "reason": "Below ₹10 lakh"}],
  CTR_PAY_WAIVER: [{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerRole", "except": "PM"}, "reason": "The Project Manager asked for it"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "Finance asked for it"}],
  CTR_DEBIT_NOTE: [{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerRole", "except": "PM"}, "reason": "maker is the Project Manager"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 10000000}, "reason": "Below ₹1 lakh"}],
  CTR_MAT_RECON: [{"code": "SE", "role": "SE", "label": "Site Engineer check"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "recovery", "equals": true}, "reason": "Nothing to recover"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 10000000}, "reason": "Recovery below ₹1 lakh"}],
  CTR_RET_RELEASE: [{"code": "SE", "role": "SE", "label": "Site Engineer check"}, {"code": "QCE", "role": "QCE", "label": "Quality check"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 50000000}, "reason": "Below ₹5 lakh"}],
  CTR_NO_DUES: [{"code": "SK", "role": "SK", "label": "Material"}, {"code": "PMSUP", "role": "PMSUP", "label": "Machines and tools"}, {"code": "HSEE", "role": "HSEE", "label": "Safety and camp"}, {"code": "HRMGR", "role": "HRMGR", "label": "Labour dues, PF and ESI"}, {"code": "QCE", "role": "QCE", "label": "No open NCR"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}],
  CTR_WO_CLOSE: [{"code": "SE", "role": "SE", "label": "Final measurement", "when": {"field": "full", "equals": true}, "reason": "The closing checklist is switched off"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "full", "equals": true}, "reason": "The closing checklist is switched off"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "full", "equals": true}, "reason": "The closing checklist is switched off"}],
  CTR_SUB_CERT: [{"code": "SE", "role": "SE", "label": "Site Engineer check"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "PD", "role": "PD", "label": "Project Director"}],
  // Drawings, provisional until Step 24. The rows of wf_definitions decide.
  ENGG_DRAWING_IFC: [{"code":"DOC_CHECK","role":"DOCCTRL","label":"Document control check","recorded":"engg.docCheck","when":{"field":"docCheck","equals":"FAILED"},"reason":"Checked when it is sent"},{"code":"CLIENT","role":"DOCCTRL","label":"Client's approval","recorded":"engg.clientAnswer","when":{"field":"clientAnswer","equals":"MISSING"},"reason":"The option is switched off"},{"code":"DESIGN","role":"DESIGN","label":"Design Coordinator"},{"code":"PM","role":"PM","label":"Project Manager"}],
  ENGG_TRANSMITTAL: [{"code":"DOC_CHECK","role":"DOCCTRL","label":"Document control check","recorded":"engg.docCheck","when":{"field":"docCheck","equals":"FAILED"},"reason":"Checked when it is sent"},{"code":"DESIGN","role":"DESIGN","label":"Design Coordinator"}],
  ENGG_RFI_ISSUE: [{"code": "DESIGN", "role": "DESIGN", "label": "Design Coordinator"}],
  BIM_MODEL_RELEASE: [{"code": "PM", "role": "PM", "label": "Project Manager"}],
  ENGG_RFI_CLOSE: [{"code": "CM", "role": "CM", "label": "Construction Manager"}],
  ENGG_WITHDRAWAL: [{"code":"DESIGN","role":"DESIGN","label":"Design Coordinator"},{"code":"PM","role":"PM","label":"Project Manager"}],
  // Site work, provisional until Step 24. The rows of wf_definitions decide.
  SITE_DAILY_LABOUR: [{"code": "SE", "role": "SE", "label": "Site Engineer check", "when": {"field": "makerRole", "equals": ""}, "reason": "maker is not the Site Supervisor"}, {"code": "CM", "role": "CM", "label": "Construction Manager check", "when": {"field": "makerRole", "except": ""}, "reason": "the Site Engineer checks it"}],
  SITE_DAILY_MEASURES: [{"code": "SE", "role": "SE", "label": "Site Engineer check", "when": {"field": "makerRole", "except": "SE"}, "reason": "maker is the Site Engineer"}, {"code": "CM", "role": "CM", "label": "Construction Manager check", "when": {"field": "makerRole", "equals": "SE"}, "reason": "the Site Engineer checks it"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "pmApproval", "equals": true}, "reason": "The option is switched off"}],
  SITE_DPR: [{"code": "SE", "role": "SE", "label": "Site Engineer check", "when": {"field": "scope", "equals": "SUPERVISOR"}, "reason": "the report of the site"}, {"code": "CM", "role": "CM", "label": "Construction Manager", "when": {"field": "scope", "equals": "SITE"}, "reason": "it goes into the report of the site"}],
  SITE_HINDRANCE: [{"code": "CM", "role": "CM", "label": "Construction Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "cause", "equals": "CLIENT"}, "reason": "The cause is not the client"}],
  // Quality, provisional until ERP-112. The rows of wf_definitions decide.
  QA_ITP: [{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}],
  QA_INSPECTION_REQUEST: [{"code": "QCE", "role": "QCE", "label": "Quality Engineer"}],
  // At a step where the ITP lets the Project Manager inspect too.
  QA_INSPECTION_REQUEST_PM: [{"code": "QCPM", "role": "QCE,PM", "label": "Quality Engineer or Project Manager"}],
  QA_POUR_CARD: [{"code": "QCE", "role": "QCE", "label": "Quality Engineer check"}, {"code": "PM", "role": "PM", "label": "Pouring permission of the Project Manager"}],
  QA_NCR_CLOSURE: [{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "pmClosure", "equals": true}, "reason": "Not Major or Critical, or the option is switched off"}],
  // The Quality Manager asks for it, the Project Manager agrees.
  QA_NCR_CONCESSION: [{"code": "PM", "role": "PM", "label": "Project Manager"}],
  QA_CUBE_TEST: [{"code": "QCE", "role": "QCE", "label": "Quality Engineer check", "when": {"field": "missed", "equals": false}, "reason": "A missed test is closed by the Quality Manager"}, {"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}],
  QA_MATERIAL_TEST: [{"code": "QCE", "role": "QCE", "label": "Quality Engineer check", "when": {"field": "missed", "equals": false}, "reason": "A missed test is closed by the Quality Manager"}, {"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}],
  QA_CHECKLIST_CHANGE: [{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager", "when": {"field": "byManager", "equals": false}, "reason": "The Quality Manager asked for it"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "companyWide", "equals": true}, "reason": "Only for this project"}],
  // ERP-109
  QA_CONTRACT_RULES: [{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager", "when": {"field": "byManager", "equals": false}, "reason": "The Quality Manager asked for it"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "byLead", "equals": false}, "reason": "The Project Manager asked for it"}],
  QA_METHOD_STATEMENT: [{"code": "HSEE", "role": "HSEE", "label": "Safety Engineer check", "when": {"field": "safety", "equals": true}, "reason": "No safety aspects"}, {"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager", "when": {"field": "byManager", "equals": false}, "reason": "The Quality Manager wrote it"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "byManager", "equals": true}, "reason": "The Quality Manager decides"}],
  QA_EXTERNAL_SAMPLE: [{"code": "QCE", "role": "QCE", "label": "Quality Engineer check"}, {"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}],
  // ERP-112
  QA_POINT_WAIVER: [{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}],
  // Safety, provisional until ERP-127. The rows of wf_definitions decide.
  HSE_PLAN: [{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}],
  HSE_HIRA: [{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "extreme", "equals": true}, "reason": "The risk that stays is not extreme"}],
  HSE_JSA: [{"code": "HSEE", "role": "HSEE", "label": "Safety Engineer"}, {"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager", "when": {"field": "highRisk", "equals": true}, "reason": "No permit of high risk"}],
  HSE_PERMIT: [{"code": "HSEE", "role": "HSEE", "label": "Safety Engineer issues"}, {"code": "CM", "role": "CM", "label": "Construction Manager authorises", "when": {"field": "highRisk", "equals": true}, "reason": "Not a permit of high risk"}],
  HSE_PERMIT_EXTENSION: [{"code": "HSEE", "role": "HSEE", "label": "Safety Engineer issues"}, {"code": "CM", "role": "CM", "label": "Construction Manager authorises", "when": {"field": "highRisk", "equals": true}, "reason": "Not a permit of high risk"}],
  HSE_PENALTY: [{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 10000000}, "reason": "Below ₹1 lakh"}],
  HSE_CLIENT_PENALTY: [{"code": "PM", "role": "PM", "label": "Project Manager"}],
  HSE_PENALTY_RULES: [{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "companyWide", "equals": false}, "reason": "For every project"}, {"code": "PD", "role": "PD", "label": "Project Director"}],
  HSE_WORKER_REMOVAL: [{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerIsPm", "equals": false}, "reason": "The Project Manager made the record"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "makerIsPm", "equals": true}, "reason": "Not needed"}],
  HSE_ARRANGEMENT: [{"code": "PM", "role": "PM", "label": "Project Manager"}],
  HSE_INCIDENT_CLOSURE: [{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "serious", "equals": true}, "reason": "No lost-time injury or fatality"}],
  HSE_CHECKLIST_CHANGE: [{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "companyWide", "equals": true}, "reason": "Only for this project"}],
  SITE_QUANTITIES: [{"code": "QS", "role": "QS", "label": "Quantity Surveyor check", "when": {"field": "makerRole", "except": "QS"}, "reason": "maker is the Quantity Surveyor"}, {"code": "PM", "role": "PM", "label": "Project Manager"}],
  SITE_WORK_ITEM: [{"code": "REVIEWER", "role": "CM,PM,SE,SUPERVISOR,PD,DIR,PLAN,SK", "label": "Reviewer check"}],
  // Client billing, provisional until Step 24. The rows of wf_definitions decide.
  BILL_ADVANCE: [{"code":"ACCMGR","role":"ACCMGR","label":"Accounts Manager"}],
  BILL_CERTIFICATION: [{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"},{"code":"PM","role":"PM","label":"Project Manager"}],
  BILL_CHECKLIST: [{"code":"PM","role":"PM","label":"Project Manager"}],
  BILL_DEDUCTION: [{"code":"PM","role":"PM","label":"Project Manager"}],
  BILL_GUARANTEE: [{"code":"PM","role":"PM","label":"Project Manager"}],
  BILL_MB: [{"code":"SE","role":"SE","label":"Site Engineer"},{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"}],
  BILL_OVERRIDE: [{"code":"PD","role":"PD","label":"Project Director"}],
  BILL_RECEIPT: [{"code":"ACCMGR","role":"ACCMGR","label":"Accounts Manager"}],
  BILL_TAX_INVOICE: [{"code":"ACCMGR","role":"ACCMGR","label":"Accounts Manager"}],
  BILL_TERMS: [{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"makerIsPm","equals":false},"reason":"The Project Manager made the change"},{"code":"PD","role":"PD","label":"Project Director","when":{"any":[{"field":"billed","equals":true},{"field":"makerIsPm","equals":true}]},"reason":"No bill follows these terms yet"}],
  BILL_VARIATION: [{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"},{"code":"PM","role":"PM","label":"Project Manager"}],
  BILL_VARIATION_ANSWER: [{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"scope","equals":true},"reason":"The contract does not change"}],
  BILL_TYPE_CHANGE: [{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"makerRole","except":"PM"},"reason":"The Project Manager made the change"},{"code":"PD","role":"PD","label":"Project Director"}],
  BILL_STAGE_CHANGE: [{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"makerRole","except":"PM"},"reason":"The Project Manager made the change"},{"code":"PD","role":"PD","label":"Project Director"}],
  CLIENT_BILL: [{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"PD","role":"PD","label":"Project Director","when":{"any":[{"field":"final","equals":true},{"field":"override","equals":true}]},"reason":"Not a final bill and no gate override"}],
  // Supplier bills. The rows of wf_definitions decide.
  // A manual voucher of Accounts. The limit of the CFO is an option.
  FIN_VOUCHER: [{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the voucher"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"any": [{"field": "cfo", "equals": true}, {"field": "makerRole", "equals": "ACCMGR"}]}, "reason": "Below the limit of the CFO"}],
  FIN_AP_BILL: [{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the bill"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"any": [{"field": "cfo", "equals": true}, {"field": "makerRole", "equals": "ACCMGR"}]}, "reason": "Below the limit of the CFO"}],
  FIN_AP_DIRECT: [{"code": "HEAD", "role": "PM", "label": "Project Manager", "when": {"field": "place", "equals": "PROJECT"}, "reason": "A bill of the head office"}, {"code": "HOHEAD", "role": "DIR", "label": "Director", "when": {"field": "place", "equals": "HO"}, "reason": "A bill of a project"}, {"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the bill"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"any": [{"field": "cfo", "equals": true}, {"field": "makerRole", "equals": "ACCMGR"}]}, "reason": "Below the limit of the CFO"}],
  // A cost that moves between two projects. The rows of wf_definitions decide.
  FIN_CENTRE_TRANSFER: [{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the paper"}, {"code": "CFO", "role": "CFO", "label": "CFO"}],
  // Payment runs and the exceptions of the cash limit. The bands are dated master data.
  FIN_PAYMENT: [{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the run"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"any": [{"field": "cfo", "equals": true}, {"field": "makerRole", "equals": "ACCMGR"}]}, "reason": "Below the band of the CFO"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "director", "equals": true}, "reason": "Below the band of a Director"}],
  // A budget line above its budget, with the reason of the Project Manager.
  FIN_BUDGET_RELEASE: [{"code": "PD", "role": "PD", "label": "Project Director"}],
  FIN_ASSET: [{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the paper"}, {"code": "CFO", "role": "CFO", "label": "CFO"}],
  // A GST credit that is claimed before it is in GSTR-2B (ERP-173).
  FIN_GST_ITC: [{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the paper"}, {"code": "CFO", "role": "CFO", "label": "CFO"}],
  FIN_CASH_EXCEPTION: [{"code": "CFO", "role": "CFO", "label": "CFO"}],
  // Money papers whose pages come with later prompts of Accounts (ERP-189).
  FIN_IMPREST: [{"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager"}],
  FIN_CLIENT_CREDIT: [{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"field": "cfo", "equals": true}, "reason": "Below the limit of the CFO"}],
  FIN_WRITE_OFF: [{"code": "CFO", "role": "CFO", "label": "CFO"}, {"code": "DIR", "role": "DIR", "label": "Director"}],
  FIN_REVENUE: [{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager"}, {"code": "CFO", "role": "CFO", "label": "CFO"}],
  FIN_PERIOD_CLOSE: [{"code": "CFO", "role": "CFO", "label": "CFO"}],
  FIN_PERIOD_REOPEN: [{"code": "CFO", "role": "CFO", "label": "CFO"}, {"code": "DIR", "role": "DIR", "label": "Director"}],
  FIN_GUARANTEE_MONEY: [{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the paper"}, {"code": "CFO", "role": "CFO", "label": "CFO"}],
  FIN_BANK_LETTER: [{"code": "CFO", "role": "CFO", "label": "CFO"}],
  STANDARD_PROJECT_NO_MONEY: [pm, noMoney, pd],
  // Tenders and rate schedules. The rows of wf_definitions decide.
  ...matrix10,
  ...shutChains,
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
export function applies({ when, code }, context) {
  if (!when) return true;
  // One of several reasons is enough, like a high value or changed terms.
  if (when.any) return when.any.some((x) => applies({ when: x, code }, context));
  const value = context[when.field];
  if (when.op === "in") return when.value.includes(value);
  // The document names a list, and one name of the step is enough.
  if (when.op === "some")
    return !!value && when.value.some((x) => value.includes(x));
  // A module may keep the amount of a step in its settings.
  if ("min" in when) return value >= (context.limits?.[code] ?? when.min);
  if ("except" in when) return value !== when.except;
  return value === when.equals;
}
