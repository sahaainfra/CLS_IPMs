import { alertsFlag, departments, systemSender } from "../../../shared/approvalAlerts.js";
import { can, identity } from "../../platform/authz/index.js";
import {
  alertReader,
  headsGroup,
  isMuted,
} from "../../platform/notify/approval-alerts/cards.js";
import { demoProjects } from "../core/demo.js";
import { permissions } from "../core/files/access.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { chatAccess, peopleWithRoles, projectMembers } from "./access.js";
// The groups of the chat. A project and a department have one group each, and their
// people are read from the rights and roles of the day, so nobody stays in a group
// after leaving. A custom group has its own list, and a person has one private
// thread with the system for the kinds of papers that the person follows.
const table = "msg_conversations";
const live = "company_id=? AND deleted_at IS NULL";
export const projectGroup = (s, projectId) =>
  s.one(`SELECT * FROM ${table} WHERE ${live} AND kind='PROJECT' AND project_id=?`, s.c, projectId) ??
  s.find(table, s.save(table, { kind: "PROJECT", project_id: projectId }));
export const departmentGroup = (s, department) =>
  s.one(`SELECT * FROM ${table} WHERE ${live} AND kind='DEPARTMENT' AND department=?`, s.c, department) ??
  s.find(table, s.save(table, { kind: "DEPARTMENT", department }));
export const personalGroup = (s, userId) =>
  s.one(`SELECT * FROM ${table} WHERE ${live} AND kind='PERSONAL' AND owner_id=?`, s.c, userId) ??
  s.find(table, s.save(table, { kind: "PERSONAL", owner_id: userId }));
// Partners of a client have the portal only. They are in no group of the app.
const inApp = (u) => can(u, "ui.home.view");
/** The people of a group, by name. */
export function membersOf(s, c) {
  const { db } = s.deps;
  if (c.kind === "PROJECT") return projectMembers(db, s.c, c.project_id);
  const all = peopleWithRoles(db, s.c).filter(inApp);
  if (c.kind === "PERSONAL") return all.filter((u) => u.userId === c.owner_id);
  if (c.kind === "DEPARTMENT")
    return all.filter((u) =>
      u.roles.some((r) => departments[c.department].roles.includes(r.code)),
    );
  const named = new Set(
    s
      .all(
        "SELECT user_id FROM msg_members WHERE company_id=? AND conversation_id=? AND deleted_at IS NULL",
        s.c,
        c.id,
      )
      .map((m) => m.user_id),
  );
  return all.filter((u) => named.has(u.userId));
}
/** May this person read the group? A group of a project follows the chat of the project. */
export function mayOpen(deps, a, c) {
  if (c.company_id !== a.companyId || c.deleted_at || !inApp(a)) return false;
  if (c.kind === "PROJECT")
    try {
      chatAccess(deps, a, c.project_id);
      permissions(deps).authorize(a, "core.file.view", c.project_id);
      return true;
    } catch (e) {
      if (![403, 404, 422].includes(e.status)) throw e;
      return false;
    }
  if (c.kind === "PERSONAL") return c.owner_id === a.userId;
  if (c.kind === "DEPARTMENT")
    return a.roles.some((r) => departments[c.department].roles.includes(r.code));
  return (
    c.kind === "CUSTOM" &&
    !!deps.db
      .prepare(
        "SELECT 1 FROM msg_members WHERE company_id=? AND conversation_id=? AND user_id=? AND deleted_at IS NULL",
      )
      .get(a.companyId, c.id, a.userId)
  );
}
const on = (deps, a) => {
  check(a?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, "ff.ui.p0307", deps.config.mode, a.companyId),
    404,
    "Chat disabled",
  );
  check(can(a, "ui.home.view"), 403, "Chat access denied");
  return store(deps, a);
};
export const muteOf = (s, groupId, userId) =>
  s.one(
    "SELECT * FROM ntf_approval_mutes WHERE company_id=? AND conversation_id=? AND user_id=? AND deleted_at IS NULL",
    s.c,
    groupId,
    userId,
  );
const headsKeep = (s) =>
  s.one("SELECT heads_keep FROM ntf_approval_settings WHERE company_id=? AND deleted_at IS NULL", s.c)
    ?.heads_keep !== 0;
/** A group as the page names it. */
export const groupView = (s, c) => ({
  id: c.id,
  kind: c.kind,
  title: c.title ?? departments[c.department]?.label ?? null,
  project: c.project_id,
  projectName: c.project_id
    ? (s.one("SELECT name FROM proj_projects WHERE company_id=? AND code=?", s.c, c.project_id)?.name ?? null)
    : null,
});
const withAlerts = (deps, s, a, c) => {
  if (!isEnabled(deps.db, alertsFlag, deps.config.mode, a.companyId)) return null;
  const mute = muteOf(s, c.id, a.userId);
  return {
    mode: mute?.mode ?? "ON",
    belowPaise: mute?.below_paise ?? null,
    // The head of a group keeps the confidential cards, also when the rest is off.
    keepsConfidential: headsKeep(s) && headsGroup(a, c),
  };
};
/** The groups of this person: the projects first, then the departments. */
export function listGroups(deps, a) {
  const s = on(deps, a),
    projects = (deps.listProjects ? deps.listProjects(a) : demoProjects(deps, a)).map((p) => p.code);
  const order = ["PROJECT", "DEPARTMENT", "CUSTOM", "PERSONAL"],
    codes = Object.keys(departments);
  return s
    .all(`SELECT * FROM ${table} WHERE ${live} AND kind<>'RECORD'`, s.c)
    .filter((c) => (c.kind !== "PROJECT" || projects.includes(c.project_id)) && mayOpen(deps, a, c))
    .sort(
      (x, y) =>
        order.indexOf(x.kind) - order.indexOf(y.kind) ||
        codes.indexOf(x.department) - codes.indexOf(y.department) ||
        (x.title ?? x.project_id ?? "").localeCompare(y.title ?? y.project_id ?? ""),
    )
    .map((c) => ({ ...groupView(s, c), alerts: withAlerts(deps, s, a, c) }));
}
/** The group of this id, for a person who is in it. Nobody else learns that it exists. */
export function openGroup(deps, a, id) {
  const s = on(deps, a),
    c = s.find(table, String(id));
  check(c && mayOpen(deps, a, c), 404, "Group not found");
  return { s, c };
}
const size = 30;
/** The messages of a group, newest last. Every card is read with the rights of the
 * person who looks. `before` is the id of the oldest message on the screen. */
export function readGroup(deps, a, id, q = {}) {
  const { s, c } = openGroup(deps, a, id),
    last = q.before ? s.find("msg_messages", String(q.before)) : null;
  check(!q.before || last?.conversation_id === c.id, 422, "Invalid message");
  const rows = s.all(
      `SELECT * FROM msg_messages WHERE ${live} AND conversation_id=? AND (created_at,id)<(?,?) ORDER BY created_at DESC,id DESC LIMIT ?`,
      s.c,
      c.id,
      last?.created_at ?? "~",
      last?.id ?? "",
      size + 1,
    ),
    more = rows.length > size,
    page = rows.slice(0, size).reverse(),
    members = membersOf(s, c);
  return {
    group: {
      ...groupView(s, c),
      members: members.length,
      names: members.slice(0, 2).map((u) => u.name),
      alerts: withAlerts(deps, s, a, c),
    },
    messages: messagesOf(deps, a, s, c, page),
    // Older messages start before this one.
    before: more ? page[0].id : null,
  };
}
function messagesOf(deps, a, s, c, rows) {
  const reader = alertReader(deps, a),
    mute = muteOf(s, c.id, a.userId),
    keep = headsKeep(s),
    posts = Map.groupBy(
      s.all(
        `SELECT * FROM ntf_approval_posts WHERE ${live} AND message_id IN (SELECT value FROM json_each(?)) ORDER BY acted_at,created_at,id`,
        s.c,
        JSON.stringify(rows.map((m) => m.id)),
      ),
      (p) => p.message_id,
    ),
    senders = new Map();
  const senderOf = (id) => {
    if (!senders.has(id)) senders.set(id, s.find("iam_users", id)?.name ?? "");
    return senders.get(id);
  };
  return rows.flatMap((m) => {
    const base = { id: m.id, kind: m.kind, createdAt: m.created_at };
    if (m.kind === "TEXT")
      return [{ ...base, mine: m.created_by === a.userId, sender: senderOf(m.created_by), text: m.body }];
    const cards = (posts.get(m.id) ?? [])
      .filter((p) => !isMuted(a, mute, p, c, reader.events.get(p.doc_type), keep))
      .map(reader.face);
    return cards.length ? [{ ...base, mine: false, sender: systemSender, cards }] : [];
  });
}
/** A person as the rights see it, by the id. */
export const personOf = (s, id) => {
  const u = s.find("iam_users", id);
  return u ? identity(s.deps.db, u) : null;
};
