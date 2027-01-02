import { tenderFlag as flag, tenderView } from "../../../shared/bd.js";
import { bidTypes, eligibilityRows, portals } from "../../../shared/tenders.js";
import { check } from "../eng/validators.js";
import { disciplines, states } from "../mdm/masters.js";
import { atomic } from "../updates/store.js";
import { bdPaper, bdScope, numbered, openTender } from "./access.js";
import {
  amount,
  choice,
  clientOf,
  day,
  inOrder,
  member,
  moment,
  note,
  orNull,
  text,
  whole,
} from "./fields.js";
import { decisionPaper, decisionRoutes } from "./decisions.js";
import { deskRoutes } from "./tenderDesk.js";
import { fileRule, partRoutes, saveSchedules } from "./tenderParts.js";
import { send } from "./papers.js";
import { logStage } from "./stages.js";
import { readRoutes } from "./tenderRead.js";
// Tenders: the record and its approval. Its parts (team, checks, corrigenda,
// queries, documents, schedules, BOQ) are in tenderParts.js, the go or no-go in
// decisions.js, the lists and the record page in tenderRead.js.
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
  "tdr_documents",
  "tdr_schedules",
  "tdr_boq_items",
];
function readTender(s, a, b) {
  check(b && typeof b === "object", 422, "Fill the tender");
  const works = b.disciplines ?? [],
    known = disciplines(s).map((d) => d.code);
  check(
    Array.isArray(works) &&
      works.length > 0 &&
      new Set(works).size === works.length &&
      works.every((w) => known.includes(w)),
    422,
    "Choose the disciplines",
  );
  const state = note(b.stateCode);
  check(
    !state || states(s).some((x) => x.code === state),
    422,
    "Choose the state",
  );
  const opportunity = b.opportunityId
    ? s.find("bd_opportunities", b.opportunityId)
    : null;
  check(!b.opportunityId || opportunity, 422, "Choose the opportunity");
  const fields = {
    nit_no: note(b.nitNo),
    portal: choice(portals, b.portal, "Choose the portal"),
    name_of_work: text(b.nameOfWork, "Enter the name of the work", 300),
    opportunity_id: opportunity?.id ?? null,
    ...clientOf(s, b),
    location: note(b.location),
    region: note(b.region),
    place_code: note(b.placeCode, "Check the city", 80),
    state_code: state,
    bid_type: choice(bidTypes, b.bidType, "Choose the bid type"),
    disciplines: JSON.stringify(works),
    estimated_paise: orNull(amount, b.estimatedPaise),
    emd_paise: orNull(amount, b.emdPaise),
    fee_paise: orNull(amount, b.feePaise),
    period_months: orNull(whole, b.periodMonths, "Check the months", 1, 600),
    published_on: orNull(day, b.publishedOn),
    prebid_at: orNull(moment, b.prebidAt),
    submission_at: orNull(moment, b.submissionAt),
    opening_at: orNull(moment, b.openingAt),
    capacity_needed_paise: orNull(amount, b.capacityNeededPaise),
    owner_id: b.ownerId ? member(s, b.ownerId).userId : a.userId,
    note: note(b.note),
  };
  inOrder(fields);
  return fields;
}
export function createTender(deps, a, b, key) {
  const s = bdScope(deps, a, "bd.tender.create", flag),
    fields = readTender(s, a, b);
  return atomic(deps.db, () => {
    const file = numbered(deps, a, "TDR", key, "bd.tender.create");
    if (fields.nit_no)
      check(
        !s.one(
          "SELECT 1 FROM tdr_tenders WHERE company_id=? AND nit_no=? AND stage<>'CANCELLED' AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL",
          s.c,
          fields.nit_no,
        ),
        409,
        "A tender with this NIT number is there already",
      );
    const id = s.save("tdr_tenders", { ...file, ...fields });
    logStage(s, "TENDER", id, null, "OPEN");
    Object.entries(eligibilityRows).forEach(([code, criterion], i) =>
      s.save("tdr_eligibility", {
        tender_id: id,
        position: i + 1,
        code,
        criterion,
        requirement: "As the NIT says",
      }),
    );
    // The schedules that the NIT names, by the same checks as on the record.
    if (b.schedules?.length) saveSchedules(deps, a, id, b, "bd.tender.create");
    return { id, reference: file.reference, state: "DRAFT" };
  });
}
export function submitTender(deps, a, id, key) {
  const { tender } = openTender(deps, a, id, "bd.tender.submit");
  return send(
    deps,
    a,
    { type: "TDR_TENDER", row: tender, projectId: tender.filed_under },
    key,
  );
}
export const routes = [
  ...deskRoutes,
  ...readRoutes,
  [
    "post",
    "/bd/tenders",
    "bd.tender.create",
    (d, a, r, key) => createTender(d, a, r.body, key),
    201,
  ],
  [
    "post",
    "/bd/tenders/:id/submit",
    "bd.tender.submit",
    (d, a, r, key) => submitTender(d, a, r.params.id, key),
    202,
  ],
  ...partRoutes,
  ...decisionRoutes,
];
// The files of a tender open for the people who see the tender.
export const fileResolvers = (deps) => ({ tdr_tenders: fileRule(deps) });
export const resolvers = (deps) => ({
  TDR_TENDER: bdPaper(deps, {
    type: "TDR_TENDER",
    table: "tdr_tenders",
    right: tenderView,
    tender: (row) => row.id,
    flag,
  }),
  TDR_BID_DECISION: decisionPaper(deps),
});
