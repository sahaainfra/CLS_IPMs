// The first posting rules of every event, as version 1, and the accounts that
// the first chart does not have. They are a proposal: nothing here posts. They
// become rules by a finance change request (POST /fin/postings/defaults), which
// the Accounts Manager checks and the CFO approves, line by line if they want.
export const defaultAccounts = [
  ["140004", "Security deposits held by clients", "1400"],
  ["140005", "Money withheld by clients", "1400"],
  ["160010", "Input GST under reverse charge", "1600"],
  ["160011", "Clearing between projects", "1600"],
  ["230006", "Goods received, invoice not come", "2300"],
  ["230007", "Security deposits of subcontractors", "2300"],
  ["230008", "Subcontract work not billed yet", "2300"],
  ["240014", "Secured advances from clients", "2400"],
  ["240015", "Labour cost not in a wage run yet", "2400"],
  ["240016", "Deductions from salaries and wages", "2400"],
  ["240017", "GST payable under reverse charge", "2400"],
  ["240018", "GST on certified bills, tax invoice not made", "2400"],
  ["410004", "Material recovered above cost", "4100"],
  ["560007", "Stock losses and slow-moving stock", "5600"],
  ["560008", "Cost of poor quality", "5600"],
  ["560009", "Cost recovered from subcontractors", "5600"],
  ["560010", "Cost of the concrete plant", "5600"],
  ["560011", "Loss of shuttering and scaffolding", "5600"],
  ["560012", "Own machines charged to the works", "5600"],
  ["560013", "Recovery of own machines", "5600"],
  ["560014", "Testing charges", "5600"],
  ["560015", "Penalties and liquidated damages", "5600"],
  ["560016", "Labour cess on contracts", "5600"],
  ["560017", "Safety expenses", "5600"],
  ["560018", "Cost of incidents", "5600"],
  ["560021", "Share of the head office cost", "5600"],
  ["560022", "Head office cost shared with projects", "5600"],
  ["560023", "Cost moved between projects", "5600"],
  ["560019", "Recovery of the concrete plant", "5600"],
  ["160012", "Differences to recover from suppliers", "1600"],
  ["560020", "Price differences and GST without credit", "5600"],
  ["530005", "Gratuity, leave and bonus set aside", "5300"],
  ["240019", "Provision for gratuity", "2400"],
  ["240020", "Provision for leave", "2400"],
  ["240021", "Provision for bonus", "2400"],
  ["160013", "Money to come for assets sold or lost", "1600"],
  ["410005", "Profit on the sale of fixed assets", "4100"],
  ["560024", "Loss on the sale of fixed assets", "5600"],
].map(([code, name, group]) => ({ code, name, group }));
// A line is written "DR 130001 value". "party" after it: the party must be in
// the partner master. "COST_CODE", "STOCK" and "PROVISION" say where the account
// comes from; the account written is for a part that has none of its own.
const words = { party: ["party", true] };
const line = (text) => {
  const [side, account, figure, ...rest] = text.split(" ");
  return Object.assign(
    { side, account, figure },
    ...rest.map((w) => Object.fromEntries([words[w] ?? ["by", w]])),
  );
};
const rule = (event, name, ...lines) => ({
  event,
  name,
  lines: lines.map(line),
});
const sub = "230003",
  bank = "150002",
  client = "140001";
// The TDS of an advance and the money that leaves the account of the run.
const moneyOut = ["CR 240010 tds party", `CR ${bank} bank BANK`];
// The taxes of a supply between two registrations of the company.
const supply = [
  "DR 160007 igst_in",
  "CR 240009 igst_out",
  "DR 160005 cgst_in",
  "CR 240007 cgst_out",
  "DR 160006 sgst_in",
  "CR 240008 sgst_out",
];
// The tax of a bill of a supplier, and who is owed.
const billTax = [
  "DR 160005 cgst",
  "DR 160006 sgst",
  "DR 160007 igst",
  "DR 160010 reverse",
  "CR 240017 reverse",
  "CR 240017 reverse_cost",
  "CR 230001 payable party PARTY",
  "CR 240010 tds party",
];
const subWork = [
  "DR 560001 works COST_CODE",
  `CR ${sub} value party`,
  "DR 160005 cgst",
  "DR 160006 sgst",
  "DR 160007 igst",
  `CR ${sub} gst party`,
  "DR 160010 reverse",
  "CR 240017 reverse",
];
const cutFromSub = (event, name, account) =>
  rule(event, name, `DR ${sub} value party`, `CR ${account} value party`);
const certified = (revenue) => [
  `DR ${client} receivable party`,
  "DR 140002 retention party",
  "DR 140004 security party",
  "DR 240001 advance party",
  "DR 240014 secured_recovered party",
  "DR 160008 tds party",
  "DR 160009 gst_tds party",
  "DR 560016 cess",
  "DR 140005 withheld party",
  "DR 540001 advance_interest",
  `CR ${revenue} value party`,
  "CR 240018 gst party",
  "CR 240014 secured_paid party",
];
export const defaultRules = [
  // Stores
  rule(
    "inv.grn.posted",
    "Goods received into stock",
    "DR 130001 value STOCK",
    "CR 230006 value party",
  ),
  rule(
    "inv.grn.order_linked",
    "Order linked to an earlier receipt",
    "DR 130001 stock",
    "DR 510001 used COST_CODE",
    "CR 230006 value party",
  ),
  rule(
    "inv.grn.value_replaced",
    "Value of a receipt put right",
    "DR 130001 stock",
    "DR 510001 used COST_CODE",
    "CR 230006 value party",
  ),
  rule(
    "inv.issue.posted",
    "Stock issued",
    "DR 510001 works COST_CODE",
    "DR 560010 plant",
    "DR 560003 fuel COST_CODE",
    "CR 130001 value STOCK",
  ),
  rule(
    "inv.return.posted",
    "Stock returned to the store",
    "DR 130001 value STOCK",
    "CR 510001 works COST_CODE",
    "CR 560010 plant",
    "CR 560003 fuel COST_CODE",
  ),
  rule(
    "inv.adjust.posted",
    "Stock adjustment and loss",
    "DR 560007 value",
    "CR 130001 value STOCK",
  ),
  rule(
    "inv.value_reduction.posted",
    "Value reduction of slow-moving stock",
    "DR 560007 value",
    "CR 130005 value PROVISION",
  ),
  rule(
    "inv.value_reduction.released",
    "Value reduction taken back",
    "DR 560007 value",
    "CR 130005 value PROVISION",
  ),
  rule(
    "inv.transfer.dispatched",
    "Stock sent to another project",
    "DR 160011 sent",
    "CR 130001 sent STOCK",
    "DR 130001 received STOCK",
    "CR 160011 received",
    ...supply,
  ),
  // Procurement and supplier bills
  rule(
    "proc.advance.paid",
    "Advance paid to a supplier",
    "DR 160001 settled party PARTY",
    ...moneyOut,
  ),
  // Payments of Accounts
  rule(
    "fin.payment.released",
    "Payment released",
    "DR 230001 settled party PARTY",
    "CR 160001 recovered party",
    ...moneyOut,
  ),
  rule(
    "fin.payment.returned",
    "Payment returned by the bank",
    `DR ${bank} bank BANK`,
    "DR 240010 tds party",
    "DR 160001 recovered party",
    "CR 230001 settled party PARTY",
  ),
  rule(
    "ap.invoice.matched",
    "Supplier bill matched and approved",
    "DR 230006 invoiced party",
    "DR 560002 works COST_CODE",
    "DR 560020 price",
    "DR 160012 claim party",
    ...billTax,
  ),
  rule(
    "ap.expense.approved",
    "Bill without an order approved",
    "DR 560004 works COST_CODE",
    ...billTax,
  ),
  rule(
    "ap.debit_note.approved",
    "Debit note to a supplier approved",
    "DR 230001 payable party PARTY",
    "CR 160012 claim party",
    "CR 160005 cgst",
    "CR 160006 sgst",
    "CR 160007 igst",
    "CR 560020 price",
  ),
  // Machinery
  rule(
    "plant.hire.approved",
    "Plant hire bill approved",
    "DR 560002 value",
    "CR 230004 value party",
    "DR 230004 diesel party",
    "CR 560003 diesel COST_CODE",
  ),
  rule(
    "plant.service_bill.approved",
    "Service bill of a machine approved",
    "DR 560006 works",
    "DR 160005 cgst",
    "DR 160006 sgst",
    "DR 160007 igst",
    "CR 230001 credit party",
    "CR 150004 cash",
  ),
  rule(
    "plant.internal_hire.month",
    "Own machines charged to the works",
    "DR 560012 works",
    "CR 560013 amount",
  ),
  // Head office cost and cost that moves between projects (ERP-163)
  rule(
    "bud.overhead.allocated",
    "Head office cost shared with the projects",
    "DR 560021 share",
    "CR 560022 shared",
  ),
  rule(
    "fin.centre.transferred",
    "Cost moved from one project to another",
    "DR 160011 sent",
    "CR 560023 given",
    "DR 560023 taken",
    "CR 160011 received",
  ),
  // Concrete plant
  rule(
    "rmc.delivery.accepted",
    "Concrete delivered to the works",
    "DR 510001 works COST_CODE",
    "CR 560019 amount",
  ),
  // Payroll
  rule(
    "pay.run.approved",
    "Salary run approved",
    "DR 530001 gross",
    "CR 240002 net",
    "CR 240016 deductions",
    // The days on another project: that project owes them to this one.
    "DR 160011 sent",
    "CR 160011 received",
  ),
  rule(
    "pay.post.employer_share",
    "Employer share of PF and ESI, and what is set aside",
    "DR 530003 share",
    "DR 530005 provision",
    "CR 240004 pf",
    "CR 240005 esi",
    "CR 240013 other",
    "CR 240019 gratuity",
    "CR 240020 leave",
    "CR 240021 bonus",
    "DR 160011 sent",
    "CR 160011 received",
  ),
  rule(
    "pay.wages.approved",
    "Wage run approved",
    "DR 240015 gross",
    "CR 240003 net",
    "CR 240016 deductions",
  ),
  rule(
    "pay.settlement.approved",
    "Final settlement approved",
    "DR 530001 gross",
    "CR 240002 net",
    "CR 160003 recoveries",
  ),
  rule(
    "pay.payment.approved",
    "Salary or wages paid",
    "DR 240002 salary",
    "DR 240003 wages",
    `CR ${bank} value`,
  ),
  // Subcontracts: the events of one bill make one journal
  rule("ctr.post.bill_approved", "Subcontractor bill approved", ...subWork),
  rule(
    "ctr.post.final_bill",
    "Final bill of a subcontractor approved",
    ...subWork,
  ),
  rule(
    "ctr.post.price_variation",
    "Price variation of a subcontractor",
    "DR 560001 works COST_CODE",
    `CR ${sub} value party`,
  ),
  cutFromSub(
    "ctr.post.retention_held",
    "Retention held from a subcontractor",
    "230005",
  ),
  cutFromSub(
    "ctr.post.security_deposit_held",
    "Security deposit held from a subcontractor",
    "230007",
  ),
  cutFromSub(
    "ctr.post.advance_recovered",
    "Advance recovered from a subcontractor",
    "160002",
  ),
  cutFromSub(
    "ctr.post.tds_deducted",
    "TDS deducted from a subcontractor",
    "240010",
  ),
  cutFromSub(
    "ctr.post.labour_cess",
    "Labour cess deducted from a subcontractor",
    "240012",
  ),
  cutFromSub(
    "ctr.post.wages_on_behalf",
    "Wages paid for a subcontractor",
    "240003",
  ),
  cutFromSub(
    "ctr.post.other_recovery",
    "Other recovery from a subcontractor",
    "560009",
  ),
  rule(
    "ctr.post.material_recovered",
    "Free-issue excess recovered",
    `DR ${sub} value party`,
    "CR 510001 cost COST_CODE",
    "CR 410004 above",
  ),
  rule(
    "ctr.post.material_on_charge",
    "Material on charge recovered",
    `DR ${sub} value party`,
    "CR 510001 cost COST_CODE",
    "CR 410004 above",
  ),
  rule(
    "ctr.post.debit_note",
    "Debit note recovered",
    `DR ${sub} value party`,
    "CR 560009 cost",
    "CR 560009 above",
  ),
  rule(
    "ctr.post.retention_released",
    "Retention of a subcontractor released",
    "DR 230005 value party",
    `CR ${sub} value party`,
  ),
  rule(
    "ctr.post.security_deposit_released",
    "Security deposit of a subcontractor released",
    "DR 230007 value party",
    `CR ${sub} value party`,
  ),
  rule(
    "ctr.post.advance_paid",
    "Advance paid to a subcontractor",
    "DR 160002 settled party PARTY",
    ...moneyOut,
  ),
  // Site work
  rule(
    "site.post.labour_cost",
    "Daily labour approved",
    "DR 530002 value COST_CODE",
    "CR 240015 value",
  ),
  rule(
    "site.post.work_done_accrual",
    "Work of a subcontractor measured and not billed",
    "DR 560001 value COST_CODE",
    "CR 230008 value party",
  ),
  // Quality
  rule(
    "qa.post.ncr_rework_cost",
    "Own cost of putting an NCR right",
    "DR 560008 value",
    "CR 530002 value COST_CODE",
  ),
  rule(
    "qa.post.plant_concrete_rejection",
    "Load of concrete refused at the pour",
    "DR 560008 amount",
    "CR 560019 amount",
  ),
  // Safety. Its recoveries post with the bill of the subcontractor.
  rule(
    "hse.post.client_penalty",
    "Safety penalty of the client",
    "DR 560015 amount",
    `CR ${client} amount party`,
  ),
  rule(
    "hse.post.safety_bonus",
    "Safety bonus of a subcontractor",
    "DR 560017 amount",
    `CR ${sub} amount party`,
  ),
  rule(
    "hse.post.incident_cost",
    "Cost of an incident",
    "DR 560018 amount",
    "CR 240013 amount",
  ),
  // Client billing
  rule(
    "bill.post.client_bill_certified",
    "Client bill certified",
    ...certified("400001"),
  ),
  rule(
    "bill.post.escalation_certified",
    "Escalation bill certified",
    ...certified("400003"),
  ),
  rule(
    "bill.post.client_deduction",
    "Deduction of the client",
    "DR 560015 penalty",
    "DR 560008 quality",
    "DR 560014 testing",
    "DR 560004 services",
    `CR ${client} value party`,
  ),
  // ERP-139: the GST of a certified bill is owed to the tax office with its invoice
  rule(
    "bill.invoice.issued",
    "Tax invoice issued",
    "DR 240018 gst party",
    "CR 240007 cgst",
    "CR 240008 sgst",
    "CR 240009 igst",
  ),
  rule(
    "bill.post.credit_note",
    "Credit note to the client",
    "DR 400001 value party",
    "DR 240007 cgst",
    "DR 240008 sgst",
    "DR 240009 igst",
    "CR 240018 gst party",
    `CR ${client} receivable party`,
  ),
  rule(
    "bill.post.debit_note",
    "Debit note to the client",
    "DR 240018 gst party",
    `DR ${client} receivable party`,
    "CR 400001 value party",
    "CR 240007 cgst",
    "CR 240008 sgst",
    "CR 240009 igst",
  ),
  rule(
    "bill.post.advance_received",
    "Advance received from the client",
    `DR ${bank} amount`,
    "CR 240001 amount party",
  ),
  // ERP-168: the money of the client, and what its advice took off besides
  rule(
    "bill.post.receipt_memo",
    "Receipt from the client",
    `DR ${bank} banked BANK`,
    "DR 160008 tds party",
    "DR 160009 gst_tds party",
    "DR 560016 cess",
    "DR 140005 kept_back party",
    `CR ${client} client party`,
  ),
  rule(
    "bill.post.retention_release",
    "Retention released by the client",
    `DR ${client} amount party`,
    "CR 140002 amount party",
  ),
  rule(
    "bill.post.sd_release",
    "Security deposit released by the client",
    `DR ${client} amount party`,
    "CR 140004 amount party",
  ),
  rule(
    "bill.post.withheld_refund",
    "Withheld money refunded by the client",
    `DR ${client} amount party`,
    "CR 140005 amount party",
  ),
  // Projects
  rule(
    "bill.client.certified",
    "Client bill certified",
    `DR ${client} value party`,
    "CR 400001 value party",
  ),
  rule(
    "proj.advance.received",
    "Mobilisation advance received",
    `DR ${bank} value`,
    "CR 240001 value party",
  ),
  rule(
    "proj.advance.recovered",
    "Mobilisation advance recovered",
    "DR 240001 value party",
    `CR ${client} value party`,
  ),
  rule(
    "proj.milestone.withheld",
    "Milestone money withheld by the client",
    "DR 140005 value party",
    `CR ${client} value party`,
  ),
  rule(
    "proj.milestone.released",
    "Milestone money released by the client",
    `DR ${client} value party`,
    "CR 140005 value party",
  ),
  // Tenders
  rule(
    "bd.post.tender_fee_paid",
    "Tender fee paid",
    "DR 560005 value COST_CODE",
    `CR ${bank} value`,
  ),
  rule(
    "bd.post.emd_paid",
    "Earnest money paid",
    "DR 120002 value",
    `CR ${bank} value`,
  ),
  rule(
    "bd.post.emd_refunded",
    "Earnest money refunded",
    `DR ${bank} amount BANK`,
    "CR 120002 amount",
  ),
  rule(
    "bd.post.emd_forfeited",
    "Earnest money forfeited",
    "DR 560015 amount",
    "CR 120002 amount",
  ),
  rule(
    "bd.post.emd_to_security",
    "Earnest money kept as security deposit",
    "DR 140004 amount party",
    "CR 120002 amount",
  ),
  // The cost of a bid comes with ERP-370; its rule waits for it.
  rule(
    "bd.post.bid_cost",
    "Cost of a bid",
    "DR 560005 value COST_CODE",
    `CR ${bank} value`,
  ),
  // Guarantees, margin money and the earnest money outside Tenders (ERP-171). The
  // commission is paid in advance, and the run of each month takes its share.
  ...[
    ["margin_blocked", "Margin money blocked by the bank", "DR 150003 amount", `CR ${bank} amount BANK`],
    ["margin_released", "Margin money back from the bank", `DR ${bank} amount BANK`, "CR 150003 amount"],
    ["commission_paid", "Commission for a bank guarantee", "DR 160004 amount", `CR ${bank} amount BANK`],
    ["emd_paid", "Earnest money paid", "DR 120002 amount", `CR ${bank} amount BANK`],
    ["emd_refunded", "Earnest money refunded", `DR ${bank} amount BANK`, "CR 120002 amount"],
    ["emd_forfeited", "Earnest money forfeited", "DR 560015 amount", "CR 120002 amount"],
    ["emd_to_security", "Earnest money kept as security deposit", "DR 140004 amount party", "CR 120002 amount"],
  ].map(([event, name, ...lines]) => rule("fin.guarantee." + event, name, ...lines)),
  // Shuttering
  rule(
    "shut.pieces.taken",
    "Stock taken as shuttering",
    "DR 100008 value",
    "CR 130001 value",
  ),
  rule(
    "shut.transfer.dispatched",
    "Shuttering sent to another project",
    "DR 160011 sent",
    "CR 100008 sent",
    "DR 100008 received",
    "CR 160011 received",
  ),
  rule(
    "shut.loss.valued",
    "Loss of own shuttering",
    "DR 560011 value",
    "CR 100008 value",
  ),
  rule(
    "shut.hire_bill.passed",
    "Hire bill of shuttering approved",
    "DR 560002 rent",
    "DR 560011 damage",
    "DR 160005 cgst",
    "DR 160006 sgst",
    "DR 160007 igst",
    "CR 230004 credit party",
    "CR 240010 tds party",
  ),
];
