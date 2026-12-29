// The options of Site work: one value for the company, and an own value for a
// project that differs. A changed value keeps who, when and why. A change that is
// refused is written to the audit too.
import {
  settingsEdit,
  siteFlag as flag,
  siteOptions,
} from "../../../shared/site.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { writeAudit } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { everywhere } from "../engg/service.js";
import { atomic, instant, store } from "../updates/store.js";
import { nameOf, siteProjects, siteScope } from "./service.js";
const table = "site_options",
  register = new Map(siteOptions.map((o) => [o.key, o]));
const savedRows = (s) =>
  s.all(
    "SELECT * FROM site_options WHERE company_id=? AND deleted_at IS NULL",
    s.c,
  );
function pick(rows, projectId, key) {
  const own = rows.filter((r) => r.key === key),
    row =
      (projectId && own.find((r) => r.project_id === projectId)) ??
      own.find((r) => !r.project_id);
  return row ? JSON.parse(row.value) : register.get(key).standard;
}
// The value in force for a project: its own, else the company's, else the first.
export const optionOf = (s, projectId, key) =>
  pick(
    s.all(
      "SELECT * FROM site_options WHERE company_id=? AND key=? AND deleted_at IS NULL",
      s.c,
      key,
    ),
    projectId,
    key,
  );
const told = (s, row) =>
  row && {
    changedBy: nameOf(s, row.updated_by) ?? "",
    changedAt: row.updated_at,
    reason: row.reason,
  };
function describe(s, rows, projects, { page, ...option }) {
  const own = rows.filter((r) => r.key === option.key),
    company = own.find((r) => !r.project_id);
  return {
    ...option,
    waits: !!page && !sitePageBuilt(page),
    company: {
      value: pick(rows, null, option.key),
      saved: !!company,
      ...told(s, company),
    },
    projects: projects.map((p) => {
      const mine = own.find((r) => r.project_id === p.code);
      return {
        projectId: p.code,
        own: mine ? JSON.parse(mine.value) : null,
        value: pick(rows, p.code, option.key),
        ...told(s, mine),
      };
    }),
  };
}
// The last changes, from the audit: the value before and after, and the reason.
// Where a project follows the company, the value of the company at that time
// stands beside it. A value of a project that this person may not open stays out.
function changes(s, projects) {
  const saved = (x) => (x && !x.deleted_at ? JSON.parse(x.value) : null),
    company = s.all(
      `SELECT rowid AS row,after_json FROM core_audit WHERE company_id=? AND entity='site_options'
         AND json_extract(after_json,'$.project_id') IS NULL AND json_extract(after_json,'$.event') IS NULL ORDER BY rowid DESC`,
      s.c,
    ).map((r) => ({ row: r.row, now: JSON.parse(r.after_json) })),
    then = (key, row) => {
      const last = company.find((c) => c.row < row && c.now.key === key);
      return (last && saved(last.now)) ?? register.get(key)?.standard;
    };
  return s
    .all(
      `SELECT a.rowid AS row,a.id,a.before_json,a.after_json,a.created_at,u.name FROM core_audit a LEFT JOIN iam_users u ON u.id=a.created_by AND u.company_id=a.company_id
       WHERE a.company_id=? AND a.entity='site_options'
         AND (json_extract(a.after_json,'$.project_id') IS NULL OR json_extract(a.after_json,'$.project_id') IN (SELECT value FROM json_each(?)))
       ORDER BY a.rowid DESC LIMIT 50`,
      s.c,
      JSON.stringify(projects.map((p) => p.code)),
    )
    .map((r) => {
      const old = JSON.parse(r.before_json),
        now = JSON.parse(r.after_json);
      return {
        id: r.id,
        key: now.key,
        projectId: now.project_id ?? null,
        refused: now.event === "refused",
        from: saved(old),
        to: now.event === "refused" ? null : saved(now),
        ...(now.project_id && { company: then(now.key, r.row) }),
        by: r.name ?? "",
        at: now.updated_at ?? r.created_at,
        reason: now.reason ?? "",
      };
    })
    .filter((r) => register.has(r.key));
}
function settings(s, actor, projects) {
  const rows = savedRows(s);
  return {
    projects: projects.map((p) => ({ ...p, canChange: true })),
    canChangeCompany: everywhere(s, actor, settingsEdit),
    options: siteOptions.map((o) => describe(s, rows, projects, o)),
    changes: changes(s, projects),
  };
}
export function getSettings(deps, r) {
  const projects = siteProjects(
    deps,
    r.actor,
    r.query?.projectId,
    settingsEdit,
    flag,
  );
  return settings(store(deps, r.actor), r.actor, projects);
}
const whole = (v, least, most) =>
  Number.isSafeInteger(v) && v >= least && v <= most;
const accepted = {
  SWITCH: (v) => typeof v === "boolean",
  PERCENT: (v) => whole(v, 0, 100),
  DAYS: (v) => whole(v, 0, 30),
  TIME: (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
};
// The error handler calls this after the save is undone, so the refusal stays.
function refuse(deps, actor, projectId, option) {
  throw Object.assign(Error("Site work access denied"), {
    status: 403,
    afterRollback: () =>
      writeAudit(
        deps.db,
        actor.companyId,
        table,
        option.key + ":" + (projectId ?? "company"),
        null,
        { event: "refused", key: option.key, project_id: projectId },
        actor.userId,
      ),
  });
}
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
  const s = store(deps, actor);
  if (projectId) {
    check(
      typeof projectId === "string" &&
        s.one(
          "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          projectId,
        ),
      403,
      "Site work access denied",
    );
    if (!can(actor, settingsEdit, { projectId }))
      refuse(deps, actor, projectId, option);
    siteScope(deps, actor, projectId, settingsEdit, flag);
  } else {
    if (!everywhere(s, actor, settingsEdit)) refuse(deps, actor, null, option);
    siteProjects(deps, actor, null, settingsEdit, flag);
  }
  check(reason.length >= 5 && reason.length <= 300, 422, "Give a reason");
  check(follow || accepted[option.unit](body.value), 422, "Check the value");
  check(!follow || projectId, 422, "The company needs a value");
  return atomic(deps.db, () => {
    const old = savedRows(s).find(
        (x) => x.key === option.key && (x.project_id ?? null) === projectId,
      ),
      value = follow ? null : JSON.stringify(body.value);
    check(!follow || old, 422, "This project already follows the company");
    check(
      follow || (old?.value ?? null) !== value,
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
    return settings(
      s,
      actor,
      siteProjects(deps, actor, null, settingsEdit, flag),
    );
  });
}
export const routes = [
  ["get", "/site/settings", settingsEdit, getSettings],
  ["put", "/site/settings", settingsEdit, putSettings],
];
