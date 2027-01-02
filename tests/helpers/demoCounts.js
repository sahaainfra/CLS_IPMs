// What the demo holds, one line for each prompt that added something to it.
//
// A prompt that adds people, roles, partners, numbered papers or papers that wait
// adds ONE line here, with its number and its reason, at the end of the list. The
// tests compare the sum with the database, so an unexplained row still fails them.
const sum = (rows) => rows.reduce((n, [count]) => n + count, 0);

// tests/foundation-auth.test.js: the rows of iam_users.
export const demoUsers = sum([
  [58, "ERP-001 to 114"],
  [5, "ERP-115: the people of Safety"],
]);
// tests/foundation-auth.test.js: the rows of iam_roles.
export const demoRoles = sum([
  [45, "ERP-001 to 114"],
  [2, "ERP-115: the roles of Safety"],
]);
// tests/mdm-reports.test.js: every partner of the demo.
export const demoPartners = sum([
  [
    22,
    "the partners of the two projects with the three drawing consultants and the client at Bhopal",
  ],
  [1, "ERP-101: the test laboratory of Quality"],
]);
// tests/foundation-home.test.js: what waits for the Project Manager on the home page.
export const waitsForManager = sum([
  [
    22,
    "with the stock adjustment ADJ-0001, the pump that is not back from its repair, the pending Lakeview extension and PO-0398 Rev 1",
  ],
  [1, "ERP-115: the penalty of the client CSP-0001"],
  [1, "ERP-182: the steel line LVR-A.04.002 is at its full budget"],
  [1, "ERP-111: the weather warning of the pour PC-0052"],
  [2, "ERP-138: the certification of RA-18 and the payment of RA-17 are overdue"],
]);
// tests/demo-two-projects.test.js: the numbers given to papers, table core_number_issues.
export const issuedNumbers = sum([
  [
    473,
    "fifteen numbers of client billing, twelve site work items and three hindrances, seventeen transmittal, two technical query and eight design submittal numbers, two work packages, three subcontractors and their work orders placed before the ERP, a material reconciliation, a stock count and its adjustment, a site transfer, a gate pass, sixty-six issue slips, five site requisitions, three goods receipts, three purchase orders, a hire and a service order, two orders and two stocks from before the ERP, both project delays, budgets and changes, five service visits, three service bills and six finance changes",
  ],
  [152, "ERP-356: the papers of tenders and the numbers between them"],
  [11, "ERP-389: eleven shuttering papers"],
  [21, "the sample BOQ part of the BIM model"],
  [
    36,
    "ERP-101: seventeen inspection requests, four pour cards, three NCRs, eleven cube sets and a test order",
  ],
  [3, "the three older numbers of the work desk (ERP-092)"],
  [4, "ERP-095: four daily measurement sheets"],
  [6, "ERP-108: the cube sets"],
  [
    35,
    "ERP-115: the welding item, permits, observations, incidents, plans, HIRA, JSA, talks, inspections and the client's penalty",
  ],
  [6, "ERP-110: 6 for the changes of check lines (ERP-110)"],
  [
    7,
    "ERP-133: the entries of the client's measurement book: two conduits and wires of RA-18, three stages of SPS-15 and two of December",
  ],
  [4, "ERP-390: a return and a repair of shuttering and the hire bill of November"],
  [1, "ERP-107: the debit note SDN-0003 of NCR-0019"],
  [2, "ERP-111: the quality audits of November"],
  [10, "ERP-109: two contract rules, two method statements, two cube sets and four samples for the laboratory"],
  [1, "ERP-146: the change of the billing type BTC-0001"],
  [1, "ERP-137: the rate analysis of the extra item EI-04"],
  [1, "ERP-138: the reminder RMD-0001 about SPS-13"],
  [5, "ERP-117: two JSAs with their work items, and three work items of the next days"],
  [5, "ERP-171: the numbers of the five guarantees of the client contracts"],
]);
