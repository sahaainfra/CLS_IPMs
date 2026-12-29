import { submissionFlag as flag } from "../../../shared/bd.js";
import { bdPaper } from "./access.js";
// The bid as it goes out: earnest money, submission, results at the opening and
// negotiation rounds. Later prompts add their routes and services here.
const tender = (row) => row.tender_id;
export const tables = [
  "tdr_emd",
  "tdr_submissions",
  "tdr_bid_results",
  "tdr_competitors",
  "tdr_negotiations",
];
export const routes = [];
export const resolvers = (deps) => ({
  // Accounts gives and gets back the money of every tender.
  TDR_EMD: bdPaper(deps, {
    type: "TDR_EMD",
    table: "tdr_emd",
    right: "bd.emd.view",
    all: "bd.emd.view_all",
    tender,
    flag,
  }),
  TDR_SUBMISSION: bdPaper(deps, {
    type: "TDR_SUBMISSION",
    table: "tdr_submissions",
    right: "bd.submission.view",
    tender,
    flag,
  }),
});
