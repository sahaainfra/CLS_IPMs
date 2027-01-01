import {
  alertsAdmin,
  approvalView,
  closedGroups,
  departmentCodes,
  departments,
  modes,
  muteModes,
} from "../../../../shared/approvalAlerts.js";
import { documentOf } from "../../../modules/fin/documents.js";
import { check, valid } from "../../../modules/eng/validators.js";
import { date } from "../../../modules/hr/validators.js";
import { peopleWithRoles } from "../../../modules/msg/access.js";
import { groupView, muteOf, openGroup } from "../../../modules/msg/conversations.js";
import { atomic, instant, today } from "../../../modules/updates/store.js";
import { can } from "../../authz/index.js";
import { headsGroup } from "./cards.js";
import { alertScope } from "./detail.js";
import { mostTries, settingsOf } from "./queue.js";
// The settings of the alerts: which papers are told to which groups, how, and what
// was posted. A Director changes everything, the head of a department the papers of
// that department.
const holds = (a, codes) => a.roles.some((r) => codes.includes(r.code));
const director = (a) => holds(a, ["DIR"]);
const mayChange = (a, event) =>
  can(a, alertsAdmin) && (director(a) || holds(a, departments[event.department].heads));
const live = "company_id=? AND deleted_at IS NULL";
// What counts for every project is changed by a person who has the right in every one.
const everywhere = (s, a) =>
  s
    .all(`SELECT code FROM proj_projects WHERE ${live}`, s.c)
    .every((p) => can(a, alertsAdmin, { projectId: p.code }));
const routeView = (s, r) => ({
  project: r.project_id,
  kind: r.group_kind,
  group: r.department ?? r.conversation_id,
  title:
    departments[r.department]?.label ??
    (r.conversation_id ? (s.find("msg_conversations", r.conversation_id)?.title ?? null) : null),
  // A custom group that was closed gets nothing any more.
  closed: !!r.conversation_id && !s.find("msg_conversations", r.conversation_id),
  showAmount: !!r.show_amount,
  mode: r.mode,
  activeFrom: r.active_from,
});
/** Kinds of papers that somebody approves and that no group is told of. */
export function unrouted(deps, s, events, routes) {
  const last = new Map(
      s
        .all(
          "SELECT doc_type,count(*) n,max(approved_at) at FROM ntf_approval_alerts WHERE company_id=? AND deleted_at IS NULL GROUP BY doc_type",
          s.c,
        )
        .map((r) => [r.doc_type, r]),
    ),
    told = new Set(routes.map((r) => r.doc_type)),
    titles = new Map(events.map((e) => [e.doc_type, e.title]));
  return [...new Set([...Object.keys(deps.workflowResolvers ?? {}), ...last.keys(), ...titles.keys()])]
    .filter((type) => !told.has(type) && type !== "TEST_DOC" && type !== "TEST_REVISION")
    .sort()
    .map((type) => ({
      docType: type,
      title: titles.get(type) ?? documentOf(type)?.label ?? null,
      module: type.split(/[_.]/)[0].toLowerCase(),
      approved: last.get(type)?.n ?? 0,
      lastApproved: last.get(type)?.at ?? null,
    }));
}
export function readEvents(deps, a) {
  const { s } = alertScope(deps, a, alertsAdmin),
    settings = settingsOf(s),
    events = s.all(`SELECT * FROM ntf_approval_events WHERE ${live} ORDER BY step IS NULL,step,module,title,doc_type`, s.c),
    routes = s.all(`SELECT * FROM ntf_approval_routes WHERE ${live} ORDER BY project_id IS NOT NULL,project_id,group_kind='PROJECT' DESC,created_at,rowid`, s.c),
    log = new Map(
      s
        .all(
          "SELECT doc_type,max(posted_at) at,sum(state='FAILED') failed FROM ntf_approval_posts WHERE company_id=? AND deleted_at IS NULL GROUP BY doc_type",
          s.c,
        )
        .map((r) => [r.doc_type, r]),
    ),
    of = Map.groupBy(routes, (r) => r.doc_type);
  return {
    settings: settings && {
      phonePush: !!settings.phone_push,
      headsKeep: !!settings.heads_keep,
      eveningAt: settings.evening_at,
      openedAt: settings.opened_at,
    },
    mayChangeSettings: director(a) && everywhere(s, a),
    everyProject: everywhere(s, a),
    unrouted: unrouted(deps, s, events, routes),
    events: events.map((e) => ({
      docType: e.doc_type,
      title: e.title,
      module: e.module,
      step: e.step,
      department: e.department,
      finalAct: e.final_act,
      sensitivity: e.sensitivity,
      postRejected: !!e.post_rejected,
      reason: e.reason,
      version: e.version,
      mayChange: mayChange(a, e),
      routes: (of.get(e.doc_type) ?? []).map((r) => routeView(s, r)),
      lastPosted: log.get(e.doc_type)?.at ?? null,
      failed: log.get(e.doc_type)?.failed ?? 0,
    })),
    projects: s.all(`SELECT code,name FROM proj_projects WHERE ${live} ORDER BY code`, s.c).filter((p) => can(a, alertsAdmin, { projectId: p.code })),
    custom: customGroups(s),
  };
}
const customGroups = (s) =>
  s.all(`SELECT id,title,version FROM msg_conversations WHERE ${live} AND kind='CUSTOM' ORDER BY title`, s.c).map((c) => ({
    id: c.id,
    title: c.title,
    version: c.version,
    members: s
      .all(
        "SELECT u.id,u.name FROM msg_members m JOIN iam_users u ON u.id=m.user_id AND u.deleted_at IS NULL WHERE m.company_id=? AND m.conversation_id=? AND m.deleted_at IS NULL ORDER BY u.name",
        s.c,
        c.id,
      ),
  }));
const own = (b, names) => {
  check(b && typeof b === "object" && !Array.isArray(b), 422, "Invalid entry");
  check(Object.keys(b).every((k) => names.includes(k)), 422, "Invalid entry");
};
/** The groups of one kind of paper, for every project or for one. */
export function saveRoutes(deps, a, docType, b) {
  const { s, title } = alertScope(deps, a, alertsAdmin);
  own(b, ["projectId", "groups", "activeFrom", "postRejected", "reason", "department"]);
  const type = String(docType),
    projectId = b.projectId ?? null;
  check(valid(b.reason), 422, "Enter a reason");
  check(Array.isArray(b.groups) && b.groups.length <= 20, 422, "Choose the groups");
  check(b.postRejected === undefined || typeof b.postRejected === "boolean", 422, "Invalid entry");
  const from = b.activeFrom ?? today(deps);
  check(date(from) && from >= today(deps), 422, "The day must be today or later");
  let event = s.one(`SELECT * FROM ntf_approval_events WHERE ${live} AND doc_type=?`, s.c, type);
  if (event) check(mayChange(a, event), 403, "Only the head of this department changes it");
  else {
    // A kind of paper that is new to the list takes the department of its first entry.
    check(Object.hasOwn(deps.workflowResolvers ?? {}, type), 404, "This kind of paper is not known");
    check(departmentCodes.includes(b.department), 422, "Choose the department");
    check(mayChange(a, { department: b.department }), 403, "Only the head of this department changes it");
  }
  if (projectId)
    check(
      s.one(`SELECT 1 FROM proj_projects WHERE ${live} AND code=?`, s.c, String(projectId)) &&
        can(a, alertsAdmin, { projectId }),
      403,
      "Project access denied",
    );
  else check(everywhere(s, a), 403, "Choose a project of yours");
  const sensitivity = event?.sensitivity ?? (/^(HR|PAY|WAGE|pay)[_.]/.test(type) ? "PERSONAL" : "NORMAL"),
    seen = new Set();
  const groups = b.groups.map((g) => {
    own(g, ["kind", "group", "showAmount", "mode"]);
    const { kind, group = null, showAmount, mode } = g;
    check(typeof showAmount === "boolean" && Object.hasOwn(modes, mode), 422, "Invalid entry");
    check(
      kind === "PROJECT"
        ? group === null
        : kind === "DEPARTMENT"
          ? departmentCodes.includes(group)
          : kind === "CUSTOM" &&
            !!s.one(`SELECT 1 FROM msg_conversations WHERE ${live} AND kind='CUSTOM' AND id=?`, s.c, String(group)),
      422,
      "Choose the groups",
    );
    // A paper on one person, or of the owners, never reaches an open group.
    check(
      sensitivity === "NORMAL" || (kind === "DEPARTMENT" && closedGroups.includes(group)),
      422,
      "This paper goes to Accounts, HR and Payroll or Management only",
    );
    const key = kind + "|" + group;
    check(!seen.has(key), 422, "A group stands twice");
    seen.add(key);
    return {
      group_kind: kind,
      department: kind === "DEPARTMENT" ? group : null,
      conversation_id: kind === "CUSTOM" ? group : null,
      show_amount: Number(showAmount),
      mode,
    };
  });
  return atomic(deps.db, () => {
    if (!event) {
      const id = s.save("ntf_approval_events", {
        doc_type: type,
        module: type.split(/[_.]/)[0].toLowerCase(),
        title: title(type),
        department: b.department,
        final_act: "APPROVED",
        sensitivity,
      });
      event = s.find("ntf_approval_events", id);
    }
    s.save(
      "ntf_approval_events",
      { post_rejected: Number(b.postRejected ?? !!event.post_rejected), reason: b.reason.trim() },
      event,
    );
    const old = s.all(
        `SELECT * FROM ntf_approval_routes WHERE ${live} AND doc_type=? AND project_id IS ?`,
        s.c,
        type,
        projectId,
      ),
      same = (r, g) =>
        r.group_kind === g.group_kind && r.department === g.department && r.conversation_id === g.conversation_id;
    for (const r of old)
      if (!groups.some((g) => same(r, g))) s.save("ntf_approval_routes", { deleted_at: instant(deps) }, r);
    for (const g of groups) {
      const r = old.find((x) => same(x, g));
      if (!r) s.save("ntf_approval_routes", { ...g, doc_type: type, project_id: projectId, active_from: from });
      else if (r.show_amount !== g.show_amount || r.mode !== g.mode)
        s.save("ntf_approval_routes", { show_amount: g.show_amount, mode: g.mode }, r);
    }
    return readEvents(deps, a).events.find((e) => e.docType === type);
  });
}
export function saveSettings(deps, a, b) {
  const { s } = alertScope(deps, a, alertsAdmin);
  check(director(a) && everywhere(s, a), 403, "Only a Director changes this");
  own(b, ["phonePush", "headsKeep", "eveningAt", "reason"]);
  check(typeof b.phonePush === "boolean" && typeof b.headsKeep === "boolean", 422, "Invalid entry");
  check(/^([01]\d|2[0-3]):[0-5]\d$/.test(b.eveningAt), 422, "Enter a time");
  const old = settingsOf(s);
  check(old, 409, "The alerts are not ready yet");
  s.save(
    "ntf_approval_settings",
    { phone_push: Number(b.phonePush), heads_keep: Number(b.headsKeep), evening_at: b.eveningAt },
    old,
  );
  return readEvents(deps, a);
}
// ---------- groups with a list of their own
export function readPeople(deps, a) {
  const { s } = alertScope(deps, a, alertsAdmin);
  return {
    people: peopleWithRoles(deps.db, s.c)
      .filter((u) => can(u, "ui.home.view"))
      .map((u) => ({ id: u.userId, name: u.name, designation: u.designation ?? null })),
    groups: customGroups(s),
  };
}
export function saveGroup(deps, a, b, id = null) {
  const { s } = alertScope(deps, a, alertsAdmin),
    old = id ? s.find("msg_conversations", String(id)) : null;
  check(!id || old?.kind === "CUSTOM", 404, "Group not found");
  own(b, ["title", "members", "close"]);
  // The head of one department does not touch the group of another one.
  check(!old || director(a) || old.created_by === a.userId, 403, "Only its maker or a Director changes this group");
  return atomic(deps.db, () => {
    const at = instant(deps);
    if (b.close) {
      check(old, 404, "Group not found");
      s.save("msg_conversations", { deleted_at: at }, old);
      for (const r of s.all(`SELECT * FROM ntf_approval_routes WHERE ${live} AND conversation_id=?`, s.c, old.id))
        s.save("ntf_approval_routes", { deleted_at: at }, r);
      return readPeople(deps, a);
    }
    const title = typeof b.title === "string" ? b.title.trim() : "",
      members = Array.isArray(b.members) ? [...new Set(b.members)] : [];
    check(title && title.length <= 80, 422, "Enter a name");
    check(members.length > 0 && members.length <= 200, 422, "Choose the people");
    check(
      !s.one(`SELECT 1 FROM msg_conversations WHERE ${live} AND kind='CUSTOM' AND title=? AND id<>?`, s.c, title, old?.id ?? ""),
      409,
      "This name is in use",
    );
    const real = new Set(
      peopleWithRoles(deps.db, s.c).filter((u) => can(u, "ui.home.view")).map((u) => u.userId),
    );
    check(members.every((m) => real.has(m)), 422, "Choose the people");
    const group = old?.id ?? s.save("msg_conversations", { kind: "CUSTOM", title });
    if (old && old.title !== title) s.save("msg_conversations", { title }, old);
    const there = s.all(`SELECT * FROM msg_members WHERE ${live} AND conversation_id=?`, s.c, group);
    for (const m of there) if (!members.includes(m.user_id)) s.save("msg_members", { deleted_at: at }, m);
    for (const m of members)
      if (!there.some((x) => x.user_id === m)) s.save("msg_members", { conversation_id: group, user_id: m });
    return readPeople(deps, a);
  });
}
// ---------- the log
const states = ["QUEUED", "POSTED", "FAILED", "MUTED"];
/** What was posted, newest first. A paper that the person may not open has no number. */
export function readPosts(deps, a, q = {}) {
  const r = alertScope(deps, a, alertsAdmin),
    { s } = r,
    page = Number(q.page ?? 1),
    size = Number(q.size ?? 25);
  check((!q.from || date(q.from)) && (!q.to || date(q.to)) && (!q.from || !q.to || q.from <= q.to), 422, "Invalid period");
  check(!q.status || states.includes(q.status), 422, "Invalid filter");
  check(Number.isSafeInteger(page) && page > 0 && Number.isSafeInteger(size) && size > 0 && size <= 500, 422, "Invalid page");
  const where = `p.company_id=?1 AND p.deleted_at IS NULL AND c.kind<>'PERSONAL' AND (?2 IS NULL OR p.state=?2)
      AND (?3 IS NULL OR date(p.acted_at,'+330 minutes')>=?3) AND (?4 IS NULL OR date(p.acted_at,'+330 minutes')<=?4)`,
    args = [s.c, q.status || null, q.from || null, q.to || null],
    from = "FROM ntf_approval_posts p JOIN msg_conversations c ON c.id=p.conversation_id WHERE " + where,
    sums = s.one(
      `SELECT count(*) total,coalesce(sum(p.state='POSTED'),0) posted,coalesce(sum(p.state='FAILED'),0) failed,coalesce(sum(p.state='QUEUED'),0) queued,coalesce(sum(p.muted),0) muted ${from}`,
      ...args,
    );
  return {
    sums,
    rows: s
      .all(
        `SELECT p.*,c.kind group_kind,c.title group_title,c.department,c.project_id group_project ${from} ORDER BY p.acted_at DESC,p.id LIMIT ?5 OFFSET ?6`,
        ...args,
        size,
        (page - 1) * size,
      )
      .map((p) => {
        const d = r.open(p.instance_id);
        return {
          id: p.id,
          title: r.title(p.doc_type),
          docType: d ? p.doc_type : null,
          docId: d ? p.doc_id : null,
          docNo: d?.doc_no ?? null,
          cycle: p.cycle,
          act: p.act,
          actedAt: p.acted_at,
          group: groupView(s, { id: p.conversation_id, kind: p.group_kind, title: p.group_title, department: p.department, project_id: p.group_project }),
          mode: p.mode,
          state: p.state,
          postedAt: p.posted_at,
          dueAt: ["QUEUED", "FAILED"].includes(p.state) ? p.due_at : null,
          tries: p.tries,
          failure: p.failure,
          muted: p.muted,
        };
      }),
    page: { page, size, total: sums.total },
  };
}
/** Starts a failed post again. The next minute of the server posts it. */
export function retryPost(deps, a, id) {
  const { s } = alertScope(deps, a, alertsAdmin),
    p = s.find("ntf_approval_posts", String(id));
  check(p, 404, "Alert not found");
  const event = s.one(`SELECT * FROM ntf_approval_events WHERE ${live} AND doc_type=?`, s.c, p.doc_type);
  check(event && mayChange(a, event), 403, "Only the head of this department changes it");
  check(p.state === "FAILED", 409, "Only a failed alert is tried again");
  s.save("ntf_approval_posts", { state: "QUEUED", tries: 0, due_at: instant(deps), failure: null }, p);
  return { id: p.id, state: "QUEUED", tries: 0, most: mostTries };
}
// ---------- the choice of each person
export function saveMute(deps, a, groupId, b) {
  alertScope(deps, a, approvalView);
  const { s, c } = openGroup(deps, a, groupId);
  own(b, ["mode", "belowPaise"]);
  check(Object.hasOwn(muteModes, b.mode), 422, "Invalid entry");
  check(
    b.mode === "BELOW" ? Number.isSafeInteger(b.belowPaise) && b.belowPaise > 0 : b.belowPaise == null,
    422,
    "Enter an amount",
  );
  const old = muteOf(s, c.id, a.userId),
    fields = { mode: b.mode, below_paise: b.mode === "BELOW" ? b.belowPaise : null };
  if (!old || old.mode !== fields.mode || old.below_paise !== fields.below_paise)
    s.save("ntf_approval_mutes", old ? fields : { ...fields, conversation_id: c.id, user_id: a.userId }, old);
  return {
    mode: b.mode,
    belowPaise: fields.below_paise,
    keepsConfidential: settingsOf(s)?.heads_keep !== 0 && headsGroup(a, c),
  };
}
/** The kinds of papers that the person follows, and those that the person can. */
export function readFollows(deps, a) {
  const { s, events, title } = alertScope(deps, a),
    mine = new Set(
      s
        .all(`SELECT doc_type FROM ntf_approval_follows WHERE ${live} AND user_id=?`, s.c, a.userId)
        .map((f) => f.doc_type),
    );
  return [...events.values()]
    .map((e) => ({ docType: e.doc_type, title: title(e.doc_type), module: e.module, following: mine.has(e.doc_type) }))
    .sort((x, y) => x.title.localeCompare(y.title));
}
export function saveFollow(deps, a, docType, b) {
  const { s, events } = alertScope(deps, a),
    type = String(docType);
  own(b, ["following"]);
  check(typeof b.following === "boolean", 422, "Invalid entry");
  check(events.has(type), 404, "This kind of paper is not known");
  const old = s.one(`SELECT * FROM ntf_approval_follows WHERE ${live} AND user_id=? AND doc_type=?`, s.c, a.userId, type);
  if (b.following && !old) s.save("ntf_approval_follows", { user_id: a.userId, doc_type: type });
  if (!b.following && old) s.save("ntf_approval_follows", { deleted_at: instant(deps) }, old);
  return readFollows(deps, a);
}
