import { booksFlag, ledgerView } from "../../../../shared/finBooks.js";
import { can } from "../../../platform/authz/index.js";
import { projectRows } from "../../proj/index.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { today } from "../../updates/store.js";
import { finScope } from "../access.js";
/** What a person sees of the books: the projects with the right, and the lines of
 * the company itself (they carry no project) with the right in the whole
 * company. `asked` is the project that the page is set to. */
export function bookScope(deps, a, projectId, right = ledgerView) {
  const s = finScope(deps, a, right, booksFlag),
    projects = projectRows(deps.db, s.c, (code) =>
      can(a, right, { projectId: code }),
    ),
    asked = projectId && projectId !== "all" ? String(projectId) : null;
  check(
    !asked || projects.some((p) => p.code === asked),
    403,
    "Project access denied",
  );
  return {
    deps,
    actor: a,
    s,
    asked,
    projects,
    codes: asked ? [asked] : projects.map((p) => p.code),
    company: !asked && can(a, right, { projectId: null }),
  };
}
/** The first and the last day of a page. */
export function days(deps, q, start) {
  const to = q.to || today(deps),
    from = q.from || start(to);
  check(
    date(from) && date(to) && from <= to,
    422,
    "Choose the first and the last day",
  );
  return { from, to };
}
/** The rows of `alias` that the person sees, as SQL with its two values. */
export const seen = (g, alias) => ({
  sql: `(${alias}.project_id IN (SELECT value FROM json_each(?)) OR (${alias}.project_id IS NULL AND ?))`,
  values: [JSON.stringify(g.codes), Number(g.company)],
});
