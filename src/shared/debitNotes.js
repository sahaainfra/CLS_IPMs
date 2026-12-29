// Debit notes to subcontractors: the words, kinds and rights that the server
// and the pages share.
export const debitFlag = "ff.ctr.p1713",
  debitView = "ctr.debitnote.view",
  debitMake = "ctr.debitnote.create",
  debitPath = "/ctr/debit-notes",
  debitAnswerDays = "ctr.dn_ack_days",
  safetyOption = "ctr.opt.safety_penalty";
// The kind, its words and the cost code that is offered first.
export const debitKinds = {
  OUR_MACHINE: { label: "Our machine", costCode: "PLT-OWN" },
  OUR_LABOUR: { label: "Our labour", costCode: "LAB-SKL" },
  MATERIAL_DAMAGE: { label: "Material damage", costCode: "MAT-OTH" },
  NCR_REWORK: { label: "NCR rework", costCode: "LAB-SKL" },
  SAFETY_PENALTY: { label: "Safety penalty", costCode: "" },
  CAMP_UTILITIES: { label: "Camp and utilities", costCode: "SOH-UTIL" },
  DELAY: { label: "Delay", costCode: "" },
  WAGES_ON_BEHALF: { label: "Wages paid on behalf", costCode: "LAB-CON" },
  OTHER: { label: "Other", costCode: "" },
};
export const campServices = {
  CAMP: "Camp",
  MESS: "Mess",
  POWER: "Power",
  WATER: "Water",
};
export const debitStatuses = [
  "Draft",
  "Sent",
  "Acknowledged",
  "Disputed",
  "Not acknowledged",
  "Approved",
  "On bill",
  "Cancelled",
];
// The chips of the list and what each asks the server for.
export const debitChips = {
  All: "",
  Disputed: "Disputed",
  "Not acknowledged": "Not acknowledged",
  "Waiting with me": "WAITING",
  "On bill": "On bill",
};
export const debitDecisions = {
  UPHELD: "Upheld",
  REDUCED: "Reduced",
  CANCELLED: "Cancelled",
};
