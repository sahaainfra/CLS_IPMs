// The shared table of the price indices (ctr.pv.indices): one value for each index and
// month of a project, entered once with its source and checked by another person. The
// subcontractors' price variation and the client's statement (ERP-136) read this one.
import { check, valid } from "../eng/validators.js";
import { instant } from "../updates/store.js";
import { whole } from "./workBudget.js";
export const validMonth = (m) => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export const indicesOf = (g) =>
  g.s.all(
    "SELECT id,name,month,value_milli valueMilli,source,source_file_id sourceFileId,created_by enteredBy,checked_at checkedAt FROM ctr_pv_indices WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY month,name",
    g.s.c,
    g.projectId,
  );
export function checkIndex(g, id) {
  const v = g.s.find("ctr_pv_indices", String(id ?? ""));
  check(
    v?.project_id === g.projectId && !v.checked_at && v.created_by !== g.s.me,
    409,
    "Choose an unchecked index entered by another person",
  );
  g.s.save("ctr_pv_indices", { checked_at: instant(g.deps), checked_by: g.s.me }, v);
}
export function enterIndex(g, b, file = null) {
  check(valid(b?.name) && validMonth(b.month) && valid(b.source), 422, "Enter the index, month and source document");
  const name = b.name.trim(),
    prev = g.s.one("SELECT * FROM ctr_pv_indices WHERE company_id=? AND project_id=? AND name=? AND month=?", g.s.c, g.projectId, name, b.month);
  check(!prev?.checked_at, 409, "Index already checked");
  return g.s.save(
    "ctr_pv_indices",
    {
      project_id: g.projectId,
      name,
      month: b.month,
      source: b.source.trim(),
      value_milli: whole(b.valueMilli, Number.MAX_SAFE_INTEGER, 1),
      ...(file && { source_file_id: file }),
      // A corrected value counts as entered by the person who corrects it.
      ...(prev && { created_by: g.s.me }),
    },
    prev,
  );
}
