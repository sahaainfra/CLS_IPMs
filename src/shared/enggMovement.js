// Transmittals, controlled copies and technical queries: the addresses, the
// filters and the words that the server and the pages share.
export const transmittalsPath = "/engg/transmittals",
  transmittalPath = "/engg/transmittal",
  copyPath = "/engg/copy",
  queriesPath = "/engg/rfis",
  queryPath = "/engg/rfi",
  raisePath = "/engg/rfi-raise";
export const recordLink = (path, id, projectId) =>
  path + "?id=" + id + "&project=" + projectId;
export const purposes = {
  APPROVAL: "For approval",
  CONSTRUCTION: "For construction",
  INFORMATION: "For information",
};
export const directions = { OUT: "Outgoing", IN: "Incoming" };
export const parties = {
  CLIENT: "Client",
  CONSULTANT: "Consultant",
  SITE: "Site",
  SUBCONTRACTOR: "Subcontractor",
};
// Where a transmittal stands. An answer stands with its letter: A, B, C or D.
export const letterWords = {
  DRAFT: "Draft",
  SUBMITTED: "With Design Coordinator",
  WAITING: "Waiting",
  SENT: "Sent",
  RECEIVED: "Received",
  WITHDRAWN: "Withdrawn",
};
export const letterViews = ["WAITING", "OVERDUE", "OUT", "IN", "DRAFT"];
export const copyViews = ["OPEN", "LATE", "MINE", "DONE"];
// Where a query stands. One that is past its day says so first.
export const queryWords = {
  DRAFT: "Sent back",
  SUBMITTED: "With Design Coordinator",
  WITH_DESIGNER: "With designer",
  ANSWERED: "Answered, to verify",
  CLOSING: "Answered, to verify",
  CLOSED: "Closed",
  WITHDRAWN: "Withdrawn",
};
export const queryViews = {
  TO_SEND: ["DRAFT", "SUBMITTED"],
  WITH_DESIGNER: ["WITH_DESIGNER"],
  ANSWERED: ["ANSWERED", "CLOSING"],
  CLOSED: ["CLOSED"],
};
// Its day of answer still counts.
export const waitsForAnswer = ["SUBMITTED", "WITH_DESIGNER"];
