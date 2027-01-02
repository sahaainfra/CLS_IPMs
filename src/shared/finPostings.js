// The words and the lists of the posting engine, once for the server and the browser.
export const postingsPath = "/finance/postings";
export const postingsFlag = "ff.fin.p2318";
export const postingsView = "fin.posting.view";
export const postingsRun = "fin.posting.create";
export const replayKind = "POSTING_REPLAY";
export const postingTabs = [
  ["", "Module match"],
  ["failed", "Failed"],
  ["coverage", "Coverage"],
  ["rules", "Rules"],
  ["replay", "Replay"],
];
// The modules in the order of the coverage table.
export const postingModules = {
  inv: "Stores",
  proc: "Procurement",
  plant: "Machinery",
  rmc: "Concrete plant",
  pay: "Payroll",
  ctr: "Subcontracts",
  site: "Site work",
  qa: "Quality",
  hse: "Safety",
  bill: "Client billing",
  proj: "Projects",
  bd: "Tenders",
  shut: "Shuttering",
  bud: "Budget",
  fin: "Accounts",
};
// Why a paper did not enter the books, and who puts it right: Accounts for the
// rules and the masters, the module for its own paper.
export const failReasons = {
  NO_RULE: "No rule",
  FIGURE: "The rule leaves out a figure",
  ACCOUNT: "Account missing",
  DIMENSION: "Dimension missing",
  PERIOD: "Period closed",
  PARTNER: "Partner not mapped",
  BALANCE: "Debit and credit differ",
  POSTED: "In the books already",
  PAPER: "The paper cannot be read",
};
export const coverageStates = {
  COVERED: "Covered",
  NOT_COVERED: "Not covered",
  MEMO: "Memo",
  AWAITED: "Waiting for its module",
  UNKNOWN: "Not registered",
};
export const matchStates = {
  EQUAL: "Equal",
  DIFFERENT: "Different",
};
// Where a line of a rule takes its account from. The account of the line itself
// stands for a part without one.
export const accountSources = {
  COST_CODE: "Account of the cost code",
  STOCK: "Stock account of the item category",
  PROVISION: "Value reduction account of the item category",
  PARTY: "Account of the kind of supplier",
  BANK: "Account of our bank",
};
export const sides = { DR: "Dr", CR: "Cr" };
// The figures that an event gives to its rule.
export const figureLabels = {
  amount: "Amount",
  value: "Value",
  works: "Used in the works",
  rent: "Rent",
  damage: "Damage",
  plant: "Used by the concrete plant",
  fuel: "Used by machines",
  stock: "Part still in stock",
  used: "Part used already",
  share: "Share of the project",
  shared: "Taken from the head office",
  given: "Cost that leaves the project",
  taken: "Cost that comes to the project",
  sent: "Sent by the project",
  received: "Received by the project",
  igst_out: "IGST of the sender",
  igst_in: "IGST of the receiver",
  cgst_out: "CGST of the sender",
  cgst_in: "CGST of the receiver",
  sgst_out: "SGST of the sender",
  sgst_in: "SGST of the receiver",
  cgst: "CGST",
  sgst: "SGST",
  igst: "IGST",
  gst: "GST",
  reverse: "GST under reverse charge",
  cost: "At cost",
  above: "Above cost",
  gross: "Gross",
  deductions: "Deductions",
  net: "Net",
  recoveries: "Recoveries",
  salary: "Salary paid",
  wages: "Wages paid",
  credit: "Bill of a firm",
  cash: "Paid in cash",
  receivable: "To receive",
  retention: "Retention",
  security: "Security deposit",
  advance: "Advance recovered",
  secured_paid: "Secured advance paid",
  secured_recovered: "Secured advance recovered",
  tds: "Income tax TDS",
  gst_tds: "GST TDS",
  cess: "Labour cess",
  withheld: "Milestone money withheld",
  advance_interest: "Interest on the advance",
  penalty: "Penalties and recoveries",
  quality: "Cost of poor quality",
  testing: "Testing charges",
  services: "Water and electricity",
  difference: "Difference to the client's own net",
  invoiced: "Value of the receipt that was billed",
  price: "Price difference and GST that is no credit",
  claim: "To recover from the supplier",
  payable: "To pay to the supplier",
  reverse_cost: "Reverse charge that is no credit",
  settled: "Settled by the payment",
  recovered: "Taken back from an advance",
  bank: "Out of our bank",
  diesel: "Diesel of our store that the owner bears",
  provision: "Set aside for gratuity, leave and bonus",
  pf: "Employer PF",
  esi: "Employer ESI",
  other: "Other employer cost",
  gratuity: "Gratuity",
  leave: "Leave",
  bonus: "Bonus",
  banked: "Into our bank",
  kept_back: "Kept by the client",
  client: "Settled by the client",
  // The month of GST (ERP-173)
  moved: "Input tax of reverse charge",
  moved_cgst: "CGST of reverse charge",
  short_cgst: "CGST to give back above the credit",
  out_cgst: "CGST of the output that is settled",
  used_cgst: "CGST credit used",
  moved_sgst: "SGST of reverse charge",
  short_sgst: "SGST to give back above the credit",
  out_sgst: "SGST of the output that is settled",
  used_sgst: "SGST credit used",
  moved_igst: "IGST of reverse charge",
  short_igst: "IGST to give back above the credit",
  out_igst: "IGST of the output that is settled",
  used_igst: "IGST credit used",
  ledger: "Paid from the cash ledger of the portal",
  interest: "Interest on late payment",
};
/** The lines of a rule. A rule without lines is a debit and a credit of the
 * whole amount.
 * @param {{debit:string,credit:string,lines?:any[]|null}} r */
export const linesOfRule = (r) =>
  r.lines?.length
    ? r.lines
    : [
        { side: "DR", account: r.debit, figure: "amount" },
        { side: "CR", account: r.credit, figure: "amount" },
      ];
