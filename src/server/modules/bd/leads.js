import { crmFlag as flag } from "../../../shared/bd.js";
import { bdPaper } from "./access.js";
// Leads, opportunities, contacts of a client and what was said. ERP-358 to 360
// add their routes and services here.
export const tables = [
  "bd_leads",
  "bd_opportunities",
  "bd_contacts",
  "bd_interactions",
  "bd_stage_log",
  "bd_amendments",
];
export const routes = [];
export const resolvers = (deps) => ({
  BD_LEAD: bdPaper(deps, {
    type: "BD_LEAD",
    table: "bd_leads",
    right: "bd.lead.view",
    flag,
  }),
  BD_OPPORTUNITY: bdPaper(deps, {
    type: "BD_OPPORTUNITY",
    table: "bd_opportunities",
    right: "bd.opportunity.view",
    flag,
  }),
});
