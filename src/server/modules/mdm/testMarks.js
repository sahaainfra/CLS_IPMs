import { check } from "../eng/validators.js";
import { recordChange } from "../hr/repository.js";
// Whether a material needs a test before use: the mark of its category, or its
// own. Cement and steel need one unless the Quality Manager says otherwise.
export const testedCodes = ["CEM", "STL"];
export const markOf = (v) => (v === null || v === undefined ? null : !!v);
// The mark of a category is not part of its approved revision, so its version
// stays: a revision that waits for approval is not refused because of it.
export function markCategory(deps, s, actor, row, needs) {
  const { changes } = deps.db
    .prepare(
      "UPDATE mdm_catalog SET needs_test=? WHERE company_id=? AND id=? AND version=?",
    )
    .run(needs === null ? null : +needs, s.c, row.id, row.version);
  check(changes, 409, "Record changed");
  recordChange(deps.db, actor, "mdm_catalog", row.id, row);
}
export const markItem = (s, itemId, needs) =>
  s.save(
    "mdm_item_profiles",
    { needs_test: needs === null ? null : +needs },
    s.find("mdm_item_profiles", itemId),
  );
// A changed category is a new row. It keeps the mark of the row before it.
export const markOnApproval = (code, before) =>
  before?.needs_test ?? (testedCodes.includes(code) ? 1 : null);
