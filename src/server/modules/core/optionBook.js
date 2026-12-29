// The options of a module: one value for the company, and an own value for a
// project that differs. A changed value keeps who, when and why. A change that is
// refused is written to the audit too. The module says which options it has and
// in which table their values are; Site work and Quality use it.
import { fits } from "../../../shared/optionKinds.js";
import { writeAudit } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { everywhere } from "../engg/service.js";
import { atomic, instant, store } from "../updates/store.js";
// table     where the values are
// options   the list: key, unit or parts, standard, and page when a page uses it
// right     who changes a value: of a project, or of every project for the company
// flag      the flag of the settings page
// built     whether the page of an option is there
// denied    the words of a refusal
// scope     (deps, actor, projectId, right, flag): one project of this person
// projects  (deps, actor, asked, right, flag): the projects of this person
export function optionBook({
  table,
  options,
  right,
  flag,
  built,
  denied,
  scope,
  projects: allowed,
}) {
  const register = new Map(options.map((o) => [o.key, o]));
  const savedRows = (s) =>
    s.all(
      `SELECT * FROM ${table} WHERE company_id=? AND deleted_at IS NULL`,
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
  const optionOf = (s, projectId, key) =>
    pick(
      s.all(
        `SELECT * FROM ${table} WHERE company_id=? AND key=? AND deleted_at IS NULL`,
        s.c,
        key,
      ),
      projectId,
      key,
    );
  const told = (s, row) =>
    row && {
      changedBy: s.find("iam_users", row.updated_by)?.name ?? "",
      changedAt: row.updated_at,
      reason: row.reason,
    };
  // What the page needs of an option: its value everywhere. The rule and the
  // words of an option are functions and stay in the shared list.
  function describe(s, rows, projects, { page, ...option }) {
    const own = rows.filter((r) => r.key === option.key),
      company = own.find((r) => !r.project_id);
    return {
      ...option,
      waits: !!page && !built(page),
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
      company = s
        .all(
          `SELECT rowid AS row,after_json FROM core_audit WHERE company_id=? AND entity=?
             AND json_extract(after_json,'$.project_id') IS NULL AND json_extract(after_json,'$.event') IS NULL ORDER BY rowid DESC`,
          s.c,
          table,
        )
        .map((r) => ({ row: r.row, now: JSON.parse(r.after_json) })),
      then = (key, row) => {
        const last = company.find((c) => c.row < row && c.now.key === key);
        return (last && saved(last.now)) ?? register.get(key)?.standard;
      };
    return s
      .all(
        `SELECT a.rowid AS row,a.id,a.before_json,a.after_json,a.created_at,u.name FROM core_audit a LEFT JOIN iam_users u ON u.id=a.created_by AND u.company_id=a.company_id
         WHERE a.company_id=? AND a.entity=?
           AND (json_extract(a.after_json,'$.project_id') IS NULL OR json_extract(a.after_json,'$.project_id') IN (SELECT value FROM json_each(?)))
         ORDER BY a.rowid DESC LIMIT 50`,
        s.c,
        table,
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
      canChangeCompany: everywhere(s, actor, right),
      options: options.map((o) => describe(s, rows, projects, o)),
      changes: changes(s, projects),
    };
  }
  function getSettings(deps, r) {
    const projects = allowed(deps, r.actor, r.query?.projectId, right, flag);
    return settings(store(deps, r.actor), r.actor, projects);
  }
  // The error handler calls this after the save is undone, so the refusal stays.
  function refuse(deps, actor, projectId, option) {
    throw Object.assign(Error(denied), {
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
  function putSettings(deps, r) {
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
        denied,
      );
      if (!can(actor, right, { projectId }))
        refuse(deps, actor, projectId, option);
      scope(deps, actor, projectId, right, flag);
    } else {
      if (!everywhere(s, actor, right)) refuse(deps, actor, null, option);
      allowed(deps, actor, null, right, flag);
    }
    check(reason.length >= 5 && reason.length <= 300, 422, "Give a reason");
    check(follow || fits(option, body.value), 422, "Check the value");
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
      return settings(s, actor, allowed(deps, actor, null, right, flag));
    });
  }
  return { optionOf, getSettings, putSettings };
}
