// Tenders, as the server and the pages speak of them.
export const tenderDataPath = "/bd/tender-data";
export const tenderDashPath = "/bd/tender-dashboard",
  tendersPath = "/bd/tenders",
  tenderPath = "/bd/tender",
  newTenderPath = "/bd/tender/new",
  decisionsPath = "/bd/bid-decisions",
  decisionPath = "/bd/bid-decision",
  tenderCalendarPath = "/bd/tender-calendar",
  decisionView = "bd.bid_decision.view",
  tenderCreate = "bd.tender.create";
// Where a tender can go from each stage. Only the services move it.
export const stageMoves = {
  OPEN: ["GO_NO_GO", "CANCELLED"],
  GO_NO_GO: ["COSTING", "CANCELLED"],
  COSTING: ["IN_APPROVAL", "CANCELLED"],
  IN_APPROVAL: ["READY", "CANCELLED"],
  READY: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["OPENED", "CANCELLED"],
  OPENED: ["WON", "LOST", "CANCELLED"],
  WON: [],
  LOST: [],
  CANCELLED: [],
};
export const stageWords = {
  OPEN: "Open|state",
  GO_NO_GO: "Go or no-go",
  COSTING: "Costing",
  IN_APPROVAL: "Preparing the bid",
  READY: "Ready to submit",
  SUBMITTED: "Bid submitted",
  OPENED: "Bids opened",
  WON: "Awarded",
  LOST: "Lost",
  CANCELLED: "Cancelled",
  NO_BID: "No bid",
};
export const liveStages = Object.keys(stageMoves).filter(
  (k) => stageMoves[k].length,
);
export const portals = {
  CPPP: "CPPP",
  GEM: "GeM",
  STATE_PORTAL: "State portal",
  CLIENT_SITE: "Client website",
  OTHER: "Other",
};
export const bidTypes = {
  ITEM_RATE: "Item rate",
  PERCENTAGE: "Percentage rate",
  LUMP_SUM: "Lump sum",
  EPC: "EPC",
  HAM: "HAM",
};
export const documentKinds = {
  NIT: "NIT",
  BOQ: "BOQ",
  CONDITIONS: "Conditions",
  DRAWINGS: "Drawings",
  ADDENDUM: "Corrigendum",
  OTHER: "Other",
};
export const taskAreas = {
  DECISION: "Go or no-go",
  ESTIMATION: "Estimation",
  TECHNICAL: "Technical documents",
  SITE_VISIT: "Site visit",
  OTHER: "Other",
};
// The rows every new tender starts with.
export const eligibilityRows = {
  TURNOVER: "Turnover",
  SIMILAR_WORK: "Similar work",
  NET_WORTH: "Net worth",
  REGISTRATION: "Registration class",
  JOINT_VENTURE: "Joint venture",
  BID_CAPACITY: "Bid capacity",
};
// The five questions before a go or no-go: 5 is good for us, 1 is bad. The
// weights and the line are provisional until the owner gives others.
export const scoreWeights = {
  fit: 25,
  margin: 20,
  risk: 20,
  capacity: 20,
  competition: 15,
};
export const scoreWords = {
  fit: "Fits our plans",
  margin: "Margin",
  risk: "Risk",
  capacity: "Free capacity",
  competition: "Competition",
};
export const goLine = 60;
export const scoreOf = (scores) =>
  Math.round(
    Object.entries(scoreWeights).reduce((n, [k, w]) => n + w * scores[k], 0) /
      5,
  );
// What is ticked before a bid goes for approval, and after it is uploaded.
export const bidChecks = {
  PREQUALIFICATION: "Eligibility documents attached",
  SIGNED: "Documents signed and stamped",
  TECHNICAL: "Technical envelope complete",
  FINANCIAL: "Financial envelope complete",
  DEPOSITS: "EMD and fee proof",
  UPLOADED: "Uploaded with the digital signature",
};
export const depositForms = {
  DEMAND_DRAFT: "Demand draft",
  BANK_GUARANTEE: "Bank guarantee",
  FIXED_DEPOSIT: "Fixed deposit",
  ONLINE: "Online",
  EXEMPT: "Exempt",
};
export const paperStates = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Approved",
};
export const opportunityStages = {
  IDENTIFIED: "Identified",
  QUALIFIED: "Tender expected",
  PROPOSAL: "Pre-bid",
  NEGOTIATION: "Negotiation",
  WON: "Won",
  LOST: "Lost",
};
export const leadSources = {
  NETWORK: "Network",
  PORTAL: "Tender portal",
  ADVERTISEMENT: "Advertisement",
  REFERRAL: "Referral",
  EXISTING_CLIENT: "Existing client",
  OTHER: "Other",
};
// The chips of the register. The server counts and filters by the same words.
export const tenderChips = {
  live: "Live|tender",
  due: "Due this week",
  submitted: "Bid submitted",
  won: "Awarded",
  lost: "Lost",
  nobid: "No bid",
  all: "All",
};
export const tenderSorts = { closes: "Bids close", cost: "Estimated cost", number: "Number" };
// Where the costing of a tender stands. ERP-368 enters the approved one.
export const costingWords = { NONE: "No costing yet", APPROVED: "Costing approved" };
// What is asked before a bid is ready, in the order of the work.
export const readyWords = {
  TENDER: "The tender is approved",
  GO: "The go is approved",
  ELIGIBILITY: "Every eligibility row is checked",
  SCHEDULES: "The schedules of rates are chosen",
  CORRIGENDA: "Every corrigendum is read",
  TASKS: "Every task is done",
  DEPOSITS: "EMD and tender fee are paid",
  CHECKS: "The documents of the bid are ready",
  BID: "The bid is approved",
};
export const eventWords = {
  PREBID: "Pre-bid meeting",
  SUBMISSION: "Bids close",
  OPENING: "Bids open",
  TASK: "Task due",
  GUARANTEE: "Guarantee ends",
};
