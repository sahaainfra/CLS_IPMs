import { emit } from "../../platform/events/index.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import { ctrScope } from "../ctr/service.js";
import { pageBounds } from "../ctr/jmsPool.js";
import { liveNote } from "../ctr/debitSources.js";
import { role } from "../ctr/financeLedger.js";
import { debitFlag as flag } from "../../../shared/debitNotes.js";
export const safetyRight = "ui.safety.view",
  safetyMakers = ["HSEE", "SE"];
const table = "hse_observations",
  severities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
// Safety records that name who is responsible, with their penalty.
export function listObservations(d, r) {
  const { s, projectId } = ctrScope(
      d,
      r.actor,
      r.query.projectId,
      safetyRight,
      flag,
    ),
    { limit, offset } = pageBounds(r.query);
  return {
    limit,
    offset,
    rows: s.all(
      `SELECT h.*,c.name responsible FROM hse_observations h LEFT JOIN mdm_catalog c ON c.id=h.responsible_id
       WHERE h.company_id=? AND h.project_id=? AND h.deleted_at IS NULL ORDER BY h.day DESC,h.reference LIMIT ? OFFSET ?`,
      s.c,
      projectId,
      limit,
      offset,
    ),
  };
}
export function raiseObservation(d, r, key) {
  const a = r.actor,
    b = r.body || {},
    g = ctrScope(d, a, b.projectId, safetyRight, flag),
    { s, projectId } = g;
  check(role(g, ...safetyMakers), 403, "Safety or site engineer required");
  check(
    valid(b.reference) &&
      valid(b.location) &&
      valid(b.finding) &&
      severities.includes(b.severity) &&
      date(b.day) &&
      b.day <= today(d),
    422,
    "Check the safety record",
  );
  const penalty = b.penaltyPaise ?? 0;
  check(
    Number.isSafeInteger(penalty) &&
      penalty >= 0 &&
      (!penalty || (valid(b.partnerId) && valid(b.penaltyReason))),
    422,
    "Give the subcontractor and the reason of the penalty",
  );
  check(
    !b.partnerId ||
      s.one(
        "SELECT 1 FROM ctr_subcontractors f JOIN ctr_work_orders o ON o.subcontractor_id=f.id WHERE f.company_id=? AND f.partner_id=? AND o.project_id=? AND o.deleted_at IS NULL AND f.deleted_at IS NULL",
        s.c,
        b.partnerId,
        projectId,
      ),
    422,
    "Choose a subcontractor of this project",
  );
  check(
    !s.one(
      "SELECT 1 FROM hse_observations WHERE company_id=? AND reference=?",
      s.c,
      b.reference.trim(),
    ),
    409,
    "This safety record already exists",
  );
  const id = s.save(table, {
    project_id: projectId,
    reference: b.reference.trim(),
    day: b.day,
    location: b.location.trim(),
    finding: b.finding.trim(),
    severity: b.severity,
    responsible_id: b.partnerId || null,
    penalty_paise: penalty,
    penalty_reason: b.penaltyReason?.trim() || null,
    recovery_status: penalty ? "PENDING" : null,
  });
  for (const [i, fileId] of (b.fileIds ?? []).entries())
    files(d).attach(
      a,
      { entityType: table, entityId: id, fileId, kind: "PHOTO" },
      key + "-photo-" + i,
    );
  emit(d, a, "hse.observation.raised", {
    projectId,
    docNo: b.reference.trim(),
    id,
  });
  return {
    ...s.find(table, id),
    debitNote: liveNote(s, "SAFETY", id)?.reference ?? null,
  };
}
