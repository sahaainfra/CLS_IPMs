// The approval protocol of Accounts: the page, the rights and the words, once
// for the server and the browser. No limit stands here: the dated limits are
// master data, and the steps of a chain are those of the approval engine.
export const protocolPath = "/finance/settings/protocol",
  protocolFlag = "ff.fin.p2348",
  protocolView = "fin.protocol.view",
  // The written acceptance of a conflict of duties, by a Director.
  sodAccept = "fin.sod.accept";
export const protocolLimitKind = "PROTOCOL_LIMIT";
export const protocolTabs = [
  ["", "Approval steps and limits"],
  ["duties", "Separate duties"],
];
export const dutyWords = {
  FIRST: "First duty",
  SECOND: "Second duty",
  CONFLICT: "Conflict",
};
export const conflictStates = {
  OPEN: "Conflict",
  ACCEPTED: "Conflict, accepted by the Director",
};
