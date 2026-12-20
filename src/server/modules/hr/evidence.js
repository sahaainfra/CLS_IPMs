import { boundary } from "../../../shared/fence.js";
import { files } from "../core/files/service.js";
import { facts } from "../core/files/validators.js";
import { check, valid } from "../eng/validators.js";
import { recordChange, stamp } from "./repository.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { guard, scope } from "./staff.js";

export function provisionFence(deps, actor, project, lat, lng, radius) {
  guard(deps, actor, "hr.attendance.manage");
  scope(deps.db, actor, project, "hr.attendance.manage");
  const id = actor.companyId + ":" + project;
  if (
    deps.db
      .prepare(
        "INSERT INTO hr_site_fences(id,company_id,project_id,lat,lng,radius_m,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
      )
      .run(id, actor.companyId, project, lat, lng, radius, ...stamp(actor))
      .changes
  )
    recordChange(deps.db, actor, "hr_site_fences", id);
}
export function fence(db, args) {
  return db
    .prepare(
      "SELECT lat,lng,radius_m AS radius FROM hr_site_fences WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    )
    .get(...args);
}
export function attendanceFile(deps) {
  return (actor, id) => {
    const row = deps.db
      .prepare(
        "SELECT e.selfie_id,p.project_id AS projectId,p.created_by FROM hr_punch_evidence e JOIN hr_punches p ON p.company_id=e.company_id AND e.id=p.id WHERE p.company_id=? AND p.id=? AND p.deleted_at IS NULL AND e.deleted_at IS NULL",
      )
      .get(actor.companyId, id);
    if (
      !row ||
      !isEnabled(deps.db, "ff.hr.p0701", deps.config.mode, actor.companyId)
    )
      return null;
    const own = actor.userId === row.created_by;
    return {
      projectId: row.projectId,
      canView:
        can(actor, "att.register.view", row) &&
        (own || can(actor, "hr.employee.create", row)),
      canAttach: own && !!row.selfie_id,
      canRemove: false,
      purpose: "ATTENDANCE",
      onAttach(kind, link) {
        check(
          kind === "ATTENDANCE" && link.file_id === row.selfie_id,
          403,
          "Wrong selfie",
        );
      },
    };
  };
}
export function evidence(db, args, link, b) {
  const site = fence(db, args);
  check(site, 422, "Site boundary unavailable");
  const { lat, lng, accuracy_m, taken_at } = facts({
    lat: b.lat,
    lng: b.lng,
    accuracy_m: b.accuracy,
    taken_at: b.phoneTime,
  });
  check(
    lat != null &&
      accuracy_m != null &&
      taken_at &&
      Date.parse(taken_at) <= Date.now(),
    422,
    "Check GPS and phone time",
  );
  check(
    link.selfie ? b.consent === true && valid(b.selfieId) : !b.selfieId,
    422,
    "Check selfie and consent",
  );
  return {
    lat,
    lng,
    accuracy: accuracy_m,
    phoneTime: taken_at,
    selfieId: b.selfieId ?? null,
    consent: !!link.selfie,
    inside: boundary(site, { lat, lng }).inside,
  };
}
export function saveEvidence(deps, actor, id, proof) {
  const { lat, lng, accuracy, phoneTime, selfieId, consent, inside } = proof;
  if (selfieId)
    check(
      deps.db
        .prepare(
          "SELECT 1 FROM core_file_meta m JOIN core_files f ON f.id=m.file_id AND f.company_id=m.company_id JOIN hr_punches p ON p.project_id=f.project_id AND p.company_id=f.company_id WHERE m.company_id=? AND m.file_id=? AND m.purpose='ATTENDANCE' AND m.deleted_at IS NULL AND f.deleted_at IS NULL AND f.mime LIKE 'image/%' AND f.created_by=? AND p.id=? AND NOT EXISTS (SELECT 1 FROM hr_punch_evidence WHERE selfie_id=f.id)",
        )
        .get(actor.companyId, selfieId, actor.userId, id),
      422,
      "Invalid selfie",
    );
  deps.db
    .prepare(
      "INSERT INTO hr_punch_evidence(id,company_id,lat,lng,accuracy_m,inside,phone_time,selfie_id,consent,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      id,
      actor.companyId,
      lat,
      lng,
      accuracy,
      Number(inside),
      phoneTime,
      selfieId,
      Number(consent),
      ...stamp(actor),
    );
  if (selfieId)
    files(deps).attach(
      actor,
      {
        entityType: "hr_punch",
        entityId: id,
        fileId: selfieId,
        kind: "ATTENDANCE",
      },
      "punch-" + id,
    );
  recordChange(deps.db, actor, "hr_punch_evidence", id);
}
