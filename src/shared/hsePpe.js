// Personal protective equipment (ERP-120): the paths, the right, the names and the
// words that the server and the pages share.
export const ppeIssuePath = "/hse/ppe-issue",
  ppeRegisterPath = "/hse/ppe-register";
export const ppeIssueRight = "hse.ppe.issue";
// The names that kits and permit types use. A permit type may name others.
export const ppeNames = [
  "Helmet",
  "Safety shoes",
  "Vest",
  "Cut-resistant gloves",
  "Full-body harness",
  "Face shield",
  "Apron",
  "Welding gloves",
  "Insulated gloves",
  "Dust mask",
];
// What the work order says about the PPE that we give to its workers.
export const ppeTerms = {
  FREE: "Free of cost",
  RECOVER: "Recovered at the issue rate",
  LOST: "Recovered only when lost or damaged",
};
export const ppeStates = {
  GIVEN: "With the worker",
  RETURNED: "Returned",
  DAMAGED: "Returned damaged",
  LOST: "Lost",
};
export const recoveryStates = { OPEN: "Recoverable", BILL: "On bill", BILLED: "Recovered" };
export const ppeLists = {
  all: "All",
  due: "Due this week",
  overdue: "Overdue",
  closed: "Lost or damaged",
  recovery: "Recovery",
};
export const ackWays = { CARD: "By card", SIGN: "By signature" };
// The days ahead that count as this week.
export const dueDays = 7;
/** Where a piece stands: its state, or how its replacement stands.
 * @param {{state:string,dueOn:string|null}} x @param {string} day @param {string} soon */
export const ppeWord = (x, day, soon) =>
  x.state !== "GIVEN"
    ? ppeStates[x.state]
    : x.dueOn && x.dueOn < day
      ? "Overdue"
      : x.dueOn && x.dueOn <= soon
        ? "Due this week"
        : "In use";
