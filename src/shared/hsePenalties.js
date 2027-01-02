// Violations and penalties: the pages, the papers in the approval engine and the words
// that the server and the pages share. Every amount stands in the schedule, none here.
export const penaltiesPath = "/hse/penalties",
  schedulePath = "/hse/penalty-schedule",
  clientPenaltiesPath = "/hse/client-penalties",
  rulesType = "HSE_PENALTY_RULES",
  removalType = "HSE_WORKER_REMOVAL",
  arrangementType = "HSE_ARRANGEMENT",
  warningFormat = "CLS/HSE/F-07";
// The third time of one worker within the days of the option.
export const removalAt = 3;
export const ruleScopes = {
  COMPANY: "Every project",
  PROJECT: "Only this project",
  WORK_ORDER: "One work order",
};
export const changeStates = {
  SUBMITTED: "Waiting for approval",
  APPROVED: "Approved",
  REFUSED: "Sent back",
};
export const removalStates = {
  WAITING: "Waiting for approval",
  APPROVED: "On the removal list",
  KEPT: "Stays at work",
  LIFTED: "Back at work",
};
export const arrangementStates = {
  WAITING: "Waiting for approval",
  APPROVED: "Approved",
  SENT_BACK: "Sent back",
};
export const costKinds = {
  LABOUR: "Our labour",
  MATERIAL: "Material from the store",
  VENDOR: "Vendor or hire",
};
export const passOnResults = {
  FULL: "Full",
  PART: "Part",
  OURS: "Ours",
};
/** 1st, 2nd, 3rd and after. @param {number} n */
export const timeWords = (n) => (n >= 3 ? "3rd and after" : n === 2 ? "2nd" : "1st");
