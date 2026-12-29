import { submissionFlag as flag } from "../../../shared/bd.js";
import { bdPaper } from "./access.js";
// The award of a tender, and an award without a tender. Later prompts add their
// routes and services here.
export const tables = ["tdr_awards"];
export const routes = [];
export const resolvers = (deps) => ({
  TDR_AWARD: bdPaper(deps, {
    type: "TDR_AWARD",
    table: "tdr_awards",
    right: "bd.award.view",
    tender: (row) => row.tender_id,
    flag,
  }),
  BD_DIRECT_AWARD: bdPaper(deps, {
    type: "BD_DIRECT_AWARD",
    table: "bd_opportunities",
    right: "bd.award.view",
    flag,
  }),
});
