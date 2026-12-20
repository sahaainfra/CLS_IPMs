import { uiHome } from "./home.js";
import { readPunches, profile } from "../hr/punches.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
const sections = new Map();
export function registerMyDaySection(code, fn) {
  check(!sections.has(code) && typeof fn === "function");
  sections.set(code, fn);
  return () => sections.delete(code);
}
export const ist = (value) =>
  new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export function myDay(deps, actor, projectId = "all") {
  const enabled = (key) =>
    isEnabled(deps.db, key, deps.config.mode, actor.companyId);
  check(actor?.userId, 401, "Sign in required");
  check(enabled("ff.ui.p0311"), 404, "My Day disabled");
  const home = uiHome(deps)(actor, projectId || "all");
  const day = ist(home.asOf);
  const data = {
    day,
    name: actor.name,
    dueToday: home.work.filter(
      (r) =>
        !r.done && r.due && (r.due.length === 10 ? r.due : ist(r.due)) === day,
    ),
    visits: [],
    sections: [],
  };
  const sites = home.projects.filter(
    ({ code }) =>
      enabled("ff.hr.p0701") &&
      can(actor, "att.register.view", { projectId: code }) &&
      can(actor, "hr.attendance.manage", { projectId: code }) &&
      profile(deps.db, [actor.companyId, code], actor.userId),
  );
  if (sites.length)
    data.attendance = sites.map(
      ({ code }) =>
        readPunches(deps, actor, "punch", { projectId: code }).data.projects[0],
    );
  if (
    enabled("ff.core.files") &&
    home.projects.some(({ code }) =>
      can(actor, "core.file.view", { projectId: code }),
    )
  )
    data.photos = home.work.filter((r) => r.kind === "photo");
  for (const [code, fn] of sections)
    for (const project of home.projects) {
      const value = fn(deps, actor, project.code, day);
      if (
        value &&
        value.permission &&
        can(actor, value.permission, { projectId: project.code })
      )
        data.sections.push({ ...value, code, project: project.code });
    }
  return data;
}
