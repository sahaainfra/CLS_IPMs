// Closing a work order: the words, rights and departments that the server and
// the pages share.
export const closureFlag = "ff.ctr.p1715",
  closureView = "ctr.closure.view",
  closureMake = "ctr.closure.create",
  closurePath = "/ctr/closing",
  noDuesPath = "/ctr/no-dues",
  certificatePath = "/ctr/completion-certificates",
  closureOption = "ctr.opt.closure_no_dues";
// Each department of the no-dues in the order of its approval: what it answers
// for, and the cost code of the amount it names.
export const departments = {
  SK: {
    label: "Stores",
    covers: "Material and its final account",
    costCode: "MAT-OTH",
  },
  PMSUP: {
    label: "Plant and machinery",
    covers: "Machines, tools and fuel",
    costCode: "PLT-OWN",
  },
  HSEE: {
    label: "Safety",
    covers: "PPE, camp vacated and incidents",
    costCode: "",
  },
  HRMGR: {
    label: "HR",
    covers: "Labour dues, PF, ESI and wage register",
    costCode: "LAB-CON",
  },
  QCE: {
    label: "Quality",
    covers: "No open NCR, test records",
    costCode: "LAB-SKL",
  },
  FIN: {
    label: "Accounts",
    covers: "No recovery pending, TDS certificates",
    costCode: "",
  },
};
// The rows of the closing checklist and the page where each is put right.
export const checklist = {
  MEASUREMENTS: { label: "Measurements approved", path: "/ctr/measurements" },
  UNBILLED: { label: "Measured work billed", path: "/ctr/ready-to-bill" },
  NOTES: { label: "Debit notes decided", path: "/ctr/debit-notes" },
  ADVANCE: { label: "Advance recovered", path: "/ctr/advances" },
  MATERIAL: { label: "Material account", path: "/ctr/material-recons" },
  TOOLS: { label: "Our machines and tools", path: "/ctr/material-recons" },
  NCRS: { label: "NCRs closed", path: "/ctr/ncr-holds" },
  LABOUR: { label: "Labour compliance", path: "/ctr/sub-compliance" },
  GUARANTEES: { label: "Guarantees returned", path: "/ctr/sub-guarantees" },
};
export const paperStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  APPROVED: "Approved",
};
