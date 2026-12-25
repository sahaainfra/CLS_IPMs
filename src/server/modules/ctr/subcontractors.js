import {
  constitutions,
  gstStates,
  subcontractorStates,
  subcontractorView,
} from "../../../shared/subcontracts.js";
import { check, valid } from "../eng/validators.js";
import { today } from "../updates/store.js";
import { can } from "../../platform/authz/index.js";
import {
  registrationFlag as flag,
  registerRight,
} from "../../../shared/registration.js";
import {
  documents,
  application,
  openRequest,
  rulesOf,
} from "./registrationFields.js";
import { holdReasons } from "./registrationLife.js";
import { settingOf } from "./values.js";
import { chooseProject, ctrScope, nextNumber } from "./service.js";
import { tdsOf } from "./taxLines.js";
const partnerOf = (s, code) => {
  const row = s.one(
    "SELECT * FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL AND code=? COLLATE NOCASE ORDER BY project_id LIMIT 1",
    s.c,
    code,
  );
  return row && JSON.parse(row.details).kind === "Subcontractor" ? row : null;
};
// The register row of a partner code or a registration number. Null when the
// partner is not there or is not a subcontractor.
export function subcontractorByCode(s, code) {
  const byNumber = s.one(
    "SELECT * FROM ctr_subcontractors WHERE company_id=? AND reference=? COLLATE NOCASE AND deleted_at IS NULL",
    s.c,
    code,
  );
  if (byNumber)
    return {
      partner: s.find("mdm_catalog", byNumber.partner_id),
      row: byNumber,
    };
  const partner = partnerOf(s, code);
  return partner
    ? {
        partner,
        row: s.one(
          "SELECT * FROM ctr_subcontractors WHERE company_id=? AND partner_id=? AND deleted_at IS NULL",
          s.c,
          partner.id,
        ),
      }
    : null;
}
const fields = {
  city: "city",
  state: "state_name",
  gstState: "gst_state",
  gstin: "gstin",
  pan: "pan",
  msmeCategory: "msme_category",
  msmeNo: "msme_no",
  licenceNo: "labour_licence_no",
  licenceTo: "labour_licence_to",
  pfCode: "pf_code",
  esiCode: "esi_code",
  policyNo: "compensation_policy_no",
  policyTo: "compensation_policy_to",
  bocwNo: "bocw_no",
};
// A subcontractor who worked for the company before the ERP comes in as
// approved. New ones go through the registration and its approval.
export function enterApproved(g, b, key) {
  const { s } = g,
    partner = partnerOf(s, b.partner);
  check(partner, 422, "Choose a partner of the kind Subcontractor");
  const old = subcontractorByCode(s, b.partner).row;
  if (old) return old.id;
  check(
    Object.hasOwn(constitutions, b.constitution) &&
      Object.hasOwn(gstStates, b.gstStatus) &&
      Array.isArray(b.trades) &&
      b.trades.length &&
      b.trades.every(valid) &&
      b.approvedOn <= today(g.deps),
    422,
    "Check the registration",
  );
  return s.save("ctr_subcontractors", {
    project_id: g.projectId,
    reference: nextNumber(g, "SCR", key),
    partner_id: partner.id,
    constitution: b.constitution,
    trades: JSON.stringify(b.trades),
    projects: JSON.stringify(b.projects ?? [g.projectId]),
    pan_status: b.panSeen ? "SEEN" : "NOT_SEEN",
    gst_status: b.gstStatus,
    ...Object.fromEntries(
      Object.entries(fields).map(([k, column]) => [column, b[k] ?? null]),
    ),
    source: "OPENING",
    state: "APPROVED",
    approved_on: b.approvedOn,
  });
}
const last4 = (v) => (v ? "•••• " + v.slice(-4) : null);
export function listSubcontractors(deps, actor, q) {
  const { projects, project } = chooseProject(
      deps,
      actor,
      q.projectId,
      subcontractorView,
    ),
    { s } = ctrScope(deps, actor, project, subcontractorView, flag),
    day = today(deps);
  return {
    project,
    projects,
    canRegister: can(actor, registerRight, { projectId: project }),
    limits: settingOf(s, project, "ctr.sub.class_limits"),
    rules: rulesOf(s, project),
    partners: can(actor, registerRight, { projectId: project })
      ? s.all(
          "SELECT code,name FROM mdm_catalog p WHERE p.company_id=? AND p.project_id=? AND p.state='APPROVED' AND p.page='partners' AND json_extract(p.details,'$.kind')='Subcontractor' AND p.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM ctr_subcontractors r WHERE r.partner_id=p.id)",
          s.c,
          project,
        )
      : [],
    rows: s
      .all(
        `SELECT r.*,p.name,p.code FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id
         WHERE r.company_id=? AND r.deleted_at IS NULL AND EXISTS(SELECT 1 FROM json_each(r.projects) j WHERE j.value=?) ORDER BY r.reference`,
        s.c,
        project,
      )
      .map((r) => {
        const tds = tdsOf(s, project, r, day);
        const f = application(s, r),
          meta = JSON.parse(r.categories),
          pending = openRequest(s, r.id),
          docs = documents(s, project, f, day);
        return {
          class: f.class,
          changed: !!s.one(
            "SELECT id FROM ctr_subcontractor_requests WHERE company_id=? AND subcontractor_id=? AND kind<>'INITIAL' AND deleted_at IS NULL",
            s.c,
            r.id,
          ),
          validTo: meta.validTo,
          renewal: pending?.kind === "RENEWAL",
          pending: pending?.kind,
          requestState: pending?.state,
          change:
            pending && pending.kind !== "INITIAL" ? pending.kind : undefined,
          live: s.one(
            "SELECT count(*) n FROM ctr_work_orders WHERE company_id=? AND project_id=? AND subcontractor_id=? AND state='APPROVED' AND deleted_at IS NULL",
            s.c,
            project,
            r.id,
          ).n,
          due: docs.filter((x) => x.status === "Due").length,
          expired: docs.filter((x) => x.status === "Expired").length,
          missing: docs.filter((x) => x.required && !x.fileId).length,
          id: r.id,
          reference: r.reference,
          code: r.code,
          name: f.name || r.name,
          city: r.city,
          region: r.state_name,
          constitution: constitutions[r.constitution],
          trades: JSON.parse(r.trades),
          projects: JSON.parse(r.projects),
          panSeen: r.pan_status === "SEEN",
          gst: gstStates[r.gst_status],
          gstin: last4(r.gstin),
          msme: r.msme_category,
          licenceTo: r.labour_licence_to,
          policyTo: r.compensation_policy_to,
          tds: { section: tds.section, rateBp: tds.rateBp, why: tds.why },
          state: r.state,
          label: subcontractorStates[r.state],
          approvedOn: r.approved_on,
          hold: holdReasons(s, r, day),
        };
      })
      .filter(
        (r) =>
          (!q.trade || r.trades.includes(q.trade)) &&
          (!q.class || q.class === r.class) &&
          (!q.status ||
            q.status === r.state ||
            (q.status === "WAITING" && r.requestState === "SUBMITTED") ||
            (q.status === "ON_HOLD" && r.hold) ||
            (q.status === "DUE" && r.due) ||
            (q.status === "RENEWAL" && r.renewal)),
      ),
  };
}
