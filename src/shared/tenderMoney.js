// The pages of the credentials, the earnest money and fees, the bid, its opening and the
// award, as the server and the pages speak of them.
export const credentialsPath = "/bd/credentials",
  depositsPath = "/bd/emd",
  depositPath = "/bd/emd/record",
  submissionPath = "/bd/submission",
  resultsPath = "/bd/bid-results",
  competitorsPath = "/bd/competitors",
  awardPath = "/bd/award",
  awardsPath = "/bd/awards",
  credentialView = "bd.credential.view",
  credentialCreate = "bd.credential.create",
  depositView = "bd.emd.view",
  depositEnter = "bd.emd.instrument",
  submissionView = "bd.submission.view",
  awardView = "bd.award.view",
  competitorView = "bd.competitor.view";
// A credential and a guarantee say so this many days before they end.
export const warnDays = 30;
export const credentialKinds = {
  WORK_ORDER: "Work order",
  COMPLETED_WORK: "Completion certificate",
  TURNOVER: "Audited financials",
  MACHINERY: "Machinery",
  KEY_PERSON: "Key person",
  REGISTRATION: "Registration",
  CERTIFICATE: "Certificate",
  SOLVENCY: "Solvency",
  OTHER: "Other",
};
// The chips of the library. Certificates and solvency stand under Other.
export const credentialChips = {
  all: "All",
  WORK_ORDER: "Work order",
  COMPLETED_WORK: "Completion certificate",
  TURNOVER: "Audited financials",
  MACHINERY: "Machinery",
  KEY_PERSON: "Key person",
  REGISTRATION: "Registration",
  OTHER: "Other",
};
export const depositChips = {
  all: "All",
  emd: "EMD",
  fee: "Tender fee",
  waiting: "Waiting",
  issued: "Issued|payment",
  refund: "Refund due",
  expiring: "Ends soon",
};
export const depositKinds = { EMD: "EMD", FEE: "Tender fee" };
// What became of earnest money. The first is a day to wait for, the others close it.
export const settlements = {
  REFUND_DUE: "Refund due",
  REFUNDED: "Refunded",
  FORFEITED: "Forfeited",
  TO_SECURITY: "Kept as security deposit",
};
export const ageBuckets = [
  ["0-30", 0, 30],
  ["31-60", 31, 60],
  ["61-90", 61, 90],
  ["90+", 91, null],
];
// Where the entry of a deposit stands in the books.
export const bookWords = {
  WAITING: "Waits for the books",
  POSTED: "In the books",
  MEMO: "No entry in the books",
  FAILED: "Not in the books",
};
export const awardChips = { all: "All", won: "Won", lost: "Lost", waiting: "Waiting" };
export const outcomeWords = { WON: "Won", LOST: "Lost", WAITING: "Waiting" };
export const technicalWords = { PASSED: "Qualified", FAILED: "Did not qualify", WAITING: "Waiting" };
