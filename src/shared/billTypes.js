// The billing type of each part of a client contract (ERP-146): what the server and the
// page share. The types themselves are registered in src/server/modules/bill/types/.
export const typesFlag = "ff.bill.p2226",
  typesPath = "/bill/types",
  typeChangeType = "BILL_TYPE_CHANGE";
export const changeStates = {
  SUBMITTED: "In approval",
  RETURNED: "Returned",
  WITHDRAWN: "Withdrawn",
  APPROVED: "In force",
};
export const changeTones = { APPROVED: "good", SUBMITTED: "wait", RETURNED: "bad" };
// What a part is paid from.
export const masterKinds = { BOQ: "BOQ", SCHEDULE: "Stage schedule", MILESTONES: "Milestones" };
