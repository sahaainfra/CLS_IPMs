// Names of Tenders that the server and the pages share.
export const setupFlag = "ff.bd.p0850",
  setupPath = "/bd/settings/rate-schedules",
  setupRight = "bd.settings.manage",
  crmFlag = "ff.bd.p0801",
  tenderFlag = "ff.bd.p0802",
  submissionFlag = "ff.bd.p0803",
  tenderView = "bd.tender.view",
  // Sees every tender. The others see the tenders they are on.
  tenderManage = "bd.tender.manage",
  optionType = "BD_OPTION";
// Every paper of the step: its name, who makes it, and what waits for its last yes.
const paper = (title, maker, stops) => ({ title, maker, stops });
export const bdPapers = {
  SOR_EDITION: paper(
    "Edition of a schedule",
    "Estimation Engineer",
    "No tender uses the edition",
  ),
  OWN_RATE: paper(
    "Own working rate",
    "Estimation Engineer",
    "No costing uses the rate",
  ),
  OH_PROFIT_PROFILE: paper(
    "Overhead and profit profile",
    "Commercial Manager",
    "No costing uses the profile",
  ),
  TENDER_COSTING: paper(
    "Tender costing",
    "Estimation Engineer",
    "No price goes to the client",
  ),
  TENDER_REQUIREMENTS: paper(
    "Tender requirements",
    "Tender Executive",
    "The tender is not ready",
  ),
  TDR_TENDER: paper(
    "Tender",
    "Tender Executive",
    "The tender is not worked on",
  ),
  TDR_BID_DECISION: paper(
    "Go or no-go",
    "Tender Manager",
    "No cost is spent on the bid",
  ),
  TDR_SUBMISSION: paper(
    "Bid submission",
    "Tender Executive",
    "The bid is not submitted",
  ),
  TDR_EMD: paper(
    "Earnest money (EMD)",
    "Tender Executive",
    "No money goes out",
  ),
  TDR_AWARD: paper("Award", "Tender Manager", "The award is not accepted"),
  BD_CREDENTIAL: paper(
    "Credential",
    "Tender Executive",
    "No tender uses the credential",
  ),
  BD_LEAD: paper("Lead", "Tender Executive", "The lead is not followed up"),
  BD_OPPORTUNITY: paper(
    "Opportunity",
    "Tender Executive",
    "No tender is made from it",
  ),
  BD_DIRECT_AWARD: paper(
    "Award without a tender",
    "Tender Manager",
    "The award is not accepted",
  ),
  BD_OPTION: paper(
    "Change of the rate setup",
    "Estimation Manager",
    "The setting stays as it is",
  ),
};
// The papers on the settings page: the five new ones and the owner's five.
export const chainCards = Object.keys(bdPapers).slice(0, 10);
export const changeKinds = {
  OPTION: "Option",
  AUTHORITY: "Authority",
  DISCIPLINE: "Discipline",
};
