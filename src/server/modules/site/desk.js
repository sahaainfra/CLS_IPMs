// The work desk as a page reads it: the queue with its counts, one item with its
// history, drawings and figures, and the one door for every action. The rules of
// an action are in workItems.js; here stands what an action does besides.
import {
  deskAssign,
  deskCreate,
  deskFlag as flag,
  deskView,
  doneStates,
  hindranceCreate,
  hindranceFlag,
  hindranceView,
} from "../../../shared/site.js";
import {
  blockerKinds,
  crewWord,
  deskFilters,
  deskPath,
  deskScopes,
  deskTabs,
} from "../../../shared/siteDesk.js";
import { qaPageBuilt } from "../../../shared/qaPages.js";
import { raiseFromDesk, requestFlag } from "../../../shared/qa.js";
import { riskFlag, riskView } from "../../../shared/hse.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { pageBuilt } from "../../../shared/enggPages.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { liftingMachines } from "../hse/checks.js";
import { permitHold } from "../hse/permitGate.js";
import { workHolds } from "../core/workHolds.js";
import { optionOf as qaOption } from "../qa/options.js";
import { current } from "../bud/service.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { defaultDrawingRefs, shownRefs } from "../engg/drawingRefs.js";
import { listOf, textOf } from "../engg/service.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { writeActual } from "./deskMeasure.js";
import { optionOf } from "./options.js";
import { openRequests, requestFacts } from "./requisitions.js";
import { may, siteProjects, siteScope } from "./service.js";
import {
  actOnItem,
  createItem,
  endDelegations,
  itemView,
  openItem,
} from "./workItems.js";
const pageSize = 50;
// ---------- who sees what ----------
// The same rule as seesItem in workItems.js, for a whole list.
const named =
  "(i.owner_id=:me OR i.holder_id=:me OR i.reviewer_id=:me OR i.supervisor_id=:me OR i.created_by=:me OR EXISTS (SELECT 1 FROM site_work_item_events e WHERE e.item_id=i.id AND (e.actor_id=:me OR e.holder_id=:me)))";
const allOpen = (g) => may(g, deskAssign) || !may(g, deskCreate);
export function visibleItems(scopes) {
  const args = {},
    parts = scopes.map((g, n) => {
      args["p" + n] = g.projectId;
      return `(i.project_id=:p${n}${allOpen(g) ? "" : " AND " + named})`;
    });
  return {
    where:
      "i.company_id=:c AND i.deleted_at IS NULL AND (" +
      parts.join(" OR ") +
      ")",
    args,
  };
}
const done = doneStates.map((x) => `'${x}'`).join(),
  // A thread is new for a person when somebody else wrote after the person's own
  // last step on the item.
  fresh =
    "EXISTS (SELECT 1 FROM site_work_item_events x WHERE x.item_id=i.id AND x.action='comment' AND x.actor_id<>:me AND x.sequence>(SELECT coalesce(max(y.sequence),0) FROM site_work_item_events y WHERE y.item_id=i.id AND y.actor_id=:me))",
  talked =
    "EXISTS (SELECT 1 FROM site_work_item_events x WHERE x.item_id=i.id AND x.action='comment')";
const tabSql = {
    monitoring: "i.kind<>'REQUEST'",
    approvals: "i.state='REVIEW' AND i.reviewer_id=:me",
    requests: "i.kind='REQUEST'",
    chat: talked,
  },
  filterSql = {
    open: `i.state NOT IN (${done})`,
    overdue: `i.state NOT IN (${done}) AND i.due_on<:day`,
    today: `i.state NOT IN (${done}) AND i.due_on=:day`,
    done: `i.state IN (${done})`,
  },
  scopeSql = {
    all: "1",
    mine: "i.holder_id=:me",
    given: "i.holder_id<>:me AND (i.created_by=:me OR i.owner_id=:me)",
  };
// node:sqlite refuses a name that the statement does not use.
export const run = (s, method, sql, args) =>
  s.deps.db
    .prepare(sql)
    [method](
      Object.fromEntries(
        Object.entries(args).filter(([k]) =>
          new RegExp(":" + k + "\\b").test(sql),
        ),
      ),
    );
// ---------- one row ----------
const names = (s, ids) =>
  new Map(
    s
      .all(
        "SELECT id,name FROM iam_users WHERE company_id=? AND id IN (SELECT value FROM json_each(?))",
        s.c,
        JSON.stringify([...new Set(ids.filter(Boolean))]),
      )
      .map((u) => [u.id, u.name]),
  );
const step = (e) => ({
  id: e.id,
  action: e.action,
  from: e.from_state,
  to: e.to_state,
  actorId: e.actor_id,
  actor: e.actor_name,
  holder: e.holder_name,
  note: e.note,
  proof: e.proof,
  photoIds: e.photoIds ?? JSON.parse(e.photo_ids_json),
  actual: e.actual_milli,
  at: e.at,
  madeAt: e.made_at,
  offline: !!e.entered_offline,
});
export function deskRows(scopes, list) {
  if (!list.length) return [];
  const { s } = scopes[0],
    of = new Map(scopes.map((g) => [g.projectId, g])),
    who = names(
      s,
      list.flatMap((i) => [
        i.owner_id,
        i.holder_id,
        i.reviewer_id,
        i.supervisor_id,
        i.created_by,
        i.delegated_from,
      ]),
    ),
    history = Map.groupBy(
      s.all(
        `SELECT e.*,a.name actor_name,h.name holder_name FROM site_work_item_events e JOIN iam_users a ON a.id=e.actor_id JOIN iam_users h ON h.id=e.holder_id
         WHERE e.company_id=? AND e.item_id IN (SELECT value FROM json_each(?)) AND e.deleted_at IS NULL ORDER BY e.item_id,e.sequence`,
        s.c,
        JSON.stringify(list.map((i) => i.id)),
      ),
      (e) => e.item_id,
    ),
    now = Date.parse(instant(s.deps));
  return list.map((i) => {
    const g = of.get(i.project_id),
      x = itemView(g, i),
      steps = history.get(i.id) ?? [],
      person = (id) => (id ? { id, name: who.get(id) ?? "" } : null);
    // Since when the person has it in this state.
    let since = steps[0]?.at ?? i.created_at;
    steps.forEach((e, n) => {
      const before = steps[n - 1];
      if (
        before &&
        (e.to_state !== before.to_state || e.holder_id !== before.holder_id)
      )
        since = e.at;
    });
    const mine = steps.findLastIndex((e) => e.actor_id === g.actor.userId);
    return {
      id: i.id,
      version: i.version,
      reference: i.reference,
      projectId: i.project_id,
      kind: i.kind,
      state: i.state,
      title: i.title,
      detail: i.detail,
      day: i.day,
      location: i.location,
      wbsCode: i.wbs_code,
      activityId: i.activity_id,
      owner: person(i.owner_id),
      holder: person(i.holder_id),
      reviewer: person(i.reviewer_id),
      supervisor: person(i.supervisor_id),
      madeBy: person(i.created_by),
      delegatedFrom: person(i.delegated_from),
      delegateUntil: i.delegate_until,
      foreman: i.foreman_name,
      priority: i.priority,
      evidence: i.evidence,
      due: i.due_on,
      dueTime: i.due_time,
      overdue: x.overdue,
      since,
      hours: doneStates.includes(i.state)
        ? null
        : Math.max(0, Math.floor((now - Date.parse(since)) / 3600000)),
      closedAt: i.closed_at,
      planned: i.planned_milli,
      actual: i.actual_milli,
      unit: i.unit,
      crew: i.crew,
      crewNeeded: i.crew_needed,
      crewWord: crewWord(i.crew, i.crew_needed),
      drawingRefs: x.drawingRefs,
      blockedBy: x.blockedBy,
      actions: x.actions,
      newComments: steps.slice(mine + 1).filter((e) => e.action === "comment")
        .length,
      lastComment: steps.findLast((e) => e.action === "comment")?.note ?? null,
      history: steps.map(step),
    };
  });
}
// ---------- the queue ----------
const chosen = (list, value, standard, message) => {
  const v = value || standard;
  check(Object.hasOwn(list, v), 422, message);
  return v;
};
export function deskScopesOf(deps, actor, asked) {
  const s = store(deps, actor),
    day = today(deps);
  return siteProjects(deps, actor, asked, deskView, flag).map((p) => ({
    deps,
    actor,
    s,
    day,
    projectId: p.code,
    name: p.name,
  }));
}
export function getDesk(deps, { actor, query: q = {} }) {
  const tab = chosen(deskTabs, q.tab, "monitoring", "Choose a list"),
    filter = chosen(deskFilters, q.filter, "open", "Check the filter"),
    scope = chosen(deskScopes, q.scope, "all", "Check the filter"),
    offset = Number(q.offset ?? 0),
    search = textOf(q.q, "Check the search", { most: 100 });
  check(Number.isSafeInteger(offset) && offset >= 0, 422, "Check the page");
  check(!q.owner || valid(q.owner), 422, "Check the filter");
  const scopes = deskScopesOf(deps, actor, q.projectId);
  for (const g of scopes) endDelegations(deps, actor, g.projectId);
  const { s, day } = scopes[0],
    { where, args } = visibleItems(scopes),
    base = {
      ...args,
      c: s.c,
      me: actor.userId,
      day,
      owner: q.owner || null,
      like: search && "%" + search.replace(/[\\%_]/g, "\\$&") + "%",
      size: pageSize,
      skip: offset,
    },
    narrow =
      where +
      ` AND ${tabSql[tab]} AND ${scopeSql[scope]}` +
      (q.owner ? " AND (i.owner_id=:owner OR i.holder_id=:owner)" : "") +
      (search
        ? " AND (i.title LIKE :like ESCAPE '\\' OR i.reference LIKE :like ESCAPE '\\' OR i.wbs_code LIKE :like ESCAPE '\\' OR i.location LIKE :like ESCAPE '\\')"
        : ""),
    list = run(
      s,
      "all",
      `SELECT i.*,count(*) OVER () total FROM site_work_items i WHERE ${narrow} AND ${filterSql[filter]}
       ORDER BY ${filter === "done" ? "i.closed_at DESC" : tab === "chat" ? "i.updated_at DESC" : q.oldest ? "(SELECT max(e.at) FROM site_work_item_events e WHERE e.item_id=i.id AND (e.from_state IS NULL OR e.from_state<>e.to_state)),i.reference" : "i.due_on,coalesce(i.due_time,'99'),i.reference"} LIMIT :size OFFSET :skip`,
      base,
    ),
    n = (sql) => `sum(CASE WHEN ${sql} THEN 1 ELSE 0 END)`,
    counts = run(
      s,
      "get",
      `SELECT ${n(`${tabSql.monitoring} AND ${filterSql.open}`)} monitoring,${n(`${tabSql.monitoring} AND ${filterSql.overdue}`)} overdue,
        ${n(tabSql.approvals)} approvals,${n(`${tabSql.requests} AND ${filterSql.open}`)} requests,${n(`${talked} AND ${fresh}`)} chat
       FROM site_work_items i WHERE ${where}`,
      base,
    ),
    filters = run(
      s,
      "get",
      `SELECT ${Object.entries(filterSql)
        .map(([k, sql]) => `${n(sql)} ${k === "open" ? "open_count" : k}`)
        .join()} FROM site_work_items i WHERE ${narrow}`,
      base,
    ),
    people = run(
      s,
      "all",
      `SELECT DISTINCT u.id,u.name FROM site_work_items i JOIN iam_users u ON u.id IN (i.owner_id,i.holder_id) WHERE ${where} AND i.state NOT IN (${done}) ORDER BY u.name`,
      base,
    );
  return {
    me: { id: actor.userId, name: actor.name, designation: actor.designation },
    today: day,
    projects: scopes.map((g) => ({
      code: g.projectId,
      name: g.name,
      canCreate: may(g, deskCreate),
      canAssign: may(g, deskAssign),
    })),
    people,
    tab,
    filter,
    scope,
    counts: {
      ...Object.fromEntries(
        Object.entries(counts).map(([k, v]) => [k, v ?? 0]),
      ),
      // The tab holds the work that is a request and the requisitions of the desk.
      requests: (counts.requests ?? 0) + openRequests(scopes),
    },
    filters: {
      open: filters.open_count ?? 0,
      overdue: filters.overdue ?? 0,
      today: filters.today ?? 0,
      done: filters.done ?? 0,
    },
    rows: deskRows(
      scopes,
      list.map(({ total, ...i }) => i),
    ),
    total: list[0]?.total ?? 0,
    offset,
    limit: pageSize,
  };
}
// ---------- one item ----------
// The cost of the day's work and what more or less material was used than planned.
// Labour at the agreed rate of the work order, material at the rate of the budget
// in force. A rate that is not there leaves the figure empty.
function figuresOf(g, item) {
  if (!may(g, "bud.ledger.view") || !item.actual_milli) return null;
  const work =
      item.work_order_item_id &&
      g.s.find("ctr_work_order_items", item.work_order_item_id),
    labour =
      item.labour_rate_paise ??
      (work?.unit === item.unit ? work.rate_paise : null),
    budget = item.wbs_code && current(g),
    rates = budget
      ? g.s.all(
          "SELECT DISTINCT rate_paise FROM bud_lines WHERE company_id=? AND budget_id=? AND wbs_code=? AND category='MATERIAL' AND unit=? AND deleted_at IS NULL",
          g.s.c,
          budget.id,
          item.wbs_code,
          item.unit,
        )
      : [],
    material =
      item.material_rate_paise ??
      (rates.length === 1 ? rates[0].rate_paise : null);
  return {
    labourPaise:
      labour === null || labour === undefined
        ? null
        : Math.round((item.actual_milli * labour) / 1000),
    materialPaise:
      material === null || item.planned_milli === null
        ? null
        : Math.round(
            ((item.actual_milli - item.planned_milli) * material) / 1000,
          ),
  };
}
// The photos of the history that this person may open, small and large.
export function photosOf(g, ids) {
  const photos = {};
  for (const id of new Set(ids))
    try {
      const f = files(g.deps).get(g.actor, id);
      photos[id] = {
        small: f.thumbnailUrl,
        large: f.previewUrl,
        takenAt: f.meta?.taken_at ?? null,
        by: f.uploadedBy,
      };
    } catch (e) {
      if (![403, 404].includes(e.status)) throw e;
    }
  return photos;
}
// Who sees the work sees its photos.
export const itemFiles = (deps) => (actor, id) => {
  let g;
  try {
    g = openItem(deps, actor, id);
  } catch (e) {
    if ([403, 404].includes(e.status)) return null;
    throw e;
  }
  return {
    projectId: g.projectId,
    canView: true,
    canAttach: can(actor, "core.file.attach", { projectId: g.projectId }),
    approved: true,
    attachmentKinds: ["PROGRESS"],
    approvedKinds: ["PROGRESS"],
  };
};
// A photo that a step brings belongs to the item from then on.
export function keepPhotos(g, item, ids, key) {
  (ids ?? []).forEach((fileId, i) =>
    files(g.deps).attach(
      g.actor,
      {
        entityType: "site_work_items",
        entityId: item.id,
        fileId,
        kind: "PROGRESS",
        caption: item.reference,
      },
      (key ?? item.id + "-" + item.version) + "-link-" + i,
    ),
  );
}
const registerOpen = (g) =>
  may(g, hindranceView) &&
  isEnabled(g.deps.db, hindranceFlag, g.deps.config.mode, g.actor.companyId) &&
  optionOf(g.s, g.projectId, "site.opt.hindrance");
const blockerLink = (by, projectId) =>
  !by?.id
    ? null
    : by.kind === "TECHNICAL_QUERY" && pageBuilt("/engg/rfis")
      ? "/engg/rfis?id=" + by.id + "&project=" + projectId
      : by.kind === "HINDRANCE" && sitePageBuilt("/site/hindrances")
        ? "/site/hindrances?id=" + by.id + "&project=" + projectId
        : null;
function detail(g, item) {
  const [row] = deskRows([g], [item]),
    activity =
      item.activity_id && g.s.find("plan_activities", item.activity_id),
    order =
      item.work_order_id && g.s.find("ctr_work_orders", item.work_order_id),
    sheet = g.s.one(
      `SELECT h.reference,h.state,r.day,r.quantity_milli,r.id,r.wbs_code wbsCode,r.activity_id activityId,r.location,r.unit FROM site_daily_measures r JOIN site_daily_measure_sheets h ON h.id=r.sheet_id AND h.deleted_at IS NULL
       WHERE r.company_id=? AND r.work_item_id=? AND r.deleted_at IS NULL ORDER BY r.day DESC LIMIT 1`,
      g.s.c,
      item.id,
    );
  return {
    ...row,
    activity: activity && { code: activity.code, title: activity.title },
    order: order && { id: order.id, reference: order.reference },
    drawingRefs: shownRefs({ ...g, refs: row.drawingRefs }),
    photos: photosOf(
      g,
      row.history.flatMap((e) => e.photoIds),
    ),
    figures: figuresOf(g, item),
    lastActual:
      row.history.findLast((e) => e.action === "progress")?.at ?? null,
    measured: sheet
      ? {
          reference: sheet.reference,
          state: sheet.state,
          day: sheet.day,
          quantity_milli: sheet.quantity_milli,
          waiting: workHolds(g, [sheet]).get(sheet.id) ?? null,
        }
      : null,
    blockerLink: blockerLink(row.blockedBy, g.projectId),
    hindrance: registerOpen(g)
      ? (g.s.one(
          "SELECT id,reference FROM site_hindrances WHERE company_id=? AND work_item_id=? AND state<>'CLOSED' AND deleted_at IS NULL ORDER BY reference DESC LIMIT 1",
          g.s.c,
          item.id,
        ) ?? null)
      : null,
    today: g.day,
    height: item.height_milli,
    depth: item.depth_milli,
    machines: liftingMachines(g)
      .filter((m) => JSON.parse(item.machine_ids_json).includes(m.id))
      .map((m) => m.tag + " · " + m.name),
    canCreate: may(g, deskCreate),
    // High-risk work without an active permit stands still (ERP-118).
    permit: doneStates.includes(item.state) ? null : permitHold(g, item),
    ...requestFacts(g, item),
    // The pages of the day's work that are there to open.
    pages: {
      // What Safety asks of this work: HIRA, permits and JSA.
      safety:
        !!item.wbs_code && may(g, riskView) && isEnabled(g.deps.db, riskFlag, g.deps.config.mode, g.actor.companyId),
      requisition: sitePageBuilt("/site/requisitions"),
      labour: sitePageBuilt("/site/labour"),
      measure: sitePageBuilt("/site/measure"),
      // Blocked work can go into the hindrance register.
      hindrance: registerOpen(g) && may(g, hindranceCreate),
      // The form of a request for inspection, filled from this work.
      raiseRfi:
        qaPageBuilt("/qa/inspection-requests/new") &&
        may(g, raiseFromDesk) &&
        isEnabled(g.deps.db, requestFlag, g.deps.config.mode, g.actor.companyId) &&
        qaOption(g.s, g.projectId, "qa.opt.rfi_from_desk"),
    },
  };
}
export function getDeskItem(deps, { actor, params }) {
  siteProjects(deps, actor, null, deskView, flag);
  const { item, ...g } = openItem(deps, actor, params?.id);
  return detail(g, item);
}
// The people of a project who may have work here, and the records that can stop
// it: for the forms of the desk.
export function getDeskForm(deps, { actor, query: q = {} }) {
  siteProjects(deps, actor, null, deskView, flag);
  const g = siteScope(deps, actor, q.projectId, deskView, flag),
    { s } = g;
  return {
    projectId: g.projectId,
    today: g.day,
    canAssign: may(g, deskAssign),
    cranes: liftingMachines(g).map((m) => ({ id: m.id, name: m.tag + " · " + m.name })),
    people: s
      .all(
        "SELECT DISTINCT u.id FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id AND a.deleted_at IS NULL AND (a.project_id IS NULL OR a.project_id=?) WHERE u.company_id=? AND u.deleted_at IS NULL ORDER BY u.name",
        g.projectId,
        s.c,
      )
      .map(({ id }) => s.person(id))
      .filter((p) => p && can(p, deskView, { projectId: g.projectId }))
      .map((p) => ({
        id: p.userId,
        name: p.name,
        designation: p.designation,
      })),
    wbs: s.all(
      "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      g.projectId,
    ),
    blockers: {
      TECHNICAL_QUERY: may(g, "engg.rfi.view")
        ? s
            .all(
              "SELECT id,reference,question FROM engg_rfis WHERE company_id=? AND project_id=? AND state NOT IN ('CLOSED','DRAFT') AND deleted_at IS NULL ORDER BY reference DESC LIMIT 100",
              s.c,
              g.projectId,
            )
            .map((x) => ({ id: x.id, number: x.reference, name: x.question }))
        : [],
      HINDRANCE: registerOpen(g)
        ? s
            .all(
              "SELECT id,reference,title FROM site_hindrances WHERE company_id=? AND project_id=? AND state='OPEN' AND deleted_at IS NULL ORDER BY reference DESC LIMIT 100",
              s.c,
              g.projectId,
            )
            .map((x) => ({ id: x.id, number: x.reference, name: x.title }))
        : [],
    },
  };
}
// ---------- the actions ----------
const blockerTable = {
  TECHNICAL_QUERY: ["engg_rfis", "engg.rfi.view"],
  HINDRANCE: ["site_hindrances", hindranceView],
};
// A blocker that is a record is that record, with the number the server knows.
function blockerOf(g, by) {
  check(
    by && Object.hasOwn(blockerKinds, by.kind),
    422,
    "Choose what stops the work",
  );
  const [table, right] = blockerTable[by.kind] ?? [];
  if (!table || !by.id) return { kind: by.kind, number: by.number };
  const row = may(g, right) && g.s.find(table, String(by.id));
  check(row?.project_id === g.projectId, 422, "Choose what stops the work");
  return { kind: by.kind, id: row.id, number: row.reference };
}
const mentionTask = (itemId, userId) => "site-mention:" + itemId + ":" + userId;
function mention(g, item, ids) {
  for (const id of new Set(ids)) {
    if (id === g.actor.userId) continue;
    // Who may not open the item is not called to it.
    const person = g.s.person(id);
    check(
      person && openItemFor(g, person, item.id),
      422,
      "Choose a person who can see this work",
    );
    const task = mentionTask(item.id, id),
      old = g.s.find("ui_work_items", task);
    if (old?.completed_at)
      g.s.save("ui_work_items", { completed_at: null, due: g.day }, old);
    else
      g.s.assign(
        task,
        id,
        g.projectId,
        "site",
        `${item.reference}: ${g.actor.name} wrote to you`,
        item.title,
        g.day,
        deskPath + "?id=" + item.id + "&project=" + g.projectId,
        deskView,
      );
  }
}
function openItemFor(g, person, id) {
  try {
    return !!openItem(g.deps, person, id);
  } catch {
    return false;
  }
}
function create(deps, actor, b, key) {
  // The drawings of the WBS code and the activity come along when nobody chose.
  const drawingRefs =
      b.drawingRefs ??
      (b.wbsCode || b.activityId
        ? defaultDrawingRefs({
            deps,
            actor,
            projectId: siteScope(deps, actor, b.projectId, deskCreate, flag)
              .projectId,
            wbsCode: b.wbsCode,
            activityId: b.activityId,
          })
        : []),
    id = createItem(deps, { actor, body: { ...b, drawingRefs } }, key);
  return getDeskItem(deps, { actor, params: { id } });
}
export function postDesk(deps, { actor, body: b = {} }, key) {
  siteProjects(deps, actor, null, deskView, flag);
  return atomic(deps.db, () => {
    if (b.action === "assign") return create(deps, actor, b, key);
    const { item, ...g } = openItem(deps, actor, b.id),
      body = {
        ...b,
        ...(b.action === "block" && { blockedBy: blockerOf(g, b.blockedBy) }),
      },
      mentions =
        b.action === "comment"
          ? listOf(b.mentions ?? [], "Choose the persons", 20).map(String)
          : [];
    actOnItem(deps, { actor, params: { id: item.id }, body }, key);
    // Who does something on the item has seen the call to it.
    g.s.finish(mentionTask(item.id, actor.userId));
    const now = g.s.find("site_work_items", item.id);
    keepPhotos(g, now, [...new Set(b.photoIds ?? [])], key);
    mention(g, now, mentions);
    const measured =
      b.action === "progress" && b.actualMilli != null
        ? writeActual(g, now, b, key)
        : undefined;
    return { ...detail(g, now), ...(measured && { measuredNow: measured }) };
  });
}
export const routes = [
  ["get", "/site/desk", deskView, getDesk],
  ["get", "/site/desk/form", deskView, getDeskForm],
  ["get", "/site/desk/:id", deskView, getDeskItem],
  ["post", "/site/desk", deskView, postDesk],
];
