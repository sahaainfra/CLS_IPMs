import { crmFlag as flag } from "../../../shared/bd.js";
import { leadSources, opportunityStages } from "../../../shared/tenders.js";
import { check } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import { bdPaper, bdScope, numbered } from "./access.js";
import {
  amount,
  choice,
  clientOf,
  day,
  note,
  orNull,
  text,
  whole,
} from "./fields.js";
import { send } from "./papers.js";
import { logStage } from "./stages.js";
// Leads, opportunities, contacts of a client and what was said. The pages come
// with ERP-358: lists, contacts, meetings and amendments join this file.
export const tables = [
  "bd_leads",
  "bd_opportunities",
  "bd_contacts",
  "bd_interactions",
  "bd_stage_log",
  "bd_amendments",
];
const kinds = { TENDER: "Tender", DIRECT: "Without a tender" };
const place = (b) => ({
  location: note(b.location),
  state_code: note(b.stateCode),
  region: note(b.region),
  sector: note(b.sector),
  discipline: note(b.discipline),
});
export function createLead(deps, a, b, key) {
  const s = bdScope(deps, a, "bd.lead.create", flag),
    fields = {
      title: text(b?.title, "Enter the name of the work"),
      ...clientOf(s, b),
      source: choice(leadSources, b.source, "Choose the source"),
      ...place(b),
      estimate_paise: orNull(amount, b.estimatePaise),
      score: orNull(whole, b.score, "Check the score", 0, 100),
      next_on: orNull(day, b.nextOn),
      owner_id: a.userId,
    };
  return atomic(deps.db, () => {
    const file = numbered(deps, a, "LEAD", key, "bd.lead.create"),
      id = s.save("bd_leads", { ...file, ...fields });
    logStage(s, "LEAD", id, null, "DRAFT");
    return { id, reference: file.reference, state: "DRAFT" };
  });
}
export function createOpportunity(deps, a, b, key) {
  const s = bdScope(deps, a, "bd.opportunity.create", flag),
    lead = b?.leadId ? s.find("bd_leads", b.leadId) : null;
  check(!b?.leadId || lead?.state === "APPROVED", 422, "Choose a checked lead");
  // What the lead says already is taken over.
  const said = lead ?? {},
    fields = {
      title: text(b?.title ?? said.title, "Enter the name of the work"),
      ...(lead && !b.clientCode && !b.clientName
        ? { client_id: lead.client_id, client_name: lead.client_name }
        : clientOf(s, b)),
      kind: choice(kinds, b.kind ?? "TENDER", "Choose the kind"),
      source: choice(leadSources, b.source ?? said.source, "Choose the source"),
      location: note(b.location ?? said.location),
      state_code: note(b.stateCode ?? said.state_code),
      region: note(b.region ?? said.region),
      sector: note(b.sector ?? said.sector),
      discipline: note(b.discipline ?? said.discipline),
      value_paise: orNull(amount, b.valuePaise ?? said.estimate_paise),
      chance_pct: orNull(whole, b.chancePct, "Check the chance", 0, 100),
      expected_on: orNull(day, b.expectedOn),
      stage: choice(
        opportunityStages,
        b.stage ?? "IDENTIFIED",
        "Choose the stage",
      ),
      owner_id: a.userId,
    };
  check(!["WON", "LOST"].includes(fields.stage), 422, "Choose the stage");
  return atomic(deps.db, () => {
    const file = numbered(deps, a, "OPP", key, "bd.opportunity.create"),
      id = s.save("bd_opportunities", {
        ...file,
        ...fields,
        lead_id: lead?.id ?? null,
      });
    logStage(s, "OPPORTUNITY", id, null, fields.stage);
    if (lead) {
      s.save("bd_leads", { state: "CONVERTED" }, lead);
      logStage(s, "LEAD", lead.id, lead.state, "CONVERTED", file.reference);
    }
    return { id, reference: file.reference, state: "DRAFT" };
  });
}
const sender = (type, table, right, words) => (deps, a, id, key) => {
  const s = bdScope(deps, a, right, flag),
    row = s.find(table, id);
  check(row, 404, words);
  return send(deps, a, { type, row, projectId: row.filed_under }, key);
};
export const submitLead = sender(
  "BD_LEAD",
  "bd_leads",
  "bd.lead.submit",
  "Lead not found",
);
export const submitOpportunity = sender(
  "BD_OPPORTUNITY",
  "bd_opportunities",
  "bd.opportunity.submit",
  "Opportunity not found",
);
export const routes = [
  [
    "post",
    "/bd/leads",
    "bd.lead.create",
    (d, a, r, key) => createLead(d, a, r.body, key),
    201,
  ],
  [
    "post",
    "/bd/leads/:id/submit",
    "bd.lead.submit",
    (d, a, r, key) => submitLead(d, a, r.params.id, key),
    202,
  ],
  [
    "post",
    "/bd/opportunities",
    "bd.opportunity.create",
    (d, a, r, key) => createOpportunity(d, a, r.body, key),
    201,
  ],
  [
    "post",
    "/bd/opportunities/:id/submit",
    "bd.opportunity.submit",
    (d, a, r, key) => submitOpportunity(d, a, r.params.id, key),
    202,
  ],
];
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
