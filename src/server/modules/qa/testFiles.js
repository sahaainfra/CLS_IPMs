// Certificates and laboratory reports: a file of the person who adds it, linked to
// its record. One report may stand on several tests. The newest counts, the
// earlier ones stay readable beside it.
import { contractFlag, testEnter, testFlag, testView } from "../../../shared/qa.js";
import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { qaRecord } from "./service.js";
const kinds = ["PHOTO", "CERTIFICATE", "REPORT"];
export const testFiles = (deps, table) => (actor, id) => {
  const { row } = qaRecord(deps, actor, table, id, testView, testFlag);
  return {
    projectId: row.project_id,
    canView: true,
    canAttach: can(actor, testEnter, { projectId: row.project_id }),
    canRemove: false,
    attachmentKinds: kinds,
  };
};
// The same for the papers of the contract (ERP-109): who reads the record, who adds to
// it, and the page that its QR code opens.
export const paperFiles =
  (deps, table, right, makers, link = (_row, _s) => null) =>
  (actor, id) => {
    const { row } = qaRecord(deps, actor, table, id, right, contractFlag),
      page = link(row);
    return {
      projectId: row.project_id,
      ...(page && { link: page, name: row.reference }),
      canView: true,
      canAttach: makers.some((x) => can(actor, x, { projectId: row.project_id })),
      canRemove: false,
      attachmentKinds: kinds,
    };
  };
export function fileOf(g, id) {
  check(
    valid(id) &&
      g.s.one(
        "SELECT 1 FROM core_files WHERE company_id=? AND project_id=? AND id=? AND created_by=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        id,
        g.actor.userId,
      ),
    422,
    "Check the file",
  );
  return id;
}
export const linkFile = (g, entityType, entityId, fileId, kind) =>
  files(g.deps).attach(g.actor, { entityType, entityId, fileId, kind }, "qa-test-" + entityId + "-" + fileId);
const shown = (g, id) => {
  try {
    const f = files(g.deps).get(g.actor, id);
    return {
      id,
      name: f.name,
      mime: f.mime,
      url: f.downloadUrl,
      preview: f.previewUrl,
    };
  } catch (e) {
    // Removed, or not open to this person.
    if ([403, 404].includes(e.status)) return null;
    throw e;
  }
};
// The file in force under `name`, and the ones before it.
export function filesOf(g, entityType, entityId, current, name) {
  const earlier = g.s
    .all(
      "SELECT file_id FROM core_record_files WHERE company_id=? AND entity_type=? AND entity_id=? AND kind IN ('CERTIFICATE','REPORT') AND file_id<>? AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC",
      g.s.c,
      entityType,
      entityId,
      current ?? "",
    )
    .map((f) => shown(g, f.file_id))
    .filter(Boolean);
  return { [name]: current ? shown(g, current) : null, earlierFiles: earlier };
}
export const photosShown = (g, ids) => ids.map((id) => shown(g, id)).filter(Boolean);
// A photo as it is printed, or null where this person may not open it.
export function photoBytes(g, id) {
  const f = shown(g, id);
  if (!f?.preview) return null;
  const { bytes } = files(g.deps).download(
    g.actor,
    id,
    Object.fromEntries(new URL(f.preview, "http://erp").searchParams),
  );
  return new Uint8Array(bytes);
}
