// What every part of Shuttering shares: the scope of a call, the options, the
// numbers and how a place, an item and a partner are found.
import { can } from "../../platform/authz/index.js";
import {
  masterEdit,
  settingsEdit,
  shutFlag as flag,
  shutMoney,
  shutMoveCreate,
  shutOptions,
  shutView,
} from "../../../shared/shuttering.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { everywhere, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
const denied = "Shuttering access denied";
const open = (deps, actor) => {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
};
// One project and one right for every write.
export function shutScope(deps, actor, projectId, right) {
  open(deps, actor);
  check(valid(projectId) && projectId !== "all", 422, "Choose one project");
  check(can(actor, right, { projectId }), 403, denied);
  const s = store(deps, actor);
  check(
    s.one(
      "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      projectId,
    ),
    403,
    denied,
  );
  return { deps, actor, s, projectId, day: today(deps) };
}
// The projects of a list: the one that is asked for, or all that are allowed.
export function shutProjects(deps, actor, asked = "all", right = shutView) {
  open(deps, actor);
  const s = store(deps, actor),
    projects = s
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .filter((p) => can(actor, right, { projectId: p.code })),
    chosen =
      !asked || asked === "all"
        ? projects
        : projects.filter((p) => p.code === asked);
  check(chosen.length, 403, denied);
  return {
    deps,
    actor,
    s,
    day: today(deps),
    projects,
    chosen,
    codes: chosen.map((p) => p.code),
  };
}
// A record of one table, in the scope of its own project. One of a project that
// this person may not open answers like one that is not there.
export function recordScope(deps, actor, table, id, right = shutView) {
  open(deps, actor);
  const row = store(deps, actor).find(table, String(id ?? ""));
  check(
    row && can(actor, shutView, { projectId: row.project_id }),
    404,
    "Record not found",
  );
  return { ...shutScope(deps, actor, row.project_id, right), row };
}
export const may = (actor, right, projectId) =>
  can(actor, right, { projectId });
// Cost, rates and values: with the right of the Stores ledger in the project.
export const seesMoney = (actor, projectId) =>
  may(actor, shutMoney, projectId) || may(actor, masterEdit, projectId);
export const inList = (codes) => codes.map(() => "?").join();
const moveSeries = {
  series: "SHUT_MOVE",
  prefix: "SHM",
  createPermission: shutMoveCreate,
};
export function nextNumber(g, requestKey, numbers = moveSeries) {
  ensureSeries(g.deps.db, { companyId: g.s.c, ...numbers });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    projectId: g.projectId,
    actor: g.actor,
    series: numbers.series,
    requestKey,
    at: new Date(instant(g.deps)),
  });
}
export const codeOf = (v) => {
  const code = String(v ?? "")
    .trim()
    .toUpperCase();
  check(/^[A-Z0-9][A-Z0-9 ./×-]{0,39}$/.test(code), 422, "Check the code");
  return code;
};
export const pageOf = ({ page = "1", size: asked = 50 } = {}) => {
  const n = Number(page),
    size = Number(asked);
  // Only a report of the server, which gives a number, reads more than 500.
  check(
    Number.isSafeInteger(size) && size > 0 && (typeof asked === "number" || size <= 500),
    422,
    "Check the page",
  );
  check(Number.isSafeInteger(n) && n > 0 && n < 1e6, 422, "Check the page");
  return { page: n, size, skip: (n - 1) * size };
};
export const likeOf = (q = "") => {
  check(typeof q === "string" && q.length <= 80, 422, "Shorten the search");
  return "%" + q.trim().replace(/[%_\\]/g, "\\$&") + "%";
};
// ---------- options ----------
const rowsOf = (s, key) =>
  s.all(
    "SELECT * FROM shut_options WHERE company_id=? AND key=? AND deleted_at IS NULL",
    s.c,
    key,
  );
const pick = (rows, projectId, option) => {
  const row =
    rows.find((r) => r.project_id === projectId) ??
    rows.find((r) => !r.project_id);
  return row ? !!row.value : option.standard;
};
const optionBy = (key) => shutOptions.find((o) => o.key === key);
// The value in force: the project's own, else the company's, else the first one.
export const optionOf = (s, projectId, key) =>
  pick(rowsOf(s, key), projectId, optionBy(key));
export const hireOn = (s, projectId) =>
  optionOf(s, projectId, "shut.opt.hire_bill_check");
export const costOn = (s, projectId) =>
  optionOf(s, projectId, "shut.opt.own_cost");
const told = (s, row) =>
  row
    ? {
        changedBy: s.person(row.updated_by)?.name ?? "",
        changedAt: row.updated_at,
        reason: row.reason,
      }
    : {};
export function getSettings(deps, { actor, query }) {
  const { s, chosen } = shutProjects(deps, actor, query?.projectId);
  return {
    canChangeCompany: everywhere(s, actor, settingsEdit),
    projects: chosen.map((p) => ({
      ...p,
      canChange: may(actor, settingsEdit, p.code),
    })),
    options: shutOptions.map((o) => {
      const rows = rowsOf(s, o.key),
        company = rows.find((r) => !r.project_id);
      return {
        key: o.key,
        label: o.label,
        help: o.help,
        company: { value: pick(rows, null, o), ...told(s, company) },
        projects: chosen.map((p) => {
          const own = rows.find((r) => r.project_id === p.code);
          return {
            projectId: p.code,
            own: own ? !!own.value : null,
            value: pick(rows, p.code, o),
            ...told(s, own),
          };
        }),
      };
    }),
  };
}
// Changes one value of the company or of one project. A project that gives up
// its own value (null) follows the company again.
export function putSettings(deps, { actor, body: b }) {
  const option = optionBy(b?.key),
    projectId = b?.projectId || null;
  check(option, 422, "Choose an option");
  const { s } = projectId
    ? shutScope(deps, actor, projectId, settingsEdit)
    : shutProjects(deps, actor, "all", settingsEdit);
  check(
    projectId || everywhere(s, actor, settingsEdit),
    403,
    "Company access needed",
  );
  const reason = textOf(b.reason, "Give a reason", { needed: true, most: 300 });
  check(reason.length >= 5, 422, "Give a reason");
  check(
    typeof b.value === "boolean" || (b.value === null && projectId),
    422,
    "Check the value",
  );
  return atomic(deps.db, () => {
    const old = rowsOf(s, option.key).find(
      (r) => (r.project_id ?? null) === projectId,
    );
    check(
      b.value === null ? old : !old || !!old.value !== b.value,
      422,
      "The value is the same as before",
    );
    s.save(
      "shut_options",
      b.value === null
        ? { deleted_at: instant(deps), reason }
        : { key: option.key, project_id: projectId, value: +b.value, reason },
      old,
    );
    return getSettings(deps, { actor, query: {} });
  });
}
export const routes = [
  ["get", "/shut/settings", shutView, getSettings],
  ["put", "/shut/settings", settingsEdit, putSettings],
];
