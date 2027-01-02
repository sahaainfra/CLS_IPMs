import {
  checkCreate,
  checklistType,
  checkView,
  clientInspectionRecord,
  clientInspectionReply,
  clientPenaltyType,
  contractView,
  extensionType,
  incidentCreate,
  incidentFlag,
  incidentInvestigate,
  incidentType,
  incidentView,
  jsaCreate,
  observationClose,
  observationCreate,
  observationView,
  penaltyType,
  permitCreate,
  permitIssue,
  permitType,
  permitView,
  riskCreate,
  riskFlag,
  riskView,
  workerEdit,
  workerFlag,
  workerView,
  ppeFlag,
  clientPenaltyRecord,
  penaltyFlag,
  penaltyView,
} from "../../../shared/hse.js";
import { labourEdit, labourView, talkCreate } from "../../../shared/hseWorkers.js";
import { ppeIssueRight } from "../../../shared/hsePpe.js";
import { arrangementType, removalType, rulesType } from "../../../shared/hsePenalties.js";
import { debitView } from "../../../shared/debitNotes.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { mountRoutes } from "../core/mountRoutes.js";
import { mountEnergy } from "../rmc/powerRoutes.js";
import { checklistResolver } from "./checklistSettings.js";
import { clientPenaltyResolver } from "./client.js";
import { incidentResolver, incidents } from "./incidents.js";
import { bookings, contents } from "./induction.js";
import { labourDocuments } from "./labourDocuments.js";
import { extensionResolver, permitResolver, permits } from "./permits.js";
import { crews } from "./jsa.js";
import { riskResolvers } from "./risk.js";
import { hseRoutes } from "./routes.js";
import { paperRule, photoRule } from "./service.js";
import { penaltyResolver } from "./violations.js";
import { pieces } from "./ppe.js";
import { talks } from "./talks.js";
import { certificates } from "./workers.js";
import { arrangementResolver } from "./arrangements.js";
import { rulesResolver } from "./penaltyRules.js";
import { removalResolver } from "./warnings.js";
import "./events.js";
import "./today.js";
// The papers of Safety in the approval engine, and the photos of its records.
export function withHse(deps) {
  const out = { ...deps };
  // A paper that is sent again goes through its own door and back to the engine.
  out.workflowResolvers = {
    ...deps.workflowResolvers,
    ...riskResolvers(out),
    [permitType]: permitResolver(out),
    [extensionType]: extensionResolver(out),
    [penaltyType]: penaltyResolver(out),
    [clientPenaltyType]: clientPenaltyResolver(out),
    [incidentType]: incidentResolver(out),
    [checklistType]: checklistResolver(out),
    [rulesType]: rulesResolver(out),
    [removalType]: removalResolver(out),
    [arrangementType]: arrangementResolver(out),
  };
  const originFiles = (actor, id) => {
    const row = deps.db.prepare("SELECT project_id FROM hse_client_penalties WHERE company_id=? AND id=? AND deleted_at IS NULL").get(actor.companyId, id),
      noted =
        row &&
        can(actor, debitView, { projectId: row.project_id }) &&
        deps.db.prepare("SELECT 1 FROM hse_observations o JOIN ctr_debit_notes n ON n.source_type='SAFETY' AND n.source_id=o.id WHERE o.company_id=? AND o.origin_id=? AND n.deleted_at IS NULL").get(actor.companyId, id);
    return noted ? { projectId: row.project_id, canView: true, canAttach: false, canRemove: false, attachmentKinds: ["NOTICE"] } : null;
  };
  const older = deps.fileResolvers?.hse_observations,
    photos = photoRule(out, "hse_observations", observationView, [observationCreate, observationClose]);
  out.fileResolvers = {
    ...deps.fileResolvers,
    [permits]: photoRule(out, permits, permitView, [permitCreate, permitIssue]),
    // Who reported an incident adds its photos, also without the right to read incidents.
    [incidents](actor, id) {
      const own = deps.db.prepare("SELECT created_by FROM hse_incidents WHERE id=? AND company_id=?").get(id, actor.companyId)?.created_by === actor.userId;
      return paperRule(out, incidents, { view: own ? incidentCreate : incidentView, edit: own ? incidentCreate : incidentInvestigate, flag: incidentFlag, kinds: ["PHOTO", "VOICE", "PAPER"] })(actor, id);
    },
    [talks]: photoRule(out, talks, workerView, [talkCreate]),
    [certificates]: paperRule(out, certificates, { view: workerView, edit: workerEdit, flag: workerFlag, kinds: ["CERTIFICATE"] }),
    [contents]: paperRule(out, contents, { view: workerView, edit: workerEdit, flag: workerFlag, kinds: ["VIDEO"] }),
    // The signature of a worker is for the people who hold the induction.
    [bookings]: paperRule(out, bookings, { view: workerEdit, edit: workerEdit, flag: workerFlag, kinds: ["SIGNATURE"] }),
    [labourDocuments]: paperRule(out, labourDocuments, { view: labourView, edit: labourEdit, flag: workerFlag, kinds: ["CERTIFICATE", "RECEIPT"] }),
    [pieces]: paperRule(out, pieces, { view: ppeIssueRight, edit: ppeIssueRight, flag: ppeFlag, kinds: ["PHOTO", "SIGNATURE"] }),
    // The notice of the client: for the readers of penalties, and for those of the debit
    // note that was made from it.
    hse_client_penalties(actor, id) {
      const row = can(actor, penaltyView) ? null : originFiles(actor, id);
      return row ?? paperRule(out, "hse_client_penalties", { view: penaltyView, edit: clientPenaltyRecord, flag: penaltyFlag, kinds: ["NOTICE"] })(actor, id);
    },
    hse_plans: paperRule(out, "hse_plans", { view: riskView, edit: riskCreate, flag: riskFlag, kinds: ["PHOTO"] }),
    // The signature on a briefing, for the people who work with the JSA.
    [crews](actor, id) {
      const makers = [jsaCreate, riskCreate],
        rules = makers.filter((x) => can(actor, x)).map((right) => paperRule(out, crews, { view: right, edit: right, flag: riskFlag, kinds: ["SIGNATURE"] })(actor, id));
      check(rules.length, 403, "Safety access denied");
      return rules[0];
    },
    hse_inspections: photoRule(out, "hse_inspections", checkView, [checkCreate]),
    hse_drills: photoRule(out, "hse_drills", checkView, [checkCreate]),
    hse_client_findings: photoRule(out, "hse_client_findings", contractView, [clientInspectionRecord, clientInspectionReply]),
    // The readers of a debit note see the photos of its record too (Subcontracts).
    hse_observations(actor, id) {
      const row = deps.db.prepare("SELECT kind FROM hse_observations WHERE id=?").get(id);
      return row?.kind && can(actor, observationView) ? photos(actor, id) : (older?.(actor, id) ?? null);
    },
  };
  return out;
}
export const hse = {
  code: "hse",
  routePrefix: "/hse",
  tables: [
    "esg_readings",
    "observations",
    "options",
    "permit_types",
    "plans",
    "hira",
    "jsa",
    "jsa_crew",
    "workers",
    "inductions",
    "medical_records",
    "worker_certs",
    "toolbox_talks",
    "toolbox_topics",
    "induction_contents",
    "induction_sessions",
    "induction_bookings",
    "gate_scans",
    "labour_documents",
    "ppe_items",
    "ppe_kits",
    "ppe_issues",
    "ppe_recoveries",
    "incidents",
    "incident_actions",
    "statutory_rules",
    "man_hours",
    "permits",
    "permit_workers",
    "permit_extensions",
    "gate_log",
    "scaffolds",
    "equipment",
    "inspections",
    "inspection_schedules",
    "penalty_rules",
    "client_inspections",
    "client_findings",
    "contract_clauses",
    "client_penalties",
    "checklist_changes",
    "penalty_rule_changes",
    "warning_letters",
    "worker_removals",
    "arrangements",
    "drills",
  ].map((t) => "hse_" + t),
  mount(api, deps) {
    // The energy readings of the plants are older than this module.
    mountEnergy(api, deps, true);
    mountRoutes(api, deps, hseRoutes);
  },
};
