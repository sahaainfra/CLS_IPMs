// Material that a piece of work asks Stores for: the names and words that the server
// and the pages share. The requisition itself is a paper of Stores.
export const requestsPath = "/site/requisitions";
export const requestSteps = {
  RAISED: "Raised",
  APPROVED: "Approved",
  ALLOCATED: "Allocated",
  ISSUED: "Issued",
  RECEIVED: "Received",
};
// Where a requisition stands now. Each has one of these.
export const requestStands = {
  BLOCKED: "Blocked by budget",
  WAITING: "Waiting for approval",
  TO_ALLOCATE: "To allocate",
  TO_ISSUE: "Issue waits",
  TO_RECEIVE: "To receive",
  RECEIVED: "Received",
  STOPPED: "Not going on",
};
export const openStands = [
  "BLOCKED",
  "WAITING",
  "TO_ALLOCATE",
  "TO_ISSUE",
  "TO_RECEIVE",
];
export const useWords = { WITHIN: "Within", EXCESS: "Excess", SAVING: "Saving" };
// The steps of a requisition in the history of its work item.
export const requestActions = {
  material_raised: "Material asked for",
  material_approved: "Material approved",
  material_refused: "Material refused",
  material_returned: "Request sent back",
  material_cancelled: "Request cancelled",
  material_allocated: "Material allocated",
  material_issued: "Material issued",
  material_received: "Received at the work front",
};
