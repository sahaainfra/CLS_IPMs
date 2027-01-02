// The options of tenders and rate schedules, company policy. A change goes
// through BD_OPTION. `standard` holds until the company changes it.
const row =
  (group) =>
  /** @param {boolean|number} standard */
  (key, label, help, standard = true, unit = "SWITCH") => ({
    key: "bd." + key,
    label,
    help,
    group,
    unit,
    standard,
  });
export const optionGroups = {
  RATES: "Options",
  ENHANCED: "Enhanced options",
  TENDER: "Tender requirement options",
};
const rates = row("RATES"),
  enhanced = row("ENHANCED"),
  tender = row("TENDER");
export const bdOptions = [
  rates(
    "rates.lead_lift",
    "Lead and lift",
    "Carriage beyond the distance or height a rate includes",
  ),
  rates(
    "rates.cost_index",
    "Cost index",
    "The authority's percentage for a place and date",
  ),
  rates(
    "rates.escalate_old_year",
    "Bring an older year to today",
    "An older edition's rate moves by the ratio of the cost indexes",
  ),
  rates(
    "rates.ns_market_analysis",
    "Non-schedule items",
    "Priced from three quotations",
  ),
  rates(
    "rates.competitor_history",
    "Competitors' rates",
    "Noted when the bids are opened",
  ),
  rates(
    "rates.own_rate_levels",
    "Own rates by place",
    "Central, state and city",
  ),
  rates(
    "rates.own_rate_stale_days",
    "Own rate is out of date after",
    "Counted from the day it was released",
    90,
    "DAYS",
  ),
  rates(
    "ohp.required",
    "Overhead and profit profile needed",
    "No tender is costed without a released profile",
  ),
  rates(
    "ohp.ho_from_books",
    "Head office overhead from the books",
    "Suggested from last year's accounts",
  ),
  rates(
    "costing.unbalanced_check",
    "Mark unbalanced rates",
    "Items far above or below the department's rate",
  ),
  rates(
    "costing.unbalanced_pct",
    "Unbalanced from",
    "Difference from the department's rate, above or below",
    20,
    "PERCENT",
  ),
  rates("costing.quote_rounding", "Round the percentage quote", "To 0.01 %"),
  rates(
    "excel.one_workbook",
    "One Excel for the costing",
    "Every sheet of the costing in one file",
  ),
  rates(
    "excel.live_formulas",
    "Formulas stay in the Excel",
    "Change a figure and see the result",
  ),
  rates(
    "requirements.checklist",
    "Checklist for a new tender",
    "What a new tender needs, one by one",
  ),
  rates(
    "credentials.expiry_alerts",
    "Credential expiry alerts",
    "30 days before a credential expires",
  ),
  rates(
    "budget.per_tender",
    "Bid cost budget",
    "Set for each tender when it is a go",
  ),
  rates(
    "fee_to_project",
    "Tender fee to the project",
    "The fee of a tender we win is charged to its project",
    false,
  ),
  rates(
    "rates.import_alert_pct",
    "Large change of a rate",
    "Listed first when a new edition is imported",
    10,
    "PERCENT",
  ),
  enhanced(
    "ai.read_nit",
    "Read the NIT",
    "A draft from the PDF, each field with its page, for a person to check",
  ),
  enhanced(
    "portal_watch",
    "Watch list of new tenders",
    "From saved searches, Excel or the alert e-mails we receive",
  ),
  enhanced(
    "rates.pdf_import",
    "Rates from a PDF",
    "Read into the import preview, always checked",
  ),
  enhanced(
    "learning.loss_review",
    "Review of lost bids",
    "On every lost bid and every quarter",
  ),
  enhanced(
    "rates.price_variation_forecast",
    "Price variation estimate",
    "The NIT's clause worked out over the programme",
  ),
  enhanced(
    "jv.partner_share",
    "Joint venture shares",
    "Share, eligibility and costing of each partner",
  ),
  tender(
    "tender.corrigendum_impact",
    "Effect of a corrigendum",
    "Marks the costing and checklist rows to check again",
  ),
  tender(
    "tender.prebid_query_builder",
    "Draft pre-bid queries",
    "From risky clauses and gaps in the BOQ",
  ),
  tender(
    "tender.site_visit",
    "Site visit report",
    "Photos with their place, material sources, water, power, access",
  ),
  tender(
    "tender.clause_review",
    "Review of the clauses",
    "Penalty, price variation, payment, termination and insurance",
  ),
  tender(
    "tender.risk_register",
    "Risk list",
    "Each risk with its owner and answer",
  ),
  tender(
    "tender.bid_validity",
    "Bid validity",
    "Matched with the validity of the EMD guarantee",
  ),
  tender(
    "tender.dsc_register",
    "Digital signatures list",
    "Holder and expiry. The ERP never uses them",
  ),
  tender(
    "tender.portal_registrations",
    "Portal registrations",
    "CPPP, GeM and state portals with expiry",
  ),
  tender(
    "tender.contractor_registrations",
    "Contractor registrations",
    "Class with each department and its renewal",
  ),
  tender(
    "tender.bid_capacity_auto",
    "Bid capacity from our records",
    "From the accounts and the balance work of projects",
  ),
  tender(
    "tender.similar_works_finder",
    "Find similar works",
    "Our finished works that meet the NIT",
  ),
  tender(
    "tender.key_staff_cv",
    "Key staff papers",
    "CVs and certificates from HR",
  ),
  tender(
    "tender.plant_deployment",
    "Machines and staff for the bid",
    "What the bid promises and what is free",
  ),
  tender(
    "tender.bid_cash_flow",
    "Cash flow of the bid",
    "EMD, guarantee, advance, retention and late payment",
  ),
  tender(
    "tender.vendor_quotes",
    "Quotations for the bid",
    "From suppliers and subcontractors",
  ),
  tender(
    "tender.quote_validity",
    "Validity of quotations",
    "Checked against the bid validity",
  ),
  tender(
    "tender.gst_basis_check",
    "GST basis check",
    "Included or extra, as the NIT says",
  ),
  tender(
    "tender.msme_exemptions",
    "MSME exemptions",
    "EMD and fee, for the team to verify",
  ),
  tender(
    "tender.reverse_auction",
    "Reverse auction",
    "Our approved lowest price and each round",
  ),
  tender(
    "tender.negotiation_rounds",
    "Negotiation rounds",
    "Each round after opening is approved",
  ),
  tender(
    "tender.deadline_alerts",
    "Alerts before each date",
    "7 days, 3 days, 1 day and 6 hours before",
  ),
  tender(
    "tender.technical_bid_pack",
    "Technical bid in one PDF",
    "With index and page numbers, to sign and upload",
  ),
  tender(
    "tender.l1_estimate",
    "Where our quote may stand",
    "An estimate from past bids, never a promise",
  ),
];
