// Words of the service bills of machines, shared by the server and the pages.
export const billPath = "/plant/service-bills";
export const billLink = (project, id) =>
  billPath + "?" + new URLSearchParams({ project, id });
export const billRight = "plant.service.bill",
  billFlag = "ff.plant.p1710",
  billEntity = "plant_service_bill",
  billType = "PLANT_SERVICE_BILL",
  billEvent = "plant.service_bill.approved";
export const billKinds = {
  VISIT: "Visit bill",
  AMC: "AMC period bill",
  CASH: "Cash expense",
};
export const msme = { YES: "Yes", NO: "No", UNKNOWN: "Not known" };
export const paidModes = {
  BANK: "Bank transfer",
  CHEQUE: "Cheque",
  UPI: "UPI",
  CASH: "Cash",
};
export const billTabs = {
  waiting: "Waiting",
  unbilled: "Work done with no invoice",
  approved: "Approved",
  paid: "Paid",
};
export const billStates = {
  HELD: "Held",
  DRAFT: "Ready to send",
  SUBMITTED: "With the approvers",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Approved",
  PAID: "Paid",
};
export const holdWords = {
  NO_VISIT: "Visit not recorded",
  CALL: "Call not authorised",
  CERTIFICATE: "Work not certified",
  TWICE: "Visit is on another bill",
  CHARGE: "Not completed: only a visit or travel charge",
  PM_REASON: "Project Manager's reason needed",
  COVER: "Under warranty or AMC: reason needed",
  OWNER: "Hire owner pays",
};
export const readinessRows = {
  FILE: "Invoice file",
  VISIT: "Visit recorded",
  CALL: "Call authorised",
  PROOF: "Photos and engineer's report",
  CERTIFIED: "Work certified",
  AMOUNTS: "Amounts add up",
  QUESTIONS: "Questions answered",
  APPROVED: "Bill approved",
  ACCOUNTS: "In Accounts",
  PAID: "Paid",
};
// Firms print the same number in many ways: DPS/2241, dps-02241, DPS 2241.
export const invoiceKey = (text) =>
  (
    String(text)
      .toUpperCase()
      .match(/\d+|\p{L}+/gu) ?? []
  )
    .map((part) => (/^\d/.test(part) ? part.replace(/^0+(?=\d)/, "") : part))
    .join("");
export const firmKey = (text) =>
  String(text)
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
