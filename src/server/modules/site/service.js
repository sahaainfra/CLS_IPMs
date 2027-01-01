// What every part of Site work shares: the scope of a call, the numbers, the
// limits of an entry that was saved without signal, and the checks of the work
// that an entry names.
import { can } from "../../platform/authz/index.js";
import {
  deskCreate,
  hindranceCreate,
  labourCreate,
  measureCreate,
  siteFlag,
} from "../../../shared/site.js";
import { dprCreate } from "../../../shared/siteDpr.js";
import { quantityCreate } from "../../../shared/siteDesk.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { dayOf } from "../engg/service.js";
import { instant, offset, store, today } from "../updates/store.js";
import { optionOf } from "./options.js";
const denied = "Site work access denied";
const on = (deps, actor, flag) =>
  isEnabled(deps.db, siteFlag, deps.config.mode, actor.companyId) &&
  isEnabled(deps.db, flag, deps.config.mode, actor.companyId);
// One project, one right and one flag for every call of the module.
export function siteScope(deps, actor, projectId, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  check(on(deps, actor, flag), 404, "Page unavailable");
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
// The projects of a page: the one that is asked for, or all that are allowed.
export function siteProjects(deps, actor, asked, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  check(on(deps, actor, flag), 404, "Page unavailable");
  const projects = store(deps, actor)
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      actor.companyId,
    )
    .filter(
      (p) =>
        can(actor, right, { projectId: p.code }) &&
        (!asked || asked === "all" || asked === p.code),
    );
  check(projects.length, 403, denied);
  return projects;
}
// A record of one table in the scope of its own project. A record of another
// company or project answers the same as one that is not there.
export function siteRecord(deps, actor, table, id, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  const row = store(deps, actor).find(table, String(id ?? ""));
  check(
    row && can(actor, right, { projectId: row.project_id }),
    404,
    "Record not found",
  );
  return { ...siteScope(deps, actor, row.project_id, right, flag), row };
}
export const may = (g, right) =>
  can(g.actor, right, { projectId: g.projectId });
export const nameOf = (s, id) =>
  id
    ? (s.one("SELECT name FROM iam_users WHERE company_id=? AND id=?", s.c, id)
        ?.name ?? null)
    : null;
export const hasRole = (person, code, projectId) =>
  person.roles.some(
    (r) => r.code === code && (!r.projectId || r.projectId === projectId),
  );
// ---------- numbers ----------
export const series = {
  WI: deskCreate,
  DLR: labourCreate,
  DMS: measureCreate,
  HND: hindranceCreate,
  EQS: quantityCreate,
  DPR: dprCreate,
};
export function nextNumber(g, prefix, requestKey) {
  ensureSeries(g.deps.db, {
    companyId: g.s.c,
    series: prefix,
    createPermission: series[prefix],
  });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    projectId: g.projectId,
    actor: g.actor,
    series: prefix,
    requestKey,
    at: new Date(instant(g.deps)),
  });
}
// ---------- an entry of the site ----------
// The day of a record: not a day to come, and not further back than the limit of
// the project. The limit is the same with signal and without.
export function entryDay(g, value) {
  const day = dayOf(value, "Check the date", { needed: true, latest: g.day }),
    days = optionOf(g.s, g.projectId, "site.offline_max_days");
  check(
    day >= offset(g.day, -days),
    422,
    `An entry may be ${days} days old at most`,
  );
  return day;
}
// What the phone says of an entry that it kept without signal: offline.madeAt is
// the time of the entry on the phone.
export function offlineFacts(g, offline) {
  if (offline === undefined || offline === null) return {};
  const at = Date.parse(offline.madeAt),
    now = Date.parse(instant(g.deps)),
    days = optionOf(g.s, g.projectId, "site.offline_max_days");
  check(
    typeof offline.madeAt === "string" &&
      Number.isFinite(at) &&
      at <= now + 300000,
    422,
    "Check the time of the entry",
  );
  check(
    at >= now - (days + 1) * 86400000,
    422,
    `An entry may be ${days} days old at most`,
  );
  // An entry that was made with signal and came at once did not wait anywhere.
  const waited = offline.direct !== true || now - at > 120000;
  return {
    entered_offline: Number(waited),
    made_at: new Date(at).toISOString(),
  };
}
// The record changed after the phone read it. The answer carries what stands on
// the server now and what was sent, for the person to pick.
export function sameVersion(row, sent, current) {
  if (row.version === sent.version) return;
  throw Object.assign(Error("This record changed. Compare both versions."), {
    status: 409,
    iamDetails: { conflict: { current: current(), sent } },
  });
}
// ---------- the work that an entry names ----------
const inProject = (g, table, column, value, message) => {
  if (!value) return null;
  const row = valid(value)
    ? g.s.one(
        `SELECT * FROM ${table} WHERE company_id=? AND project_id=? AND ${column}=? AND deleted_at IS NULL`,
        g.s.c,
        g.projectId,
        value,
      )
    : null;
  check(row, 422, message);
  return row;
};
export const siteOf = (g, id) =>
  inProject(g, "proj_sites", "id", id, "Choose a site of this project")?.id ??
  null;
export const wbsOf = (g, code) =>
  inProject(g, "proj_wbs", "code", code, "Check the WBS code")?.code ?? null;
export const activityOf = (g, id) =>
  inProject(g, "plan_activities", "id", id, "Check the activity");
export const orderOf = (g, id) => {
  const order = inProject(
    g,
    "ctr_work_orders",
    "id",
    id,
    "Check the work order",
  );
  check(
    !order || ["APPROVED", "ISSUED"].includes(order.state),
    422,
    "Choose an approved work order",
  );
  return order;
};
// An item of an approved work order, with its order.
export function orderItemOf(g, id) {
  const item = inProject(
    g,
    "ctr_work_order_items",
    "id",
    id,
    "Check the item of the work order",
  );
  return item && { item, order: orderOf(g, item.work_order_id) };
}
// A person who works on this project and holds the right.
export function personOf(g, id, right, message) {
  if (!id) return null;
  const person = valid(id) && g.s.person(id);
  check(person && can(person, right, { projectId: g.projectId }), 422, message);
  return person;
}
// A count, a quantity in thousandths or money in paise.
export function wholeOf(value, message, { needed = false, most = 1e12 } = {}) {
  if (value === undefined || value === null) {
    check(!needed, 422, message);
    return null;
  }
  check(
    Number.isSafeInteger(value) && value >= 0 && value <= most,
    422,
    message,
  );
  return value;
}
// The photos of an entry, as this person uploaded them for this project. `kept`
// are the photos that the record has already, from whoever took them.
export function photosOf(g, ids, kept = []) {
  check(
    ids === undefined ||
      (Array.isArray(ids) &&
        ids.length <= 20 &&
        ids.every(
          (id) =>
            kept.includes(id) ||
            (valid(id) &&
              g.s.one(
                "SELECT 1 FROM core_files WHERE company_id=? AND project_id=? AND id=? AND created_by=? AND mime LIKE 'image/%' AND deleted_at IS NULL",
                g.s.c,
                g.projectId,
                id,
                g.actor.userId,
              )),
        )),
    422,
    "Check the photos",
  );
  return [...new Set(ids ?? [])];
}
