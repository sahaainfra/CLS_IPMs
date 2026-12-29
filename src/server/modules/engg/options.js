// The options of the Drawings module: one value for the company, and an own
// value for a project that differs. A changed value keeps who, when and why.
import {
  dayParts,
  enggFlag as flag,
  enggOptions,
  homeView,
  settingsEdit,
} from "../../../shared/engg.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import { chosenProjects, enggScope, everywhere } from "./service.js";
const table = "engg_options",
  register = new Map(enggOptions.map((o) => [o.key, o]));
const savedRows = (s, key) =>
  s.all(
    "SELECT * FROM engg_options WHERE company_id=? AND key=? AND deleted_at IS NULL",
    s.c,
    key,
  );
function pick(s, projectId, key, rows) {
  const option = register.get(key),
    row =
      (projectId && rows.find((r) => r.project_id === projectId)) ??
      rows.find((r) => !r.project_id);
  if (row) return JSON.parse(row.value);
  if (option.needs && option.standard === true)
    return optionOf(s, projectId, option.needs);
  return option.standard;
}
// The value in force: the project's own, else the company's, else the first one.
export const optionOf = (s, projectId, key) =>
  pick(s, projectId, key, savedRows(s, key));
// Does one of these projects follow its design submittals? Asked by the menu.
export const followsSubmittals = (deps, actor, projects) =>
  projects.some((p) =>
    optionOf(store(deps, actor), p.code, "engg.opt.design_submittals"),
  );
const told = (s, row) =>
  row && {
    changedBy:
      s.one(
        "SELECT name FROM iam_users WHERE company_id=? AND id=?",
        s.c,
        row.updated_by,
      )?.name ?? "",
    changedAt: row.updated_at,
    reason: row.reason,
  };
function describe(s, projects, option) {
  const rows = savedRows(s, option.key),
    company = rows.find((r) => !r.project_id);
  return {
    key: option.key,
    label: option.label,
    help: option.help,
    unit: option.unit,
    needs: option.needs ?? null,
    standard: option.standard,
    company: {
      value: company ? JSON.parse(company.value) : pick(s, null, option.key, []),
      saved: !!company,
      ...told(s, company),
    },
    projects: projects.map((p) => {
      const own = rows.find((r) => r.project_id === p.code);
      return {
        projectId: p.code,
        own: own ? JSON.parse(own.value) : null,
        value: pick(s, p.code, option.key, rows),
        ...told(s, own),
      };
    }),
  };
}
export function getSettings(deps, r) {
  const { actor } = r,
    projects = chosenProjects(deps, actor, r.query?.projectId, homeView, flag),
    s = store(deps, actor);
  return {
    projects: projects.map((p) => ({
      ...p,
      canChange: can(actor, settingsEdit, { projectId: p.code }),
    })),
    canChangeCompany: everywhere(s, actor, settingsEdit),
    options: enggOptions.map((o) => describe(s, projects, o)),
  };
}
const whole = (v, least, most) =>
  Number.isSafeInteger(v) && v >= least && v <= most;
const daysOf = (parts) => (v) =>
  !!v &&
  typeof v === "object" &&
  Object.keys(v).length === Object.keys(parts).length &&
  Object.keys(parts).every((p) => whole(v[p], 1, 365));
const accepted = {
  SWITCH: (v) => typeof v === "boolean",
  HOURS: (v) => whole(v, 1, 720),
  ...Object.fromEntries(
    Object.entries(dayParts).map(([unit, parts]) => [unit, daysOf(parts)]),
  ),
};
// The keys of a value in one order, so that the same value is the same text.
const stored = (option, v) =>
  JSON.stringify(
    dayParts[option.unit]
      ? Object.fromEntries(Object.keys(dayParts[option.unit]).map((p) => [p, v[p]]))
      : v,
  );
// Changes one value of the company, or of one project. A project that gives up
// its own value (null) follows the company again.
export function putSettings(deps, r) {
  const { actor, body } = r,
    option = register.get(body?.key),
    projectId = body?.projectId || null,
    reason = String(body?.reason ?? "").trim(),
    follow = body?.value === null;
  check(actor?.userId, 401, "Sign in required");
  check(option, 422, "Choose an option");
  const s = projectId
    ? enggScope(deps, actor, projectId, settingsEdit, flag).s
    : store(deps, actor);
  if (!projectId) {
    // Answers the same 403 and 404 as a project does.
    chosenProjects(deps, actor, null, settingsEdit, flag);
    check(everywhere(s, actor, settingsEdit), 403, "Company access needed");
  }
  check(reason.length >= 5 && reason.length <= 300, 422, "Give a reason");
  check(follow || accepted[option.unit](body.value), 422, "Check the value");
  check(!follow || projectId, 422, "The company needs a value");
  return atomic(deps.db, () => {
    const old = savedRows(s, option.key).find(
        (x) => (x.project_id ?? null) === projectId,
      ),
      value = follow ? null : stored(option, body.value);
    check(!follow || old, 422, "This project already follows the company");
    check(
      follow || old?.value !== value,
      422,
      "The value is the same as before",
    );
    s.save(
      table,
      follow
        ? { deleted_at: instant(deps), reason }
        : { key: option.key, project_id: projectId, value, reason },
      old,
    );
    const projects = chosenProjects(deps, actor, null, homeView, flag);
    return describe(s, projects, option);
  });
}
export const routes = [
  ["get", "/engg/settings", homeView, getSettings],
  ["put", "/engg/settings", settingsEdit, putSettings],
];
