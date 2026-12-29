// What the pages of the daily measurement read: the days, one sheet, the form, the
// totals and the comparison with the measurement book. Writing is in measures.js.
import {
  measureCreate,
  measureFlag as flag,
  measureType,
  measureView,
} from "../../../shared/site.js";
import { crewWord } from "../../../shared/siteDesk.js";
import { measureGroups, shareOf } from "../../../shared/siteMeasure.js";
import { can } from "../../platform/authz/index.js";
import { files } from "../core/files/service.js";
import { dailyBook } from "../ctr/dailyBook.js";
import { settingOf } from "../ctr/values.js";
import { check, valid } from "../eng/validators.js";
import { defaultDrawingRefs, shownRefs } from "../engg/drawingRefs.js";
import { dayOf, textOf } from "../engg/service.js";
import { instanceOf } from "../engg/papers.js";
import { offset, store, today } from "../updates/store.js";
import { deskScopesOf, run, visibleItems } from "./desk.js";
import { openNcrs, roomOf } from "./measureChecks.js";
import {
  rowHolds,
  saveSheet,
  sendSheet,
  sheets,
  whyNotReady,
} from "./measures.js";
import { optionOf } from "./options.js";
import {
  may,
  nameOf,
  siteProjects,
  siteRecord,
  siteScope,
} from "./service.js";
const pageSize = 100;
function scopesOf(deps, actor, asked) {
  const s = store(deps, actor),
    day = today(deps);
  return siteProjects(deps, actor, asked, measureView, flag).map((p) => ({
    deps,
    actor,
    s,
    day,
    projectId: p.code,
    name: p.name,
  }));
}
// ---------- the rows ----------
const from = `FROM site_daily_measures r JOIN site_daily_measure_sheets h ON h.id=r.sheet_id AND h.deleted_at IS NULL
  JOIN plan_activities a ON a.id=r.activity_id LEFT JOIN ctr_work_order_items i ON i.id=r.work_order_item_id LEFT JOIN ctr_work_orders o ON o.id=i.work_order_id
  LEFT JOIN ctr_subcontractors f ON f.id=r.subcontractor_id LEFT JOIN mdm_catalog p ON p.id=f.partner_id LEFT JOIN site_work_items w ON w.id=r.work_item_id`;
const columns = `r.*,h.reference AS sheet_no,h.state AS sheet_state,a.code AS activity_code,a.title AS activity_title,i.position AS item_no,i.description AS item_text,
  o.reference AS order_no,p.name AS subcontractor,w.reference AS work_no,w.title AS work_title`;
// waits: the open hold points of the rows, by id (rowHolds).
function rowView(r, ncrs, waits) {
  const checks = JSON.parse(r.checks_json),
    ncr = ncrs(r),
    waiting = waits.get(r.id) ?? null;
  return {
    id: r.id,
    sheetId: r.sheet_id,
    sheetNo: r.sheet_no,
    state: r.sheet_state,
    projectId: r.project_id,
    day: r.day,
    activityId: r.activity_id,
    activityCode: r.activity_code,
    activity: r.activity_title,
    workItemId: r.work_item_id,
    workNo: r.work_no,
    work: r.work_title,
    location: r.location,
    wbsCode: r.wbs_code,
    doneBy: r.done_by,
    subcontractorId: r.subcontractor_id,
    subcontractor: r.subcontractor,
    workOrderItemId: r.work_order_item_id,
    orderNo: r.order_no,
    itemNo: r.item_no === null ? null : r.item_no + 1,
    itemText: r.item_text,
    unit: r.unit,
    doneMilli: r.quantity_milli,
    plannedMilli: r.planned_qty || null,
    foreman: r.foreman_name,
    crew: r.crew,
    crewNeeded: r.crew_needed,
    crewWord: crewWord(r.crew, r.crew_needed),
    photoIds: JSON.parse(r.proof_files),
    proof: r.proof_note,
    reason: r.reason,
    drawingRefs: JSON.parse(r.drawing_refs_json),
    elements: JSON.parse(r.elements_json),
    working: JSON.parse(r.working_json ?? "[]"),
    words: [
      ...(checks.words ?? []),
      ...(ncr.length ? ["NCR"] : []),
      ...(waiting ? ["WAITS"] : []),
    ],
    waiting,
    beforeMilli: checks.before ?? null,
    limitMilli: checks.limit ?? null,
    ncrs: ncr,
  };
}
const codes = (scopes) => scopes.map((g) => g.projectId);
function period(q, day, back = 6) {
  const to = dayOf(q.to, "Check the date") ?? day,
    first = dayOf(q.from, "Check the date") ?? offset(to, -back);
  check(first <= to && first >= offset(to, -400), 422, "Check the date");
  return { first, to };
}
export function getRows(deps, { actor, query: q = {} }) {
  const scopes = scopesOf(deps, actor, q.projectId),
    { s, day } = scopes[0],
    one = dayOf(q.date, "Check the date"),
    { first, to } = one ? { first: one, to: one } : period(q, day),
    skip = Number(q.offset ?? 0);
  check(Number.isSafeInteger(skip) && skip >= 0, 422, "Check the page");
  for (const id of [q.activityId, q.subcontractorId])
    check(!id || valid(id), 422, "Check the filter");
  const args = [
      s.c,
      JSON.stringify(codes(scopes)),
      first,
      to,
      q.activityId || null,
      q.activityId || null,
      q.subcontractorId || null,
      q.subcontractorId || null,
    ],
    where =
      "WHERE r.company_id=? AND r.project_id IN (SELECT value FROM json_each(?)) AND r.day BETWEEN ? AND ? AND (? IS NULL OR r.activity_id=?) AND (? IS NULL OR r.subcontractor_id=?) AND r.deleted_at IS NULL",
    list = s.all(
      `SELECT ${columns},count(*) OVER () AS total ${from} ${where} ORDER BY r.day DESC,r.project_id,h.reference DESC,a.code,r.rowid LIMIT ? OFFSET ?`,
      ...args,
      pageSize,
      skip,
    ),
    ncrs = openNcrs(s, codes(scopes)),
    waits = new Map(
      scopes.flatMap((g) => [
        ...rowHolds(g, list.filter((r) => r.project_id === g.projectId)),
      ]),
    );
  return {
    from: first,
    to,
    rows: list.map((r) => rowView(r, ncrs, waits)),
    total: list[0]?.total ?? 0,
    offset: skip,
    limit: pageSize,
  };
}
// ---------- the totals ----------
// Work that is sent or approved. A draft is not in a total. Only rows with a plan
// go into the share: a row without one says nothing about the plan. Different units
// are never added up. Approved work that waits for an inspection is done and does
// not count as approved yet.
const total = `sum(r.quantity_milli) AS done,sum(CASE WHEN r.state='APPROVED' AND json_extract(r.checks_json,'$.waits') IS NULL THEN r.quantity_milli ELSE 0 END) AS approved,
  sum(r.planned_qty) AS planned,sum(CASE WHEN r.planned_qty>0 THEN r.quantity_milli ELSE 0 END) AS against,count(*) AS entries`;
const sumView = (x) => ({
  unit: x.unit,
  doneMilli: x.done,
  approvedMilli: x.approved,
  plannedMilli: x.planned || null,
  againstMilli: x.against,
  shareBp: shareOf(x.against, x.planned),
  entries: x.entries,
});
const groupSql = {
  day: ["r.project_id||'|'||r.day", "r.day"],
  activity: ["r.activity_id", "a.title"],
  location: ["r.project_id||'|'||r.location", "r.location"],
  subcontractor: ["coalesce(r.subcontractor_id,r.project_id||'|OWN')", "p.name"],
};
export function getSummary(deps, { actor, query: q = {} }) {
  const scopes = scopesOf(deps, actor, q.projectId),
    { s, day } = scopes[0],
    { first, to } = period(q, day),
    by = q.by || "day";
  check(Object.hasOwn(measureGroups, by), 422, "Choose a list");
  const [key, label] = groupSql[by],
    where =
      "WHERE r.company_id=? AND r.project_id IN (SELECT value FROM json_each(?)) AND r.day BETWEEN ? AND ? AND r.state IN ('SUBMITTED','APPROVED') AND r.deleted_at IS NULL",
    args = [s.c, JSON.stringify(codes(scopes))],
    units = (a, b) =>
      s
        .all(
          `SELECT r.unit,${total} ${from} ${where} GROUP BY r.unit ORDER BY r.unit`,
          ...args,
          a,
          b,
        )
        .map(sumView),
    // The week and the month up to the last day of the list.
    week = offset(to, -((new Date(to).getUTCDay() + 6) % 7)),
    month = to.slice(0, 7) + "-01";
  return {
    by,
    from: first,
    to,
    rows: s
      .all(
        `SELECT ${key} AS id,r.project_id,max(${label}) AS label,r.unit,min(r.day) AS first,max(r.day) AS last,${total} ${from} ${where}
         GROUP BY ${key},r.project_id,r.unit ORDER BY ${by === "day" ? "r.day DESC,r.project_id" : "label IS NULL,label,r.project_id"},r.unit LIMIT 500`,
        ...args,
        first,
        to,
      )
      .map((x) => ({
        key: x.id + "|" + x.unit,
        projectId: x.project_id,
        // No name: the work of our own gang.
        label: x.label,
        first: x.first,
        last: x.last,
        ...sumView(x),
      })),
    day: { from: to, to, units: units(to, to) },
    week: { from: week, to, units: units(week, to) },
    month: { from: month, to, units: units(month, to) },
  };
}
// ---------- against the measurement book ----------
export function getBook(deps, { actor, query: q = {} }) {
  const scopes = scopesOf(deps, actor, q.projectId),
    { first, to } = period(q, scopes[0].day, 30);
  check(!q.subcontractorId || valid(q.subcontractorId), 422, "Check the filter");
  const lists = scopes
    .map((g) =>
      dailyBook(deps, actor, g.projectId, {
        from: first,
        to,
        subcontractorId: q.subcontractorId || null,
      }),
    )
    .filter(Boolean);
  // Null: this person does not read the measurement book. The page has no panel.
  return { from: first, to, rows: lists.length ? lists.flat() : null };
}
// ---------- the sheets of a day ----------
export function getDay(deps, { actor, query: q = {} }) {
  const scopes = scopesOf(deps, actor, q.projectId),
    { s, day: now } = scopes[0],
    day = dayOf(q.date, "Check the date") ?? now,
    list = s.all(
      `SELECT h.id,h.reference,h.project_id,h.state,h.sent_back,h.entered_offline,h.created_by,u.name AS maker,x.name AS site,
        (SELECT count(*) FROM site_daily_measures r WHERE r.sheet_id=h.id AND r.deleted_at IS NULL) AS entries
       FROM site_daily_measure_sheets h JOIN iam_users u ON u.id=h.created_by LEFT JOIN proj_sites x ON x.id=h.site_id
       WHERE h.company_id=? AND h.project_id IN (SELECT value FROM json_each(?)) AND h.day=? AND h.deleted_at IS NULL ORDER BY h.reference`,
      s.c,
      JSON.stringify(codes(scopes)),
      day,
    );
  return {
    today: now,
    day,
    sheets: list.map((h) => ({
      id: h.id,
      reference: h.reference,
      projectId: h.project_id,
      state: h.state,
      sentBack: h.sent_back,
      offline: !!h.entered_offline,
      maker: h.maker,
      site: h.site,
      entries: h.entries,
    })),
    projects: scopes.map((g) => {
      const oldest = offset(
        now,
        -optionOf(s, g.projectId, "site.offline_max_days"),
      );
      return {
        code: g.projectId,
        name: g.name,
        canCreate: may(g, measureCreate),
        // The day is open for an entry and has no sheet for the whole project yet.
        canStart:
          may(g, measureCreate) &&
          day <= now &&
          day >= oldest &&
          !list.some((h) => h.project_id === g.projectId && !h.site),
      };
    }),
  };
}
// ---------- the form ----------
const boqUnits = (g, wbsCodes) =>
  new Map(
    g.s
      .all(
        `SELECT w.code,max(b.unit) AS unit FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.state='APPROVED' AND r.deleted_at IS NULL JOIN proj_wbs w ON w.id=b.wbs_id AND w.deleted_at IS NULL
         WHERE b.company_id=? AND b.project_id=? AND b.deleted_at IS NULL AND w.code IN (SELECT value FROM json_each(?)) GROUP BY w.code`,
        g.s.c,
        g.projectId,
        JSON.stringify([...new Set(wbsCodes.filter(Boolean))]),
      )
      .map((x) => [x.code, x.unit]),
  );
const ordersOf = (g, where, arg) =>
  g.s.all(
    `SELECT i.id,i.position,i.description,i.unit,i.wbs_code,i.activity_id,o.reference,o.subcontractor_id,p.name AS subcontractor FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL
     JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog p ON p.id=f.partner_id
     WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND ${where} IN (SELECT value FROM json_each(?)) ORDER BY o.reference,i.position`,
    g.s.c,
    g.projectId,
    JSON.stringify([...new Set(arg.filter(Boolean))]),
  );
const orderView = (g, i) => ({
  workOrderItemId: i.id,
  orderNo: i.reference,
  itemNo: i.position + 1,
  itemText: i.description,
  unit: i.unit,
  subcontractorId: i.subcontractor_id,
  subcontractor: i.subcontractor,
  room: roomOf(g, { work_order_item_id: i.id }),
});
// Planned work of the day, and older work that is not finished, as this person
// sees it on the desk. `missing` says why a row cannot be measured from it.
function planOf(g, day) {
  let scopes;
  try {
    scopes = deskScopesOf(g.deps, g.actor, g.projectId);
  } catch (e) {
    if ([403, 404].includes(e.status)) return [];
    throw e;
  }
  const { where, args } = visibleItems(scopes),
    list = run(
      g.s,
      "all",
      `SELECT i.*,a.title AS activity_title,a.code AS activity_code,a.wbs_code AS activity_wbs FROM site_work_items i LEFT JOIN plan_activities a ON a.id=i.activity_id
       WHERE ${where} AND (i.kind='PLAN' OR i.planned_milli IS NOT NULL) AND i.state<>'REJECTED'
        AND (coalesce(i.day,i.due_on)=:day OR (coalesce(i.day,i.due_on)<:day AND i.state<>'CLOSED') OR (i.day IS NULL AND i.due_on>:day AND i.state IN ('WORKING','REVIEW','RETURNED') AND i.planned_milli IS NOT NULL))
       ORDER BY i.reference LIMIT 60`,
      { ...args, c: g.s.c, me: g.actor.userId, day },
    ),
    orders = new Map(
      ordersOf(
        g,
        "i.id",
        list.map((i) => i.work_order_item_id),
      ).map((i) => [i.id, i]),
    ),
    units = boqUnits(
      g,
      list.map((i) => i.wbs_code ?? i.activity_wbs),
    ),
    ncrs = openNcrs(g.s, [g.projectId]);
  return list.map((i) => {
    const order = orders.get(i.work_order_item_id),
      wbs = order?.wbs_code ?? i.wbs_code ?? i.activity_wbs,
      unit = order?.unit ?? i.unit ?? units.get(wbs) ?? null,
      missing = !i.activity_id
        ? "The work has no activity"
        : !units.has(wbs)
          ? "This work has no line in the approved BOQ"
          : null;
    return {
      workItemId: i.id,
      workNo: i.reference,
      work: i.title,
      activityId: i.activity_id,
      activity: i.activity_title,
      activityCode: i.activity_code,
      wbsCode: wbs,
      location: i.location ?? "",
      unit,
      plannedMilli: i.unit === unit ? i.planned_milli : null,
      doneBy: order ? "SUBCONTRACTOR" : "OWN",
      ...(order && orderView(g, order)),
      ...(!order && {
        room: missing || !unit ? null : roomOf(g, { wbs_code: wbs, unit }),
      }),
      foreman: i.foreman_name,
      crew: i.crew,
      crewNeeded: i.crew_needed,
      drawingRefs: JSON.parse(i.drawing_refs_json),
      ncrs: ncrs({ ...i, location: i.location ?? "" }),
      missing,
    };
  });
}
export function getForm(deps, { actor, query: q = {} }) {
  // Without the right it is 403, whatever project is named.
  siteProjects(deps, actor, null, measureCreate, flag);
  const g = siteScope(deps, actor, q.projectId, measureCreate, flag),
    day = dayOf(q.date, "Check the date") ?? g.day,
    { s, projectId } = g;
  return {
    today: g.day,
    day,
    oldest: offset(g.day, -optionOf(s, projectId, "site.offline_max_days")),
    minPhotos: optionOf(s, projectId, "site.measure_min_photos"),
    overPlanPct: optionOf(s, projectId, "site.opt.daily_measure_over_plan_pct"),
    barWeights: settingOf(s, projectId, "ctr.jms.bar_weights"),
    // The sheets of the day that are there: of the whole project, and of a site.
    sheets: s
      .all(
        "SELECT id,site_id FROM site_daily_measure_sheets WHERE company_id=? AND project_id=? AND day=? AND deleted_at IS NULL",
        s.c,
        projectId,
        day,
      )
      .map((h) => ({ id: h.id, siteId: h.site_id ?? "" })),
    sites: s
      .all(
        "SELECT id,name FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
        s.c,
        projectId,
      )
      .map((x) => ({ id: x.id, name: x.name })),
    plan: planOf(g, day),
    // Places that were used before, in the measurement book first: a daily row is
    // compared with the book by the same words.
    places: s
      .all(
        `SELECT location FROM (
          SELECT location,max(updated_at) AS used,0 AS n FROM ctr_measurement_lines WHERE company_id=? AND project_id=? AND location IS NOT NULL AND deleted_at IS NULL GROUP BY location
          UNION SELECT location,max(updated_at),1 FROM site_daily_measures WHERE company_id=? AND project_id=? AND deleted_at IS NULL GROUP BY location)
         GROUP BY location ORDER BY min(n),max(used) DESC LIMIT 100`,
        s.c,
        projectId,
        s.c,
        projectId,
      )
      .map((x) => x.location),
  };
}
// The work that a new row can name: activities of the schedule in force whose WBS
// code has a line in the approved BOQ, with the orders of the subcontractors.
export function getWork(deps, { actor, query: q = {} }) {
  // Without the right it is 403, whatever project is named.
  siteProjects(deps, actor, null, measureCreate, flag);
  const g = siteScope(deps, actor, q.projectId, measureCreate, flag),
    search = textOf(q.q, "Check the search", { most: 100 }),
    like = "%" + (search ?? "").replace(/[\\%_]/g, "\\$&") + "%",
    list = g.s.all(
      `SELECT a.id,a.code,a.title,a.wbs_code,a.unit,s.name AS site FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id AND d.state='APPROVED' AND d.deleted_at IS NULL LEFT JOIN proj_sites s ON s.id=a.location_id
       WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL AND (a.title LIKE ? ESCAPE '\\' OR a.code LIKE ? ESCAPE '\\')
        AND EXISTS (SELECT 1 FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.state='APPROVED' AND r.deleted_at IS NULL JOIN proj_wbs w ON w.id=b.wbs_id AND w.deleted_at IS NULL WHERE b.project_id=a.project_id AND b.company_id=a.company_id AND b.deleted_at IS NULL AND w.code=a.wbs_code)
       ORDER BY a.state='Done',a.quantity_milli IS NULL,a.starts,a.code LIMIT 30`,
      g.s.c,
      g.projectId,
      like,
      like,
    ),
    wbs = list.map((a) => a.wbs_code),
    units = boqUnits(g, wbs),
    orders = ordersOf(g, "i.wbs_code", wbs).map((i) => [i, orderView(g, i)]);
  return list.map((a) => {
    const unit = a.unit ?? units.get(a.wbs_code);
    return {
      activityId: a.id,
      activityCode: a.code,
      activity: a.title,
      wbsCode: a.wbs_code,
      unit,
      location: a.site ?? "",
      room: roomOf(g, { wbs_code: a.wbs_code, unit }),
      drawingRefs: defaultDrawingRefs({
        deps,
        actor,
        projectId: g.projectId,
        wbsCode: a.wbs_code,
        activityId: a.id,
      }).map(({ drawingId, revisionId, drawingNo, revision, title }) => ({
        drawingId,
        revisionId,
        drawingNo,
        revision,
        title,
      })),
      orders: orders
        .filter(
          ([i]) =>
            i.wbs_code === a.wbs_code &&
            (!i.activity_id || i.activity_id === a.id),
        )
        .map(([, view]) => view),
    };
  });
}
// ---------- one sheet ----------
export function photoLinks(g, ids) {
  const out = {};
  for (const id of new Set(ids))
    try {
      const f = files(g.deps).get(g.actor, id);
      out[id] = {
        small: f.thumbnailUrl,
        large: f.previewUrl,
        takenAt: f.meta?.taken_at ?? null,
        by: f.uploadedBy,
      };
    } catch (e) {
      if (![403, 404].includes(e.status)) throw e;
    }
  return out;
}
export function sheetView(g, sheet) {
  const { s, deps, actor, projectId } = g,
    list = s.all(
      `SELECT ${columns} ${from} WHERE r.company_id=? AND r.sheet_id=? AND r.deleted_at IS NULL ORDER BY a.code,r.rowid`,
      s.c,
      sheet.id,
    ),
    ncrs = openNcrs(s, [projectId]),
    waits = rowHolds(g, list),
    draft = sheet.state === "DRAFT",
    mine = sheet.created_by === actor.userId,
    canEdit = draft && may(g, measureCreate),
    rows = list.map((r) => {
      const x = rowView(r, ncrs, waits);
      return {
        ...x,
        drawingRefs: shownRefs({ deps, actor, projectId, refs: x.drawingRefs }),
        ...(canEdit && {
          room: roomOf(
            g,
            r.work_order_item_id
              ? { work_order_item_id: r.work_order_item_id }
              : { wbs_code: r.wbs_code, unit: r.unit },
          ),
        }),
      };
    });
  return {
    id: sheet.id,
    version: sheet.version,
    reference: sheet.reference,
    projectId,
    project: s.one(
      "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      projectId,
    ).name,
    site: sheet.site_id ? s.find("proj_sites", sheet.site_id)?.name : null,
    day: sheet.day,
    state: sheet.state,
    sentAt: sheet.sent_at,
    approvedAt: sheet.approved_at,
    sentBack: sheet.sent_back,
    offline: !!sheet.entered_offline,
    madeAt: sheet.made_at,
    maker: nameOf(s, sheet.created_by),
    docType: measureType,
    inApproval: !!instanceOf(g, measureType, sheet.id),
    rows,
    photos: photoLinks(
      g,
      rows.flatMap((r) => r.photoIds),
    ),
    canEdit,
    canSend: draft && mine && may(g, measureCreate),
    // What is still missing before it may go, for its maker.
    notReady: draft && mine ? whyNotReady(g, sheet.id) : null,
  };
}
export function getSheet(deps, { actor, params }) {
  siteProjects(deps, actor, null, measureView, flag);
  const { row, ...g } = siteRecord(
    deps,
    actor,
    sheets,
    params.id,
    measureView,
    flag,
  );
  return sheetView(g, row);
}
const shown =
  (write) =>
  (deps, r, key) => {
    const done = write(deps, r, key),
      { row, ...g } = siteRecord(
        deps,
        r.actor,
        sheets,
        r.params?.id ?? done.id,
        measureView,
        flag,
      );
    return sheetView(g, row);
  };
// The photos of a sheet open for everybody who sees the sheet.
export const sheetFiles = (deps) => (actor, id) => {
  let g;
  try {
    g = siteRecord(deps, actor, sheets, id, measureView, flag);
  } catch (e) {
    if ([401, 403, 404].includes(e.status)) return null;
    throw e;
  }
  return {
    projectId: g.projectId,
    canView: true,
    canAttach:
      g.row.state === "DRAFT" &&
      can(actor, measureCreate, { projectId: g.projectId }) &&
      can(actor, "core.file.attach", { projectId: g.projectId }),
    approved: true,
    attachmentKinds: ["PROGRESS"],
    approvedKinds: ["PROGRESS"],
  };
};
export const routes = [
  ["get", "/site/measures", measureView, getRows],
  ["get", "/site/measures/summary", measureView, getSummary],
  ["get", "/site/measures/day", measureView, getDay],
  ["get", "/site/measures/book", measureView, getBook],
  ["get", "/site/measures/form", measureCreate, getForm],
  ["get", "/site/measures/work", measureCreate, getWork],
  ["post", "/site/measure-sheets", measureCreate, shown(saveSheet), 201],
  ["get", "/site/measure-sheets/:id", measureView, getSheet],
  ["put", "/site/measure-sheets/:id", measureCreate, shown(saveSheet)],
  ["post", "/site/measure-sheets/:id/send", measureCreate, shown(sendSheet)],
];
