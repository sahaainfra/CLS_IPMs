import { tenderFlag as flag, tenderView } from "../../../shared/bd.js";
import { bdPaper } from "./access.js";
// Tenders: the record, its team, eligibility, corrigenda, queries, dates and the
// go or no-go. ERP-356 to 360 add their routes and services here.
export const tables = [
  "tdr_tenders",
  "tdr_team",
  "tdr_team_tasks",
  "tdr_eligibility",
  "tdr_bid_decisions",
  "tdr_addenda",
  "tdr_queries",
  "tdr_date_log",
  "tdr_amendments",
];
export const routes = [];
export const resolvers = (deps) => ({
  TDR_TENDER: bdPaper(deps, {
    type: "TDR_TENDER",
    table: "tdr_tenders",
    right: tenderView,
    tender: (row) => row.id,
    flag,
  }),
  TDR_BID_DECISION: bdPaper(deps, {
    type: "TDR_BID_DECISION",
    table: "tdr_bid_decisions",
    right: "bd.bid_decision.view",
    tender: (row) => row.tender_id,
    flag,
  }),
});
