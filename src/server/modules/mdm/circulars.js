import { randomUUID } from "node:crypto";
import { rateDraft, rateView } from "../../../shared/rateSchedules.js";
import { can } from "../../platform/authz/index.js";
import { filedUnder } from "../../platform/workflow/companyPapers.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { rateGate } from "./rates.js";
// The circular of the authority behind a correction slip or a cost index: a
// photo or a PDF, kept with its paper.
const drafts = ["DRAFT", "RETURNED"];
export const isDraft = (row) => drafts.includes(row.state);
export function keepCircular(deps, a, table, id, fileId) {
  if (!fileId) return;
  const s = store(deps, a),
    row = valid(fileId) && s.find("core_files", fileId);
  check(
    row && /^(image\/|application\/pdf$)/.test(row.mime),
    422,
    "Choose a photo or a PDF of the circular",
  );
  if (
    s.one(
      "SELECT 1 FROM core_record_files WHERE company_id=? AND entity_type=? AND entity_id=? AND file_id=? AND deleted_at IS NULL",
      s.c,
      table,
      id,
      fileId,
    )
  )
    return;
  files(deps).attach(
    a,
    { entityType: table, entityId: id, kind: "circular", fileId },
    randomUUID(),
  );
}
// A draft is changed by its maker only, as they last saw it.
export function draftOf(s, table, b, missing) {
  if (!b.id) return null;
  const row = valid(b.id) && s.find(table, b.id);
  check(row, 404, missing);
  check(row.created_by === s.me, 403, "Only the maker can do this");
  check(isDraft(row), 409, "Only a draft can be changed");
  check(b.version === row.version, 409, "Record changed");
  return row;
}
export const optional = (v, most = 200) => {
  check(
    v == null || (typeof v === "string" && v.trim().length <= most),
    422,
    "Check the note",
  );
  return v?.trim() || null;
};
export const circularFiles = (deps) =>
  Object.fromEntries(
    ["ra_sor_corrections", "ra_cost_indexes"].map((table) => [
      table,
      (a, id) => {
        const s = store(deps, a),
          row = s.find(table, id);
        if (!row) return null;
        return {
          projectId: row.project_id ?? filedUnder(s),
          canView: rateGate(deps, a.companyId) && can(a, rateView),
          canAttach:
            row.created_by === a.userId && isDraft(row) && can(a, rateDraft),
          canRemove: false,
        };
      },
    ]),
  );
