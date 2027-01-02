// The additions of Quality stand behind one flag, and each behind its own option of the
// project. Where one is off there is no page, no alert and no report of it.
import { additionFlag } from "../../../shared/qa.js";
import { additionPages } from "../../../shared/qaAdditions.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { optionOf } from "./options.js";
import { qaProjects } from "./service.js";
/** The value of the option, or null where it is switched off. g: deps, s, projectId. */
export function addition(g, key) {
  if (!isEnabled(g.deps.db, additionFlag, g.deps.config.mode, g.s.c)) return null;
  const value = optionOf(g.s, g.projectId, key);
  return (value?.on ?? value) ? value : null;
}
export function needed(g, key) {
  const value = addition(g, key);
  check(value, 404, "Page unavailable");
  return value;
}
// The projects of a page where its option is on.
export function projectsWith(deps, actor, asked, right, key) {
  const s = store(deps, actor),
    rows = qaProjects(deps, actor, asked, right, additionFlag).filter((p) =>
      addition({ deps, s, projectId: p.code }, key),
    );
  check(rows.length, 404, "Page unavailable");
  return rows;
}
// The menu: whether a page of an addition is on in any project of this person.
export const additionKept = (deps, actor, path, permission, projects) =>
  !additionPages[path] ||
  projects.some(
    (p) =>
      can(actor, permission, { projectId: p.code }) &&
      addition({ deps, s: store(deps, actor), projectId: p.code }, additionPages[path]),
  );
