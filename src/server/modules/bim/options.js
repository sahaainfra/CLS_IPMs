// The options of BIM. They hold for the company; the projects that use BIM are
// one of them. A changed value keeps who, when and why.
import {
  bimFlag as flag,
  bimOptions,
  bimSettings,
} from "../../../shared/bim.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { atomic, store } from "../updates/store.js";
const table = "bim_options",
  register = new Map(bimOptions.map((o) => [o.key, o]));
const saved = (s, key) =>
  s.one(
    "SELECT * FROM bim_options WHERE company_id=? AND key=? AND project_id IS NULL AND deleted_at IS NULL",
    s.c,
    key,
  );
export function optionOf(s, key) {
  const row = saved(s, key);
  return row ? JSON.parse(row.value) : register.get(key).standard;
}
// For the menu: a person sees the BIM pages when one of the projects uses BIM.
export const bimProjects = (deps, actor) =>
  optionOf(store(deps, actor), "bim.enabled_projects");
function settingsScope(deps, actor) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  check(can(actor, bimSettings), 403, "BIM settings access denied");
  return store(deps, actor);
}
const projectsOf = (s) =>
  s.all(
    "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
  );
function describe(s, option) {
  const row = saved(s, option.key);
  return {
    ...option,
    value: row ? JSON.parse(row.value) : option.standard,
    changed: row
      ? {
          by:
            s.one(
              "SELECT name FROM iam_users WHERE company_id=? AND id=?",
              s.c,
              row.updated_by,
            )?.name ?? "",
          at: row.updated_at,
          reason: row.reason,
        }
      : null,
  };
}
const settings = (s) => ({
  projects: projectsOf(s),
  options: bimOptions.map((o) => describe(s, o)),
});
const getSettings = (deps, r) => settings(settingsScope(deps, r.actor));
const accepted = {
  SWITCH: (v) => typeof v === "boolean",
  MB: (v) => Number.isSafeInteger(v) && v >= 1 && v <= 2000,
  MEMORY: (v) => Number.isSafeInteger(v) && v >= 512 && v <= 16384,
  MINUTES: (v) => Number.isSafeInteger(v) && v >= 1 && v <= 240,
  NAMES: (v) =>
    Array.isArray(v) &&
    v.length <= 40 &&
    new Set(v).size === v.length &&
    v.every((x) => typeof x === "string" && x === x.trim() && x.length > 0 && x.length <= 80),
  PROJECTS: (v, s) => {
    const known = projectsOf(s).map((p) => p.code);
    return (
      Array.isArray(v) &&
      new Set(v).size === v.length &&
      v.every((code) => known.includes(code))
    );
  },
};
export function putSettings(deps, r) {
  const s = settingsScope(deps, r.actor),
    option = register.get(r.body?.key),
    reason = String(r.body?.reason ?? "").trim();
  check(option, 422, "Choose an option");
  check(accepted[option.unit](r.body.value, s), 422, "Check the value");
  check(reason.length >= 5 && reason.length <= 300, 422, "Give a reason");
  const value = JSON.stringify(
    option.unit === "PROJECTS" ? r.body.value.toSorted() : r.body.value,
  );
  return atomic(deps.db, () => {
    const old = saved(s, option.key);
    check(
      (old?.value ?? JSON.stringify(option.standard)) !== value,
      422,
      "The value is the same as before",
    );
    s.save(table, { key: option.key, project_id: null, value, reason }, old);
    return settings(s);
  });
}
export const routes = [
  ["get", "/bim/settings", bimSettings, getSettings],
  ["put", "/bim/settings", bimSettings, putSettings],
];
