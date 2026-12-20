import { assignment } from "./repository.js";
import { randomUUID } from "node:crypto";
import { can, identity } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { emit, defineEvent } from "../../platform/events/index.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { recordChange, stamp } from "../hr/repository.js";
import { ist } from "./myDay.js";
import { workspace } from "./navigation.js";
import { putItem } from "./items.js";
import { uiHome } from "./home.js";
import { replay } from "../../platform/http/idempotency.js";

const sources = new Map();
export function registerAgenticSource(code, fn) {
  check(
    /^[a-z]\w*$/.test(code) && typeof fn === "function" && !sources.has(code),
  );
  sources.set(code, fn);
  return () => sources.delete(code);
}
for (const name of ["ui.agentic.moved", "ui.agentic.closed", "ui.agentic.help"])
  defineEvent(name, { module: "ui", fields: ["projectId", "id"] });
const features = [
  "today",
  "views",
  "details",
  "suggestions",
  "dependencies",
  "actions",
  "day_close",
  "recurring",
  "totals",
  "board",
];
function options(db, company) {
  const values = Object.fromEntries(
    features.map((f) => ["ui.opt.agentic_" + f, true]),
  );
  for (const row of db
    .prepare(
      "SELECT code,enabled FROM ui_options WHERE company_id=? AND deleted_at IS NULL",
    )
    .all(company))
    values[row.code] = !!row.enabled;
  return Object.fromEntries(
    features.map((f) => [f, values["ui.opt.agentic_" + f]]),
  );
}
function save(db, actor, table, fields, id = randomUUID()) {
  const row = { id, company_id: actor.companyId, ...fields };
  db.prepare(
    "INSERT INTO " +
      table +
      " (" +
      Object.keys(row).join() +
      ",created_at,created_by,updated_at,updated_by) VALUES (" +
      Object.keys(row)
        .map(() => "?")
        .join() +
      ",?,?,?,?)",
  ).run(...Object.values(row), ...stamp(actor));
  recordChange(db, actor, table, id);
  return id;
}
function update(db, actor, table, old, fields) {
  db.prepare(
    "UPDATE " +
      table +
      " SET " +
      Object.keys(fields)
        .map((k) => k + "=?")
        .join() +
      ",updated_at=?,updated_by=?,version=version+1 WHERE company_id=? AND id=?",
  ).run(
    ...Object.values(fields),
    new Date().toISOString(),
    actor.userId,
    actor.companyId,
    old.id,
  );
  recordChange(db, actor, table, old.id, old);
}
export function withAgentic(deps) {
  const { db } = deps;
  const change = (company, id) =>
    db
      .prepare("SELECT * FROM ui_agentic_changes WHERE company_id=? AND id=?")
      .get(company, id);
  return {
    ...deps,
    workflowResolvers: {
      ...deps.workflowResolvers,
      UI_OPTION: {
        chain: "HR_PAY",
        canView: (a, id, projectId) =>
          !!change(a.companyId, id) && can(a, "ui.agentic.team", { projectId }),
        details: (d) => change(d.company_id, d.doc_id),
        onDecision(a, d) {
          if (d.status !== "APPROVED") return;
          check(
            can(a, "ui.agentic.configure", { projectId: d.project_id }),
            403,
            "Director required",
          );
          const { code, enabled } = change(a.companyId, d.doc_id);
          const old = db
            .prepare("SELECT * FROM ui_options WHERE company_id=? AND code=?")
            .get(a.companyId, code);
          if (old) update(db, a, "ui_options", old, { enabled });
          else save(db, a, "ui_options", { code, enabled });
        },
      },
    },
  };
}
function gate(deps, a, q) {
  check(a?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, "ff.ui.p0312", deps.config.mode, a.companyId),
    404,
    "Work board disabled",
  );
  const scope = q.scope ?? "me";
  check(["me", "team", "project"].includes(scope), 422, "Invalid scope");
  const { scope: projects } = workspace(deps, a, q.projectId || "all");
  if (scope !== "me")
    check(
      projects.length &&
        projects.every((p) =>
          can(a, "ui.agentic." + scope, { projectId: p.code }),
        ),
      403,
      "Scope denied",
    );
  return projects;
}
const stages = ["Plan", "Doing", "Waiting", "Done"];
function people(db, a, projectId) {
  return db
    .prepare(
      "SELECT DISTINCT u.id,u.name,u.designation,r.role_code FROM iam_users u JOIN iam_assignments r ON r.user_id=u.id AND r.company_id=u.company_id WHERE u.company_id=? AND (r.project_id=? OR r.project_id IS NULL) AND u.deleted_at IS NULL AND r.deleted_at IS NULL ORDER BY u.name",
    )
    .all(a.companyId, projectId);
}
function aggregate(rows, today) {
  const tiles = {
    today: [],
    cost: [],
    waiting: [],
    overdue: [],
    blocked: [],
    proof: [],
  };
  const units = {};
  let plannedCost = 0,
    actualCost = 0;
  for (const r of rows) {
    if (r.due === today) {
      tiles.today.push(r.id);
      const unit = (units[r.unit] ??= { planned: 0, actual: 0 });
      unit.planned += r.planned;
      unit.actual += r.actual;
      if (r.plannedPaise != null || r.actualPaise != null) {
        tiles.cost.push(r.id);
        plannedCost += r.plannedPaise ?? 0;
        actualCost += r.actualPaise ?? 0;
      }
    }
    if (r.stage === "Done") continue;
    if (r.waitingOnMe) tiles.waiting.push(r.id);
    if (r.due && r.due < today) tiles.overdue.push(r.id);
    if (r.blocked) tiles.blocked.push(r.id);
    if (!r.proofs.length && r.native) tiles.proof.push(r.id);
  }
  return { tiles, units, plannedCost, actualCost };
}
const localLink = (s) =>
  typeof s === "string" && /^\/[\w/-]+(\?[^#]*)?$/.test(s);
export function readAgentic(deps, a, q = {}) {
  const projects = gate(deps, a, q),
    { db } = deps,
    c = a.companyId,
    me = a.userId,
    today = ist((deps.clock ?? Date.now)()),
    opts = options(db, c);
  const rows = [],
    suggestions = [],
    summaries = [],
    members = [],
    templates = [],
    closes = [];
  const home = uiHome(deps)(a, q.projectId || "all");
  const state = db.prepare(
    "SELECT details FROM ui_agentic_state WHERE company_id=? AND item_id=?",
  );
  for (const { code: project } of projects) {
    const target = { projectId: project },
      team = can(a, "ui.agentic.team", target),
      roster = people(db, a, project);
    const pm = roster.find((p) => p.role_code === "PM");
    members.push(...roster.map((p) => ({ ...p, project })));
    const own = db
      .prepare(
        "SELECT * FROM ui_work_items WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      )
      .all(c, project);
    for (const item of own) {
      const s = JSON.parse(state.get(c, item.id)?.details ?? "{}");
      const info = assignment(db, item, today);
      const ownerId = info.ownerId,
        reviewerId =
          s.reviewerId ||
          (pm?.id !== ownerId
            ? pm?.id
            : roster.find((p) => p.role_code === "PD" && p.id !== ownerId)?.id);
      const review = reviewerId === me && (s.stage === "Waiting" || s.helpAt);
      if (
        !can(a, item.permission, target) ||
        ((!team || !q.scope || q.scope === "me") &&
          ownerId !== me &&
          !review &&
          !(info.covering && item.user_id === me))
      )
        continue;
      const owner = roster.find((p) => p.id === ownerId);
      const history = db
        .prepare(
          "SELECT action,remark,created_by AS actor,created_at AS at FROM ui_agentic_history WHERE company_id=? AND item_id=? ORDER BY created_at",
        )
        .all(c, item.id);
      rows.push({
        ...s,
        ...info,
        id: item.id,
        native: true,
        permission: item.permission,
        project,
        title: item.title,
        detail: item.detail,
        due: item.due,
        module: item.module,
        link: item.link,
        stage: item.completed_at ? "Done" : (s.stage ?? "Plan"),
        ownerId,
        owner: owner?.name,
        reviewerId,
        reviewer: roster.find((p) => p.id === reviewerId)?.name,
        supervisor: roster.find((p) => p.id === reviewerId)?.name,
        history,
        completedAt: item.completed_at,
        waitingOnMe: !!review,
        editable:
          (ownerId === me || (team && !info.covering)) &&
          !item.id.startsWith("accept:") &&
          !item.id.startsWith("close:") &&
          !item.id.startsWith("query:"),
        canReview: reviewerId === me && ownerId !== me,
        canAssign: team,
      });
    }
    if (opts.recurring)
      templates.push(
        ...db
          .prepare(
            "SELECT * FROM ui_agentic_templates WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
          )
          .all(c, project)
          .filter((r) => team || r.designation === a.designation),
      );
    if (opts.day_close)
      closes.push(
        ...db
          .prepare(
            "SELECT user_id,project_id,work_day,details FROM ui_agentic_closes WHERE company_id=? AND project_id=? AND work_day=?",
          )
          .all(c, project, today)
          .filter((r) => team || r.user_id === me)
          .map((r) => ({ ...r, details: JSON.parse(r.details) })),
      );
    for (const [code, fn] of sources) {
      const result = fn(deps, a, { ...q, projectId: project, today });
      const visible = (r) =>
        (!r.project || r.project === project) &&
        can(a, r.permission ?? "ui.home.view", target) &&
        ((q.scope ?? "me") !== "me" || !r.ownerId || r.ownerId === me);
      for (const r of result.rows ?? [])
        if (visible(r) && localLink(r.link))
          rows.push({
            ...r,
            native: false,
            editable: false,
            project,
            module: code,
            id: code + ":" + r.id,
          });
      for (const r of result.suggestions ?? [])
        if (visible(r))
          suggestions.push({
            ...r,
            project,
            module: code,
            id: code + ":" + r.id,
          });
      if (result.summary && visible(result.summary))
        summaries.push({ code, project, ...result.summary });
    }
  }
  for (const r of home.work.filter((r) => r.kind === "approval"))
    rows.push({
      ...r,
      owner: a.name,
      stage: r.done ? "Done" : "Waiting",
      waitingOnMe: !r.done,
      waitingOn: r.done ? null : r.detail,
      completedAt: r.done ? r.updatedAt : null,
      deadline: r.due,
      due: r.due ? ist(r.due) : null,
    });
  const map = new Map(rows.map((r) => [r.id, r]));
  const links = db.prepare(
    "SELECT cause_id FROM ui_agentic_links WHERE company_id=? AND item_id=? AND deleted_at IS NULL",
  );
  for (const r of rows) {
    r.stage = stages.includes(r.stage) ? r.stage : "Plan";
    r.planned ??= 1;
    r.actual ??= r.stage === "Done" ? r.planned : 0;
    r.unit ??= "items";
    r.proofs ??= [];
    r.plan = { what: r.title, who: r.owner, when: r.due };
    r.doing = r.stage === "Doing";
    r.done = r.stage === "Done";
    r.sla = r.deadline ?? (r.due ? r.due + "T23:59:59+05:30" : null);
    r.chain = [];
    let cursor = r;
    const seen = new Set([r.id]);
    while (opts.dependencies && cursor) {
      const id = links
        .all(c, cursor.id)
        .find((l) => map.get(l.cause_id)?.stage !== "Done")?.cause_id;
      if (!id || seen.has(id)) break;
      seen.add(id);
      cursor = map.get(id);
      if (cursor?.stage === "Done") break;
      r.chain.push(
        cursor
          ? { id, title: cursor.title, link: cursor.link }
          : { title: "Restricted record" },
      );
    }
    r.blocked = !!(r.chain.length || (r.waitingOn && !r.waitingOnMe));
    if (
      r.native &&
      !r.draft &&
      !r.done &&
      r.ownerId === me &&
      (r.blocked || r.due <= today)
    )
      suggestions.push({
        id: "follow:" + r.id,
        itemId: r.id,
        title: "Follow up · " + r.title,
        reason: r.blocked ? "Blocked" : "Due " + r.due,
        project: r.project,
        due: r.due,
      });
  }
  const dismissed = new Set(
    db
      .prepare(
        "SELECT suggestion FROM ui_agentic_dismissals WHERE company_id=? AND user_id=?",
      )
      .all(c, me)
      .map((r) => r.suggestion),
  );
  const saved = db
    .prepare(
      "SELECT settings FROM ui_agentic_views WHERE company_id=? AND user_id=?",
    )
    .get(c, me);
  return {
    rows,
    today,
    options: opts,
    projects,
    members,
    templates,
    closes,
    saved: JSON.parse(saved?.settings ?? "{}"),
    summary: { ...aggregate(rows, today), sources: summaries },
    suggestions: opts.suggestions
      ? suggestions
          .filter((r) => !dismissed.has(r.id))
          .sort(
            (x, y) =>
              (x.due ?? "9999").localeCompare(y.due ?? "9999") ||
              (y.amountPaise ?? 0) - (x.amountPaise ?? 0),
          )
      : [],
    canTeam: projects.every((p) =>
      can(a, "ui.agentic.team", { projectId: p.code }),
    ),
    canProject: projects.every((p) =>
      can(a, "ui.agentic.project", { projectId: p.code }),
    ),
  };
}
function assignable(db, c, id, project, right) {
  const u = db
    .prepare(
      "SELECT * FROM iam_users WHERE id=? AND company_id=? AND deleted_at IS NULL",
    )
    .get(id, c);
  check(
    u && can(identity(db, u), right, { projectId: project }),
    422,
    "Choose an eligible project member",
  );
  return identity(db, u);
}
export function generateRecurring(
  deps,
  actor,
  day = ist((deps.clock ?? Date.now)()),
) {
  check(date(day));
  const run = () => {
    for (const t of deps.db
      .prepare(
        "SELECT * FROM ui_agentic_templates WHERE company_id=? AND designation=? AND starts<=? AND deleted_at IS NULL",
      )
      .all(actor.companyId, actor.designation, day)) {
      if (
        !options(deps.db, actor.companyId).recurring ||
        !can(actor, "ui.home.view", { projectId: t.project_id })
      )
        continue;
      if (
        (t.frequency === "weekly" &&
          (Date.parse(day) - Date.parse(t.starts)) % 604800000) ||
        (t.frequency === "monthly" && day.slice(-2) !== t.starts.slice(-2))
      )
        continue;
      putItem(deps.db, actor, {
        id: "repeat:" + t.id + ":" + actor.userId + ":" + day,
        project: t.project_id,
        module: "ui",
        kind: "task",
        title: t.title,
        detail: t.frequency,
        due: day,
        link: "/agentic",
        permission: "ui.home.view",
      });
    }
  };
  return run();
}
function change(deps, a, op, id, b, key) {
  const { db } = deps,
    c = a.companyId,
    me = a.userId,
    { projectId: project, remark = "", action } = b;
  const ctx = readAgentic(deps, a, { scope: b.scope, projectId: project });
  const { today, options: o } = ctx;
  check(
    ctx.projects.some((p) => p.code === project),
    403,
    "Project required",
  );
  const manager = can(a, "ui.agentic.team", { projectId: project });
  if (op === "views") {
    check(
      o.views &&
        valid(b.view) &&
        ["Board", "List", "By person", "Calendar"].includes(b.view),
    );
    const settings = JSON.stringify({ view: b.view, filters: b.filters ?? {} });
    check(
      settings.length < 2000 &&
        Object.values(b.filters ?? {}).every((v) => typeof v === "string"),
    );
    const old = db
      .prepare(
        "SELECT * FROM ui_agentic_views WHERE company_id=? AND user_id=?",
      )
      .get(c, me);
    if (old) update(db, a, "ui_agentic_views", old, { settings });
    else save(db, a, "ui_agentic_views", { user_id: me, settings });
    return { saved: true };
  }
  if (op === "options") {
    check(manager, 403, "Manager required");
    check(Object.hasOwn(o, b.code) && typeof b.enabled === "boolean");
    const code = "ui.opt.agentic_" + b.code;
    const docId = save(db, a, "ui_agentic_changes", {
      code,
      enabled: Number(b.enabled),
    });
    return workflow(deps).submit(
      a,
      {
        docType: "UI_OPTION",
        docId,
        docNo: code + (b.enabled ? " On" : " Off"),
        projectId: project,
        amount: 0,
      },
      "option-" + docId,
    );
  }
  if (op === "templates") {
    check(manager && o.recurring, 403, "Manager required");
    check(
      valid(b.title) &&
        date(b.starts) &&
        ["daily", "weekly", "monthly"].includes(b.frequency) &&
        ctx.members.some((m) => m.designation === b.designation),
    );
    return {
      id: save(db, a, "ui_agentic_templates", {
        title: b.title,
        designation: b.designation,
        starts: b.starts,
        frequency: b.frequency,
        project_id: project,
      }),
    };
  }
  if (op === "day-close") {
    check(
      o.day_close &&
        date(b.day) &&
        b.day <= today &&
        Array.isArray(b.items) &&
        b.items.length > 0,
      422,
      "Select work with proof",
    );
    const details = b.items.map((i) => {
      const row = ctx.rows.find(
        (r) =>
          r.id === i.id &&
          r.ownerId === me &&
          r.project === project &&
          r.native,
      );
      check(
        row && valid(i.proof) && Number.isFinite(i.actual) && i.actual >= 0,
        422,
        "Check actuals and proof",
      );
      return {
        id: i.id,
        title: row.title,
        proof: i.proof,
        actual: i.actual,
        unit: row.unit,
        stage: row.stage,
      };
    });
    check(new Set(details.map((r) => r.id)).size === details.length);
    check(
      !db
        .prepare(
          "SELECT 1 FROM ui_agentic_closes WHERE company_id=? AND user_id=? AND project_id=? AND work_day=?",
        )
        .get(c, me, project, b.day),
      409,
      "Day already closed",
    );
    const close = save(db, a, "ui_agentic_closes", {
      user_id: me,
      project_id: project,
      work_day: b.day,
      details: JSON.stringify(details),
    });
    emit(deps, a, "ui.agentic.closed", {
      id: close,
      projectId: project,
      day: b.day,
    });
    return { id: close };
  }
  if (op === "dismiss" || op === "draft") {
    const s = ctx.suggestions.find((r) => r.id === id && r.project === project);
    check(s, 404, "Suggestion unavailable");
    if (op === "dismiss") {
      check(valid(remark), 422, "Reason required");
      return {
        id: save(db, a, "ui_agentic_dismissals", {
          user_id: me,
          suggestion: id,
          reason: remark,
        }),
      };
    }
    if (s.module) {
      const draft = sources.get(s.module)?.draft;
      check(typeof draft === "function", 422, "Draft service unavailable");
      const result = draft(deps, a, s, key);
      check(localLink(result?.link));
      return result;
    }
    const draftId = randomUUID();
    putItem(db, a, {
      id: draftId,
      project,
      module: "ui",
      kind: "task",
      title: s.title,
      detail: s.reason,
      due: today,
      permission: "ui.home.view",
      link: "/agentic?id=" + draftId,
    });
    save(db, a, "ui_agentic_state", {
      item_id: draftId,
      details: JSON.stringify({ draft: true, sourceId: s.itemId }),
    });
    return { id: draftId, link: "/agentic?id=" + draftId };
  }
  const row = ctx.rows.find((r) => r.id === id && r.project === project);
  check(row?.native, 404, "Open the source record");
  check(
    o.actions && (row.editable || row.canReview),
    403,
    "No action permission",
  );
  check(!row.done, 409, "Completed work is locked");
  const old = db
    .prepare("SELECT * FROM ui_agentic_state WHERE company_id=? AND item_id=?")
    .get(c, id);
  const item = db
    .prepare("SELECT * FROM ui_work_items WHERE company_id=? AND id=?")
    .get(c, id);
  const s = JSON.parse(old?.details ?? "{}");
  const act =
    op === "move" ? { Doing: "start", Done: "done" }[b.stage ?? b.to] : action;
  check(valid(remark), 422, "Remark required");
  if (row.stage === "Waiting" && row.waitingOn === "Approval")
    check(["return", "approve", "help"].includes(act), 409, "Awaiting review");
  if (["return", "approve"].includes(act))
    check(
      row.canReview && row.stage === "Waiting",
      403,
      "Independent reviewer required",
    );
  else check(row.editable, 403, "Owner required");
  if (act === "start") {
    check(
      ["Plan", "Waiting"].includes(row.stage) && !row.chain.length,
      409,
      "Resolve blockers first",
    );
    Object.assign(s, {
      stage: "Doing",
      draft: false,
      waitingOn: null,
      helpAt: null,
    });
  } else if (act === "update") {
    check(
      row.stage === "Doing" &&
        Number.isFinite(b.actual) &&
        b.actual >= 0 &&
        valid(b.proof),
      422,
      "Actual and proof required",
    );
    s.actual = b.actual;
    s.proofs = [...row.proofs, b.proof];
  } else if (act === "submit") {
    check(
      row.stage === "Doing" &&
        row.proofs.length &&
        row.reviewerId &&
        row.reviewerId !== me &&
        !row.chain.length,
      422,
      "Independent review and proof required",
    );
    Object.assign(s, { stage: "Waiting", waitingOn: "Approval" });
  } else if (act === "return") {
    Object.assign(s, {
      stage: "Doing",
      waitingOn: null,
      returned: (s.returned ?? 0) + 1,
    });
  } else if (act === "done" || act === "approve") {
    check(
      !row.chain.length &&
        (act === "approve"
          ? row.waitingOn === "Approval"
          : row.stage === "Doing" && !row.returned),
      409,
      "Invalid completion",
    );
    update(db, a, "ui_work_items", item, {
      completed_at: new Date().toISOString(),
    });
    s.stage = "Done";
    s.waitingOn = null;
    s.helpAt = null;
  } else if (act === "hold") {
    check(valid(b.waitingOn) && b.waitingOn !== "Approval");
    s.stage = "Waiting";
    s.waitingOn = b.waitingOn;
  } else if (act === "help") {
    check(
      o.dependencies && row.reviewerId && row.reviewerId !== me,
      422,
      "Supervisor required",
    );
    s.helpAt ??= new Date().toISOString();
    emit(deps, a, "ui.agentic.help", {
      id,
      projectId: project,
      supervisor: row.reviewerId,
      remark,
    });
  } else if (act === "depend") {
    const cause = ctx.rows.find(
      (r) => r.id === b.cause && r.project === project,
    );
    check(
      o.dependencies &&
        cause &&
        !cause.done &&
        cause.id !== id &&
        !cause.chain.some((r) => r.id === id) &&
        !row.chain.length,
    );
    save(db, a, "ui_agentic_links", { item_id: id, cause_id: cause.id });
  } else if (["delegate", "reassign"].includes(act)) {
    check(manager || act === "delegate", 403, "Manager required");
    check(valid(b.userId));
    assignable(db, c, b.userId, project, item.permission);
    if (act === "delegate") {
      check(date(b.until) && b.until >= today);
      s.delegate = b.userId;
      s.until = b.until;
    } else {
      update(db, a, "ui_work_items", item, { user_id: b.userId });
      s.delegate = null;
      s.until = null;
    }
  } else if (act === "follow-up") {
    check(date(b.due) && valid(b.title));
    const follow = randomUUID();
    putItem(db, a, {
      id: follow,
      project,
      module: "ui",
      kind: "task",
      title: b.title,
      detail: remark,
      due: b.due,
      link: item.link,
      permission: item.permission,
    });
    s.followUp = follow;
  } else check(false, 422, "Invalid action");
  const details = JSON.stringify(s);
  if (old) update(db, a, "ui_agentic_state", old, { details });
  else save(db, a, "ui_agentic_state", { item_id: id, details });
  save(db, a, "ui_agentic_history", {
    item_id: id,
    action: act,
    remark,
    details: JSON.stringify(b),
  });
  emit(deps, a, "ui.agentic.moved", {
    id,
    projectId: project,
    action: act,
    stage: s.stage ?? row.stage,
  });
  return { id, ...s };
}
export const agenticRoutes = [
  "",
  "/summary",
  "/suggestions",
  "/suggestions/:id/draft",
  "/suggestions/:id/dismiss",
  "/:id/move",
  "/:id/act",
  "/day-close",
  "/templates",
  "/options",
  "/views",
].map((suffix, i) => [
  i < 3 ? "get" : "post",
  "/ui/agentic" + suffix,
  suffix.split("/").pop(),
]);
export function mountAgentic(api, deps) {
  for (const [method, path, op] of agenticRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "no-store");
      if (method === "get") {
        gate(deps, req.actor, req.query);
        generateRecurring(deps, req.actor);
        const data = readAgentic(deps, req.actor, req.query);
        return res.json({ data: op ? data[op] : data });
      }
      check(
        req.is("application/json") &&
          req.get("sec-fetch-site") !== "cross-site",
        403,
        "Invalid source",
      );
      const owner = req.get("X-Upload-Owner");
      check(
        !owner ||
          owner ===
            encodeURIComponent(
              JSON.stringify([req.actor.companyId, req.actor.userId]),
            ),
        403,
        "Wrong session",
      );
      gate(deps, req.actor, req.body ?? {});
      const result = replay(deps, req, () => ({
        status: 200,
        body: {
          data: change(
            deps,
            req.actor,
            op,
            req.params.id,
            req.body,
            req.get("Idempotency-Key"),
          ),
        },
      }));
      res.status(result.status).json(result.body);
    });
}
