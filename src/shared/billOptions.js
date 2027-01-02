// The options of client billing. `standard` is the value before anyone changes
// it; null means that the client contract decides (the server reads its terms).
// The company, a project and a client contract keep their own in bill_options.
// SWITCH: on or off. HOLD: a gate that holds the line, or only shows it.
export const invoiceMoments = {
  CERTIFICATION: "On certification",
  SUBMISSION: "On submission",
  PAYMENT: "On payment",
};
export const checkLevels = { JE: "Junior Engineer", AE: "Assistant Engineer", EE: "Executive Engineer" };
const adviser = "Confirm with the tax adviser.",
  legal = "Confirm with the legal adviser.";
/** @type {(key: string, group: string, label: string, help: string, standard?: unknown, more?: object) => any} */
const option = (key, group, label, help, standard = true, more = {}) => ({
  key: "bill.opt." + key,
  group,
  label,
  help,
  unit: "SWITCH",
  standard,
  ...more,
});
export const optionGroups = {
  BILL: "What goes in a bill",
  GATE: "Gates before a bill",
  MONEY: "Deductions and taxes",
  CLIENT: "Certification and payment",
  WATCH: "Alerts, guarantees and forecast",
  LINKS: "Subcontractors, client portal and formats",
  QS: "QS dashboard",
};
export const billOptions = [
  option("basis_from_project", "BILL", "Bill lines from the project", "The lines of a bill come from the billing basis of each part of the contract: BOQ items, payment stages, milestones or area rate."),
  option("stage_part_claim", "BILL", "Claim a stage in part", "A stage can be claimed at the share that is done, where the contract allows it. The client's assessment is final.", null),
  option("ncr_gate", "GATE", "Hold work under an open NCR", "Work under an open NCR stays out of the bill and the NCR is named. Its release needs a reason and an approval.", true, { unit: "HOLD" }),
  option("rfi_gate", "GATE", "Hold work not inspected", "Work whose Request for Inspection is not approved stays out of the bill."),
  option("proof_gate", "GATE", "Proof of a stage first", "A stage or a milestone needs its proof before it goes in a bill: photos with time and place, a test report or the client's check."),
  option("labour_documents_gate", "GATE", "Labour documents first", "Where the contract asks for it, no RA bill goes out before the labour licence and the EPFO, ESIC and BOCW registrations are with the client."),
  option("min_interim_bill", "GATE", "Minimum interim bill", "A bill below the smallest amount of the contract cannot be sent. The final bill is free of this."),
  option("registers_with_bill", "GATE", "Registers with the bill", "The test, material and hindrance registers are a line of the checklist on the bills that the contract names."),
  option("checklist_custom", "GATE", "Own checklist lines", "Lines of the bill checklist can be switched off for a contract and own lines added, each with an approval. Locked lines stay."),
  option("client_check_pct", "GATE", "Share checked by the client", "The share of the measurements that the client's staff test-checks is followed for each level.", null, { unit: "CHECK_SHARE" }),
  option("secured_advance", "MONEY", "Secured advance", "Advance on materials that are at site and not built in yet, where the contract has it.", null),
  option("tds", "MONEY", "Income tax TDS", "The client's income tax TDS shows as an expected deduction, at the rate of the contract. " + adviser, null),
  option("gst_tds", "MONEY", "GST TDS", "The client's GST TDS shows as an expected deduction, at the rate of the contract. " + adviser, null),
  option("labour_cess", "MONEY", "Labour cess", "The labour cess shows as an expected deduction, at the rate of the contract. " + adviser, null),
  option("invoice_on", "MONEY", "When the tax invoice is made", "The GST tax invoice is made on the certification, on the submission or on the payment. " + adviser, "CERTIFICATION", { unit: "INVOICE" }),
  option("e_invoice", "MONEY", "E-invoice (IRN)", "The tax invoice gets an IRN when the company has to use e-invoices. " + adviser, false),
  option("secured_advance_taxable", "MONEY", "GST on the secured advance", "The secured advance counts in the taxable value of the bill and of its tax invoice. " + adviser, false, { key: "bill.tax.secured_advance_taxable" }),
  option("price_variation", "MONEY", "Price variation bills", "Escalation bills by the clause of the contract, with its parts, its indices and its base month.", null),
  option("consumption_check", "GATE", "Material consumption check", "The use of cement, steel and bitumen is compared with the theory before each bill, with the limits of the contract.", null),
  option("extra_on_account", "BILL", "Extra items on account", "An extra item is billed at a provisional rate before the client approves it, up to the share that the contract allows.", false),
  option("deviation_alert", "WATCH", "Deviation alert", "An alert at 80 % and at 100 % of the deviation limit of an item."),
  option("certification_days", "CLIENT", "Days to certify", "Days after the submission in which the certification is expected. After that the bill shows as overdue.", 15, { unit: "DAYS" }),
  option("followup_letters", "CLIENT", "Reminder letters", "A letter is drafted when a certification or a payment is 7, 15 and 30 days late. The Project Manager approves and sends it."),
  option("late_payment_interest", "CLIENT", "Interest on late payment", "Interest on a late payment is shown where the contract gives it, at the rate of the contract.", false),
  option("msme_interest", "CLIENT", "MSME interest statement", "A statement of the interest on a delayed payment under the MSMED Act, where our company is registered. It is only shown. " + legal, false),
  option("milestone_withheld", "MONEY", "Milestone money withheld", "Money that the client keeps back for a late milestone, and its refund, are followed."),
  option("compensation_for_delay", "MONEY", "Compensation for delay", "The client's compensation for delay is recorded with the extension of time and the hindrance register, so that it can be disputed."),
  option("guarantee_alerts", "WATCH", "Guarantee alerts", "An alert 60, 30 and 7 days before a guarantee ends. A guarantee that ends before the completion or the defect period shows Extension needed."),
  option("bg_reduction", "WATCH", "Reduce the advance guarantee", "After each recovery a request is drafted to reduce the guarantee of the mobilisation advance, where the contract allows it.", false),
  option("back_to_back", "LINKS", "Pass deductions on", "A deduction of the client for a subcontractor's work is offered to that subcontractor. The Project Manager decides."),
  option("pay_when_paid", "LINKS", "Pay when paid", "A subcontractor's bill line is paid only after the client has paid for the same work, where the work order says so.", false),
  option("client_portal", "LINKS", "Client portal", "The client's surveyor or engineer sees the bills sent to them, the measurement sheets and the photos. They can only read."),
  option("client_certify_on_portal", "LINKS", "Client certifies on the portal", "The client's surveyor enters the check and the certification on the portal. We only accept or dispute.", false),
  option("billing_forecast", "WATCH", "Billing forecast", "Each week the next bill and the money to come in are forecast, against the billing plan of the budget."),
  option("receivable_digest", "WATCH", "Daily list of dues", "What is due and overdue goes to the Billing Manager, the Project Manager and Accounts at 09:00."),
  option("client_formats", "LINKS", "The client's own formats", "The bill formats of the client can be used beside the company format, for each contract."),
  // ERP-131: the blocks of the QS dashboard
  option("qs_chain", "QS", "Money chain of each project", "Executed, measured, billed, certified and received, with the gap at each step in rupees and days."),
  option("qs_next_bill", "QS", "Next bill to the client", "What the next bill still needs before it can leave, line by line."),
  option("qs_subcontract", "QS", "Subcontract side", "Measurements and bills of subcontractors that wait, advances and retention to recover, and open debit notes."),
  option("qs_margin", "QS", "Margin of each item, client against subcontractor", "The client's rate and certified quantity beside what we measured and paid for the same item."),
  option("qs_variations", "QS", "Variations and extra items", "Deviations, extra items and client instructions with their value, where they stand and for how long."),
  option("qs_escalation", "QS", "Price variation and material", "The price variation of the quarter, and the steel and cement used against the theory."),
  option("qs_budget", "QS", "Sale value, cost and margin", "The sale value of each project against the cost of its budget."),
];
