// What the pages of the hindrance register read: the list with its chips, the days
// by cause and by work, one hindrance with its links, the form, and the papers.
import { createHash } from "node:crypto";
import { fullDate } from "../../../shared/longDate.js";
import {
  hindranceApprove,
  hindranceCauses,
  hindranceCreate,
  hindranceFlag as flag,
  hindranceType,
  hindranceView,
} from "../../../shared/site.js";
import {
  approvedStates,
  dayCount,
  evidenceKinds,
  hindranceChips,
  hindranceStates,
  indiaDay,
  letterReport,
  onceDays,
  paperReport,
  registerReport,
  sumDays,
} from "../../../shared/siteHindrance.js";
import { can } from "../../platform/authz/index.js";
import { ownReport } from "../core/ownedReports.js";
import { reportPaper } from "../core/reportPaper.js";
import { check, valid } from "../eng/validators.js";
import { shownRefs } from "../engg/drawingRefs.js";
import { instanceOf } from "../engg/papers.js";
import { dayOf, textOf } from "../engg/service.js";
import { offset, store, today } from "../updates/store.js";
import { photosOf } from "./desk.js";
import { idleChoices, idleCost } from "./hindranceIdle.js";
import { debitOf, delayOf, draftDelay, letterOf, noDelay } from "./hindranceLinks.js";
import {
  addPhotos,
  closeHindrance,
  daysOf,
  editHindrance,
  hindrancePaper,
  raiseHindrance,
  registerOn,
  sendAgain,
  table,
} from "./hindrances.js";
import { optionOf } from "./options.js";
import { noted } from "../core/paperTrail.js";
import { may, nameOf, siteProjects, siteRecord, siteScope } from "./service.js";
import { openItem } from "./workItems.js";
const pageSize = 50;
// The projects of this person that keep a register.
function scopesOf(deps, actor, asked) {
  const s = store(deps, actor),
    all = siteProjects(deps, actor, asked, hindranceView, flag).map((p) => ({
      deps,
      actor,
      s,
      day: today(deps),
      projectId: p.code,
      name: p.name,
    })),
    kept = all.filter((g) => optionOf(s, g.projectId, "site.opt.hindrance"));
  if (!kept.length) registerOn(all[0]);
  return kept;
}
const codes = (scopes) => JSON.stringify(scopes.map((g) => g.projectId));
const idsOf = (rows) => JSON.stringify(rows.map((r) => r.id));
const worksOf = (s, rows) =>
  Map.groupBy(
    s.all(
      `SELECT w.*,a.code,a.title,b.name AS wbs_name FROM site_hindrance_works w LEFT JOIN plan_activities a ON a.id=w.activity_id
       LEFT JOIN proj_wbs b ON b.company_id=w.company_id AND b.project_id=w.project_id AND b.code=w.wbs_code AND b.deleted_at IS NULL
       WHERE w.company_id=? AND w.hindrance_id IN (SELECT value FROM json_each(?)) AND w.deleted_at IS NULL ORDER BY w.position`,
      s.c,
      idsOf(rows),
    ),
    (w) => w.hindrance_id,
  );
const workView = (w) => ({
  activityId: w.activity_id,
  wbsCode: w.wbs_code,
  code: w.code ?? w.wbs_code,
  title: w.title ?? w.wbs_name ?? "",
});
// Who approved, in the order of the steps.
const approversOf = (s, rows) =>
  Map.groupBy(
    s.all(
      `SELECT i.doc_id,u.name FROM wf_tasks t JOIN wf_instances i ON i.id=t.instance_id AND i.cycle=t.cycle AND i.deleted_at IS NULL JOIN iam_users u ON u.id=t.updated_by
       WHERE i.company_id=? AND i.doc_type=? AND i.doc_id IN (SELECT value FROM json_each(?)) AND t.action='approve' AND t.deleted_at IS NULL ORDER BY t.seq`,
      s.c,
      hindranceType,
      idsOf(rows),
    ),
    (x) => x.doc_id,
  );
const fields = `h.*,p.name AS firm,o.reference AS order_no,d.reference AS delay_no`,
  from = `FROM site_hindrances h LEFT JOIN ctr_subcontractors f ON f.id=h.subcontractor_id LEFT JOIN mdm_catalog p ON p.id=f.partner_id
  LEFT JOIN ctr_work_orders o ON o.id=h.work_order_id LEFT JOIN plan_documents d ON d.id=h.delay_id`;
function rowView(g, row, works, approvers) {
  const x = hindrancePaper(g, row);
  return {
    id: x.id,
    version: x.version,
    reference: x.reference,
    projectId: x.project_id,
    title: x.title,
    cause: x.cause,
    responsible: x.firm ?? x.party_name,
    subcontractorId: x.subcontractor_id,
    workOrderId: x.work_order_id,
    orderNo: x.order_no,
    delayNo: x.delay_no,
    location: x.location,
    works: (works.get(x.id) ?? []).map(workView),
    from: x.from_at,
    to: x.to_at,
    daysMilli: x.days_milli,
    workingMilli: x.working_milli,
    state: x.state,
    sentBack: x.sent_back,
    approvedBy: approvedStates.includes(x.state)
      ? (approvers.get(x.id) ?? []).map((a) => a.name)
      : [],
  };
}
function views(scopes, rows) {
  const { s } = scopes[0],
    of = new Map(scopes.map((g) => [g.projectId, g])),
    works = worksOf(s, rows),
    approvers = approversOf(s, rows);
  return rows.map((r) => rowView(of.get(r.project_id), r, works, approvers));
}
// ---------- the register ----------
// A stop belongs to a period when one of its days lies in it.
function periodOf(q, day) {
  const to = dayOf(q.to, "Check the date") ?? day,
    first = dayOf(q.from, "Check the date") ?? to.slice(0, 4) + "-01-01";
  check(first <= to && first >= offset(to, -3700), 422, "Check the date");
  return { first, to };
}
const inPeriod = "h.from_at<? AND (h.to_at IS NULL OR h.to_at>?)",
  // The Indian midnights around the period, as the times are stored.
  midnight = (day) => new Date(day + "T00:00:00+05:30").toISOString(),
  bounds = (first, to) => [midnight(offset(to, 1)), midnight(first)];
function filterOf(scopes, q) {
  const { s } = scopes[0],
    search = textOf(q.q, "Check the search", { most: 100 }),
    where = [
      "h.company_id=? AND h.project_id IN (SELECT value FROM json_each(?)) AND h.deleted_at IS NULL",
    ],
    args = [s.c, codes(scopes)];
  check(!q.state || Object.hasOwn(hindranceStates, q.state), 422, "Check the filter");
  check(!q.cause || Object.hasOwn(hindranceCauses, q.cause), 422, "Check the filter");
  if (q.from || q.to) {
    const { first, to } = periodOf(q, scopes[0].day);
    where.push(inPeriod);
    args.push(...bounds(first, to));
  }
  if (search) {
    const like = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
    where.push(
      "(h.reference LIKE ? ESCAPE '\\' OR h.title LIKE ? ESCAPE '\\' OR h.location LIKE ? ESCAPE '\\' OR p.name LIKE ? ESCAPE '\\')",
    );
    args.push(like, like, like, like);
  }
  const base = { where: where.join(" AND "), args: [...args] };
  for (const key of ["state", "cause"])
    if (q[key]) {
      where.push(`h.${key}=?`);
      args.push(q[key]);
    }
  return { base, where: where.join(" AND "), args };
}
export function listHindrances(deps, { actor, query: q = {} }) {
  const scopes = scopesOf(deps, actor, q.projectId),
    { s } = scopes[0],
    skip = Number(q.offset ?? 0);
  check(Number.isSafeInteger(skip) && skip >= 0, 422, "Check the page");
  const { base, where, args } = filterOf(scopes, q),
    counts = s.all(
      `SELECT h.state,h.cause,count(*) n ${from} WHERE ${base.where} GROUP BY 1,2`,
      ...base.args,
    ),
    count = (want) =>
      counts
        .filter((x) => Object.entries(want).every(([k, v]) => x[k] === v))
        .reduce((n, x) => n + x.n, 0);
  return {
    today: scopes[0].day,
    rows: views(
      scopes,
      s.all(
        `SELECT ${fields} ${from} WHERE ${where} ORDER BY h.from_at DESC,h.reference DESC LIMIT ? OFFSET ?`,
        ...args,
        pageSize,
        skip,
      ),
    ),
    total: s.one(`SELECT count(*) n ${from} WHERE ${where}`, ...args).n,
    offset: skip,
    limit: pageSize,
    chips: Object.fromEntries(
      Object.entries(hindranceChips).map(([key, [, want]]) => [key, count(want)]),
    ),
    projects: scopes.map((g) => ({
      code: g.projectId,
      name: g.name,
      canCreate: may(g, hindranceCreate),
    })),
  };
}
// ---------- the days ----------
// Approved hindrances only. Two stops of one cause on one day are one day lost, so
// a day never counts twice in a total.
export function getSummary(deps, { actor, query: q = {} }) {
  const scopes = scopesOf(deps, actor, q.projectId),
    { s, day } = scopes[0],
    { first, to } = periodOf(q, day),
    of = new Map(scopes.map((g) => [g.projectId, g])),
    list = s
      .all(
        `SELECT h.* FROM site_hindrances h WHERE h.company_id=? AND h.project_id IN (SELECT value FROM json_each(?)) AND h.state IN ('OPEN','CLOSED') AND ${inPeriod} AND h.deleted_at IS NULL ORDER BY h.project_id,h.reference`,
        s.c,
        codes(scopes),
        ...bounds(first, to),
      )
      .map((h) => {
        const { days, working } = daysOf(of.get(h.project_id), h),
          cut = (all) => all.filter(([d]) => d >= first && d <= to);
        return { ...h, days: cut(days), working: cut(working) };
      }),
    works = worksOf(s, list),
    total = (rows) => ({
      daysMilli: sumDays(onceDays(rows.map((h) => h.days))),
      workingMilli: sumDays(onceDays(rows.map((h) => h.working))),
      count: rows.length,
      open: rows.filter((h) => h.state === "OPEN").length,
    }),
    byCause = (rows) =>
      Object.keys(hindranceCauses).flatMap((cause) => {
        const mine = rows.filter((h) => h.cause === cause);
        return mine.length ? [{ cause, ...total(mine) }] : [];
      }),
    byWork = Map.groupBy(
      list.flatMap((h) =>
        (works.get(h.id) ?? []).map((w) => ({
          h,
          key: h.project_id + "|" + (w.code ?? w.wbs_code),
          work: workView(w),
        })),
      ),
      (x) => x.key,
    );
  return {
    from: first,
    to,
    projects: scopes.flatMap((g) => {
      const mine = list.filter((h) => h.project_id === g.projectId);
      return mine.length
        ? [
            {
              projectId: g.projectId,
              name: g.name,
              ...total(mine),
              causes: byCause(mine),
            },
          ]
        : [];
    }),
    // Days of different projects stand beside each other and are never one sum.
    activities: [...byWork.values()]
      .map((rows) => ({
        projectId: rows[0].h.project_id,
        ...rows[0].work,
        ...total(rows.map((x) => x.h)),
        causes: [...new Set(rows.map((x) => x.h.cause))],
      }))
      .sort((a, b) => b.daysMilli - a.daysMilli || a.code.localeCompare(b.code)),
  };
}
// ---------- one hindrance ----------
function recordOf(deps, actor, id) {
  siteProjects(deps, actor, null, hindranceView, flag);
  const { row, ...g } = siteRecord(deps, actor, table, id, hindranceView, flag);
  registerOn(g);
  return { g, row };
}
function view(g, row) {
  const { s, deps, actor, projectId } = g,
    full = s.one(`SELECT ${fields} ${from} WHERE h.company_id=? AND h.id=?`, s.c, row.id),
    [x] = views([g], [full]),
    photoIds = s
      .all(
        "SELECT file_id FROM core_record_files WHERE company_id=? AND entity_type=? AND entity_id=? AND deleted_at IS NULL ORDER BY created_at,rowid",
        s.c,
        table,
        row.id,
      )
      .map((f) => f.file_id),
    idle = idleCost(g, row, indiaDay(x.from), x.workingMilli),
    money = may(g, "bud.ledger.view"),
    mine = row.created_by === actor.userId && may(g, hindranceCreate),
    closes = may(g, hindranceCreate) || may(g, hindranceApprove),
    item = row.work_item_id && s.find("site_work_items", row.work_item_id),
    why = approvedStates.includes(row.state) ? noDelay(g, row) : null;
  return {
    ...x,
    project: s.one(
      "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      projectId,
    ).name,
    detail: row.detail,
    partyName: row.party_name,
    evidence: JSON.parse(row.evidence_json),
    drawings: shownRefs({
      deps,
      actor,
      projectId,
      refs: JSON.parse(row.drawing_refs_json),
    }),
    photoIds,
    photos: photosOf(g, photoIds),
    idleNote: row.idle_note,
    idle: idle.lines.map((l) => ({
      kind: l.kind,
      trade: l.trade,
      skill: l.skill,
      contractor: l.contractor,
      machineId: l.machine_id,
      machine: l.machine && l.machine + " · " + l.tag,
      count: l.headcount,
      ownDaysMilli: row.state === "CLOSED" ? null : l.days_milli,
      daysMilli: l.days,
      rateSource: l.rate?.source ?? null,
      ...(money && { ratePaise: l.rate?.paise ?? null, amountPaise: l.amount }),
    })),
    idleMissing: idle.missing,
    ...(money && idle.lines.length && { idlePaise: idle.amount }),
    workItem: item && { id: item.id, reference: item.reference, title: item.title },
    delay: delayOf(g, row),
    noDelay: row.delay_id ? null : why,
    debit: debitOf(g, row),
    maker: nameOf(s, row.created_by),
    madeAt: row.made_at ?? row.created_at,
    offline: !!row.entered_offline,
    approvedAt: row.approved_at,
    closedAt: row.closed_at,
    docType: hindranceType,
    inApproval: !!instanceOf(g, hindranceType, row.id),
    can: {
      edit: row.state === "DRAFT" && mine,
      close: row.state === "OPEN" && closes,
      idle: row.state === "OPEN" && may(g, hindranceApprove),
      photo: row.state !== "CLOSED" && closes,
      delay:
        !row.delay_id && approvedStates.includes(row.state) && !why && closes,
      letter: row.cause === "CLIENT" && approvedStates.includes(row.state),
    },
  };
}
export function getHindrance(deps, { actor, params }) {
  const { g, row } = recordOf(deps, actor, params.id);
  return view(g, row);
}
// A write answers with the record as it stands now.
const shown = (write) => (deps, r, key) => {
  const done = write(deps, r, key);
  return getHindrance(deps, {
    actor: r.actor,
    params: { id: r.params?.id ?? done },
  });
};
// The Planning Engineer was missing or the activity became critical later.
function makeDelay(deps, { actor, params }) {
  const { g, row } = recordOf(deps, actor, params.id);
  check(
    may(g, hindranceCreate) || may(g, hindranceApprove),
    403,
    "Site work access denied",
  );
  check(approvedStates.includes(row.state), 409, "Only an approved hindrance makes a delay");
  check(!row.delay_id, 409, "This hindrance already has its delay");
  const why = noDelay(g, row);
  check(!why, 422, why);
  return draftDelay(g, row);
}
// ---------- the history ----------
export function getHistory(deps, { actor, params }) {
  const { g, row } = recordOf(deps, actor, params.id);
  return g.s.all(
    `SELECT a.created_at AS at,u.name AS by,json_extract(a.before_json,'$.state') AS "from",json_extract(a.after_json,'$.state') AS state,json_extract(a.after_json,'$.sent_back') AS note
     FROM core_audit a LEFT JOIN iam_users u ON u.id=a.created_by WHERE a.company_id=? AND a.entity=? AND a.record_id=? ORDER BY a.rowid`,
    g.s.c,
    table,
    row.id,
  );
}
// ---------- the form ----------
export function getForm(deps, { actor, query: q = {} }) {
  siteProjects(deps, actor, null, hindranceCreate, flag);
  const g = siteScope(deps, actor, q.projectId, hindranceCreate, flag),
    { s, projectId } = g;
  registerOn(g);
  // The work of the desk that is blocked: its place, its work and its words.
  const { item } = q.workItemId ? openItem(deps, actor, q.workItemId) : {};
  check(
    !item || item.project_id === projectId,
    422,
    "Choose planned work of this project",
  );
  const by = JSON.parse(item?.blocked_by_json ?? "null");
  return {
    today: g.day,
    oldest: offset(g.day, -optionOf(s, projectId, "site.offline_max_days")),
    client: s.one(
      "SELECT client FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      projectId,
    ).client,
    item: item
      ? {
          id: item.id,
          reference: item.reference,
          title: item.title,
          location: item.location,
          activityId: item.activity_id,
          wbsCode: item.wbs_code,
          drawingRefs: JSON.parse(item.drawing_refs_json),
          note: by?.note ?? "",
          query: by?.kind === "TECHNICAL_QUERY" && by.id ? by.id : null,
        }
      : null,
    // The work that can stop now: what is not done in the schedule in force.
    activities: s.all(
      `SELECT a.id,a.code,a.title,a.wbs_code AS wbsCode,a.critical FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id AND d.state='APPROVED' AND d.deleted_at IS NULL
       WHERE a.company_id=? AND a.project_id=? AND a.state<>'Done' AND a.deleted_at IS NULL ORDER BY a.starts,a.code LIMIT 500`,
      s.c,
      projectId,
    ),
    wbs: s.all(
      "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      projectId,
    ),
    orders: s.all(
      `SELECT o.id,o.reference,p.name AS firm FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog p ON p.id=f.partner_id
       WHERE o.company_id=? AND o.project_id=? AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL ORDER BY o.reference`,
      s.c,
      projectId,
    ),
    queries: may(g, "engg.rfi.view")
      ? s.all(
          "SELECT id,reference,question FROM engg_rfis WHERE company_id=? AND project_id=? AND state<>'DRAFT' AND deleted_at IS NULL ORDER BY reference DESC LIMIT 100",
          s.c,
          projectId,
        )
      : [],
    ...idleChoices(g),
  };
}
// The trades and machines, for the approver who corrects what stood idle.
export function getIdle(deps, { actor, query: q = {} }) {
  siteProjects(deps, actor, null, hindranceApprove, flag);
  const g = siteScope(deps, actor, q.projectId, hindranceApprove, flag);
  registerOn(g);
  return idleChoices(g);
}
// ---------- the papers ----------
const text = (key, label, width) => ({ key, label, width }),
  digestOf = (x) => createHash("sha256").update(JSON.stringify(x)).digest("hex"),
  moment = (at) =>
    at
      ? new Date(at).toLocaleString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Kolkata",
        })
      : "",
  listFilters = ["state", "cause", "q", "from", "to"];
const sheet = (x) => ({ ...x, digest: digestOf(x) });
function registerSheet(deps, actor, q = {}) {
  const scopes = scopesOf(deps, actor, q.projectId),
    { s, day } = scopes[0],
    { where, args } = filterOf(scopes, q),
    list = s.all(
      `SELECT ${fields} ${from} WHERE ${where} ORDER BY h.from_at DESC,h.reference DESC LIMIT 5001`,
      ...args,
    );
  check(list.length <= 5000, 422, "Choose a shorter period");
  const rows = views(scopes, list);
  return sheet({
    key: "hindrances",
    logKey: registerReport,
    title: "Hindrance register",
    projectId: q.projectId && q.projectId !== "all" ? q.projectId : "all",
    asOf: day,
    ...(q.from && { from: q.from }),
    ...(q.to && { to: q.to }),
    filters: Object.fromEntries(
      listFilters.filter((k) => q[k]).map((k) => [k, String(q[k])]),
    ),
    columns: [
      text("number", "Number", 12),
      text("project", "Project", 10),
      text("title", "What stopped", 34),
      text("cause", "Cause", 13),
      text("responsible", "Responsible", 24),
      text("work", "Work affected", 24),
      text("from", "From", 16),
      text("to", "To", 16),
      text("days", "Days lost", 9),
      text("working", "Working days", 9),
      text("approved", "Approved by", 18),
      text("state", "State", 12),
    ],
    rows: rows.map((r) => ({
      number: r.reference,
      project: r.projectId,
      title: r.title,
      cause: hindranceCauses[r.cause],
      responsible: [r.responsible, r.orderNo].filter(Boolean).join(" · "),
      work: r.works.map((w) => w.title || w.code).join("; "),
      from: moment(r.from),
      to: moment(r.to),
      days: dayCount(r.daysMilli),
      working: dayCount(r.workingMilli),
      approved: r.approvedBy.join(", "),
      state: hindranceStates[r.state],
    })),
    totals: {
      number: rows.length + (rows.length === 1 ? " hindrance" : " hindrances"),
    },
    notes:
      "Days lost are the days of the stop, half a day for a short one. Working days follow the calendar of the project. An open hindrance counts up to today.",
  });
}
const cash = (paise) =>
  "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 });
// One record or its letter as a paper: what it is on the left, the words beside it.
function linesSheet(x, g, view, lines, more = {}) {
  return sheet({
    projectId: g.projectId,
    asOf: g.day,
    filters: { id: view.id },
    columns: [text("label", "Item", 24), text("value", "Detail", 90)],
    rows: lines
      .filter(([, value]) => value)
      .map(([label, value]) => ({ label, value })),
    totals: {},
    ...x,
    ...more,
  });
}
function recordSheet(deps, actor, id) {
  const { g, row } = recordOf(deps, actor, id),
    v = view(g, row),
    idle = v.idle.map((l) =>
      [
        l.count + " × " + (l.machine ?? [l.trade, l.skill].filter(Boolean).join(" ")),
        dayCount(l.daysMilli) + " days",
        l.rateSource === null
          ? "no approved rate"
          : l.ratePaise != null && cash(l.ratePaise) + " a day, " + cash(l.amountPaise),
      ]
        .filter(Boolean)
        .join(", "),
    );
  return linesSheet(
    {
      key: "hindrance",
      logKey: paperReport,
      title: "Hindrance " + v.reference,
      notes: v.photoIds.length
        ? v.photoIds.length + " photos are kept with this record."
        : "",
      single: v.inApproval ? { docType: hindranceType, docId: v.id } : null,
    },
    g,
    v,
    [
      ["What stopped", v.title],
      ["Detail", v.detail],
      ["State", hindranceStates[v.state]],
      ["Cause", hindranceCauses[v.cause]],
      ["Responsible", [v.responsible, v.orderNo].filter(Boolean).join(" · ")],
      ["Place", v.location],
      ["Work affected", v.works.map((w) => [w.title, w.code].filter(Boolean).join(" · ")).join("; ")],
      ["From", moment(v.from)],
      ["To", moment(v.to) || "Not ended"],
      ["Days lost", dayCount(v.daysMilli) + ", of these " + dayCount(v.workingMilli) + " working days"],
      ["Evidence", v.evidence.map((e) => evidenceKinds[e.kind] + " " + e.number).join("; ")],
      ["Drawings", v.drawings.map((d) => d.drawingNo + " Rev " + d.revision).join(", ")],
      ["Idle labour and machines", idle.join("; ") || v.idleNote || "None"],
      ["Idle note", idle.length ? v.idleNote : null],
      ["Idle cost", v.idlePaise ? cash(v.idlePaise) : null],
      ["Delay in Planning", v.delay?.reference],
      ["Raised by", v.maker],
      ["Approved by", v.approvedBy.join(", ")],
    ],
  );
}
function letterSheet(deps, actor, id) {
  const { g, row } = recordOf(deps, actor, id),
    v = view(g, row);
  check(v.can.letter, 409, "A letter needs an approved hindrance of the client");
  const letter = letterOf(g, v);
  return {
    letter,
    sheet: linesSheet(
      {
        key: "hindrance-letter",
        logKey: letterReport,
        title: "Draft letter to the client " + v.reference,
        notes: "Draft. It has no number and was not sent.",
      },
      g,
      v,
      [
        ["Date", fullDate(letter.on)],
        ["To", letter.to],
        ["Project", letter.project],
        ["Reference", letter.reference],
        ["Subject", letter.subject],
        ...letter.paragraphs.map((p, i) => [String(i + 1), p]),
      ],
    ),
  };
}
ownReport("siteHindrances", (deps, actor, key, q) =>
  key === registerReport
    ? registerSheet(deps, actor, q)
    : key === paperReport
      ? recordSheet(deps, actor, q.id)
      : letterSheet(deps, actor, q.id).sheet,
);
const formatOf = (q, format) => {
  check(["xlsx", "pdf"].includes(format), 422, "Choose Excel or PDF");
  return { format, view: q.view };
};
function exportList(deps, { actor, query: q = {} }) {
  return reportPaper(
    deps,
    actor,
    registerSheet(deps, actor, q),
    formatOf(q, q.format ?? "xlsx"),
  );
}
function printRecord(deps, { actor, params, query: q = {} }) {
  return reportPaper(deps, actor, recordSheet(deps, actor, params.id), {
    ...formatOf(q, q.format ?? "pdf"),
    id: params.id,
  });
}
// The words for the page, and with a format the paper.
function getLetter(deps, { actor, params, query: q = {} }) {
  const { letter, sheet } = letterSheet(deps, actor, params.id);
  return q.format
    ? reportPaper(deps, actor, sheet, {
        ...formatOf(q, q.format),
        id: params.id,
      })
    : letter;
}
// The photos open for everybody who sees the hindrance.
export const hindranceFiles = (deps) => (actor, id) => {
  let g;
  try {
    g = siteRecord(deps, actor, table, id, hindranceView, flag);
  } catch (e) {
    if ([401, 403, 404].includes(e.status)) return null;
    throw e;
  }
  return {
    projectId: g.projectId,
    canView: true,
    canAttach:
      g.row.state !== "CLOSED" &&
      (may(g, hindranceCreate) || may(g, hindranceApprove)) &&
      can(actor, "core.file.attach", { projectId: g.projectId }),
    approved: true,
    attachmentKinds: ["PROGRESS"],
    approvedKinds: ["PROGRESS"],
    // Money in the full history is for the readers of the budget.
    hides: !may(g, "bud.ledger.view"),
  };
};
const root = "/site/hindrances";
export const routes = [
  ["get", root, hindranceView, listHindrances],
  ["get", root + "/summary", hindranceView, getSummary],
  ["get", root + "/export", hindranceView, exportList],
  ["get", root + "/form", hindranceCreate, getForm],
  ["get", root + "/idle", hindranceApprove, getIdle],
  ["post", root, hindranceCreate, shown(raiseHindrance), 201],
  ["get", root + "/:id", hindranceView, getHindrance],
  ["put", root + "/:id", hindranceCreate, shown(editHindrance)],
  ["get", root + "/:id/history", hindranceView, getHistory],
  ["get", root + "/:id/print", hindranceView, noted(table, printRecord)],
  ["get", root + "/:id/letter", hindranceView, noted(table, getLetter)],
  ["post", root + "/:id/send", hindranceCreate, shown(sendAgain)],
  ["post", root + "/:id/close", hindranceView, shown(closeHindrance)],
  ["post", root + "/:id/photos", hindranceView, shown(addPhotos)],
  ["post", root + "/:id/delay", hindranceView, shown(makeDelay)],
];
