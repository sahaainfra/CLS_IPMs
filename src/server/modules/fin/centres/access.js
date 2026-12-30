import {
  centresFlag,
  centresView,
  headOfficeView,
  monthDays,
} from "../../../../shared/finCentres.js";
import { can } from "../../../platform/authz/index.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { today } from "../../updates/store.js";
import { finScope } from "../access.js";
/** The projects whose centres a person sees, and whether the head office too. */
export function centreScope(deps, a, right = centresView) {
  const s = finScope(deps, a, right, centresFlag),
    projects = s
      .all(
        "SELECT * FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .filter((p) => can(a, right, { projectId: p.code }));
  check(projects.length, 403, "Finance access denied");
  return { deps, actor: a, s, projects, office: can(a, headOfficeView) };
}
export function chosenProjects(g, asked) {
  if (!asked || asked === "all") return g.projects;
  const one = g.projects.filter((p) => p.code === asked);
  check(one.length, 403, "Project access denied");
  return one;
}
/** The days of a report: two days, or the month that is asked, or this month. */
export function period(deps, q = {}) {
  const [first, last] =
    q.from || q.to
      ? [q.from, q.to]
      : monthDays(q.month && date(q.month + "-01") ? q.month : today(deps).slice(0, 7));
  check(
    (!q.month || date(q.month + "-01")) &&
      date(first) &&
      date(last) &&
      first <= last,
    422,
    "Choose the first and the last day",
  );
  return { from: first, to: last };
}
