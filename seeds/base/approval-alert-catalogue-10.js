// The final approvals of tenders and rate schedules that post an alert: the event
// of the final act, the chat groups to tell, and the records the alert links to.
// The alert service (ERP-198, ERP-199) reads these rows; until then the row in
// ntf_approval_alerts is written with the event below as its final act.
const row = (docType, event, groups, priority, linked) => ({
  docType,
  event,
  groups,
  priority,
  linked,
});
const team = "TENDER_TEAM",
  directors = "DIRECTORS";
export const alerts10 = [
  row(
    "SOR_EDITION",
    "mdm.sor_edition.released",
    ["ESTIMATION", "TENDERS"],
    "NORMAL",
    ["edition", "import log", "comparison with the last edition"],
  ),
  row("OWN_RATE", "mdm.own_rate.released", ["ESTIMATION"], "NORMAL", [
    "own rate",
    "analysis",
  ]),
  row(
    "OH_PROFIT_PROFILE",
    "mdm.ohp_profile.released",
    ["ESTIMATION", "TENDERS", "ACCOUNTS"],
    "NORMAL",
    ["profile", "version before"],
  ),
  row("TENDER_COSTING", "bd.costing.approved", [team, directors], "HIGH", [
    "costing",
    "quote",
    "profile version",
    "requirements",
  ]),
  row("TENDER_REQUIREMENTS", "bd.requirements.approved", [team], "NORMAL", [
    "requirements",
    "tender",
  ]),
  row("TDR_TENDER", "bd.tender.approved", [team], "NORMAL", ["tender"]),
  row(
    "TDR_BID_DECISION",
    "bd.bid_decision.approved",
    [team, directors],
    "HIGH",
    ["decision", "tender"],
  ),
  row("TDR_SUBMISSION", "bd.submission.approved", [team, directors], "HIGH", [
    "submission",
    "costing",
    "tender",
  ]),
  row("TDR_EMD", "bd.emd.approved", [team, "ACCOUNTS"], "HIGH", [
    "deposit",
    "tender",
  ]),
  row("TDR_AWARD", "bd.award.accepted", [team, directors], "HIGH", [
    "award",
    "tender",
    "submission",
  ]),
  row("BD_CREDENTIAL", "bd.credential.approved", ["TENDERS"], "NORMAL", [
    "credential",
  ]),
  row("BD_LEAD", "bd.lead.approved", ["TENDERS"], "NORMAL", ["lead"]),
  row("BD_OPPORTUNITY", "bd.opportunity.approved", ["TENDERS"], "NORMAL", [
    "opportunity",
  ]),
  row(
    "BD_DIRECT_AWARD",
    "bd.direct_award.approved",
    ["TENDERS", directors],
    "HIGH",
    ["opportunity", "award"],
  ),
  row("BD_OPTION", "bd.option.approved", ["ESTIMATION", "TENDERS"], "NORMAL", [
    "change",
  ]),
];
// Not an approval: the entry of the result tells the same people.
export const resultAlert = row(
  null,
  "bd.bid_result.recorded",
  ["TENDERS", directors],
  "NORMAL",
  ["comparative statement", "competitors"],
);
