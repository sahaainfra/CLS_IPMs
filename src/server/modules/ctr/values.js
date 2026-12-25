import { subOptions, subSettings } from "../../../shared/subcontracts.js";
const standards = new Map(
  [...subOptions, ...subSettings].map((r) => [r.key, r.standard]),
);
// The saved values of one key: the company's, and the project's when it has its
// own.
export const savedOf = (s, projectId, key) =>
  s.all(
    "SELECT * FROM ctr_options WHERE company_id=? AND key=? AND (project_id IS NULL OR project_id=?) AND deleted_at IS NULL ORDER BY project_id IS NULL",
    s.c,
    key,
    projectId ?? "",
  );
// The value in force: the project's own, else the company's, else the first
// value of the register.
export function settingOf(s, projectId, key) {
  const [row] = savedOf(s, projectId, key);
  return row ? JSON.parse(row.value) : standards.get(key);
}
export const ctrOption = (s, projectId, key) =>
  Boolean(settingOf(s, projectId, key));
