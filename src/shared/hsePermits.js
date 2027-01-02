// The pages of the permits to work and the words that the server and the pages share (ERP-118).
export const permitsPath = "/hse/permits",
  requestPath = "/hse/permit-request",
  boardPath = "/hse/permit-board",
  approvalsPath = "/hse/permit-approvals";
// What a permit waits for from this person.
export const waitWords = {
  ISSUE: "To issue",
  AUTHORISE: "To authorise",
  TIME: "More time to decide",
  CLOSE: "To close",
};
export const boardColumns = {
  active: "Active",
  waiting: "Waiting",
  ending: "Ends within 30 minutes",
  open: "Expired, not closed",
  refused: "Refused",
};
export const gateWords = {
  REQUEST: "Request",
  DECISION: "Decision",
  WORK: "Start of work",
  PERMIT_WORKER: "Worker",
  GATE: "Worker gate",
  MACHINE: "Crane",
  LABOUR: "Daily labour",
  MEASURE: "Measurement",
  POUR: "Pour",
};
// The address of the form of a work: of a work item, an activity or a machine.
export const requestOf = (kind, id, type = "", day = "") =>
  [kind, id, type, day].map(encodeURIComponent).join("~");
