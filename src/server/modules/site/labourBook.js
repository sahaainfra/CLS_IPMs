// The pages of the daily labour: the list, one paper, what a new paper starts
// with, and the month. The rules of an entry stand in labour.js.
import {
  labourCategories,
  labourCreate,
  labourFlag as flag,
  labourType,
  labourView,
  shortOf,
} from "../../../shared/site.js";
import { crewWord } from "../../../shared/siteDesk.js";
import { labourChips } from "../../../shared/siteLabour.js";
import { current } from "../bud/service.js";
import { phasing } from "../bud/phasing.js";
import { check, valid } from "../eng/validators.js";
import { dayOf } from "../engg/service.js";
import { offset, today } from "../updates/store.js";
import {
  committed,
  correctLabour,
  labourPaper,
  papers,
  saveLabour,
  sendLabour,
  staffPresent,
  wageRate,
} from "./labour.js";
import { lateDays } from "./labourDue.js";
import { optionOf } from "./options.js";
import {
  may,
  nameOf,
  siteProjects,
  siteRecord,
  siteScope,
} from "./service.js";
const pageSize = 50,
  money = "bud.ledger.view";
const labourFilters = Object.keys(labourChips);
const filterSql = {
  all: "",
  check: " AND h.state='SUBMITTED'",
  short: " AND h.short_people>0",
  draft: " AND h.state='DRAFT'",
};
const summed = (kind) =>
  `coalesce(sum(CASE WHEN l.category='${kind}' THEN l.headcount END),0)`;
const headRow = ({ amount_paise, ...r }, seesMoney) => ({
  ...r,
  word: crewWord(r.gangs, r.committed || null),
  short: shortOf(r.gangs, r.committed),
  ...(seesMoney && { amount_paise }),
});
// The project that is asked for, or the first one that this person has.
const projectOf = (deps, actor, asked, right) =>
  siteScope(
    deps,
    actor,
    siteProjects(deps, actor, asked, right, flag)[0].code,
    right,
    flag,
  );
// GET site/labour?projectId=&from=&to=&filter=&offset=
export function listLabour(deps, { actor, query: q = {} }) {
  const projects = siteProjects(deps, actor, q.projectId, labourView, flag),
    codes = projects.map((p) => p.code),
    g = siteScope(deps, actor, codes[0], labourView, flag),
    { s } = g,
    day = today(deps),
    to = dayOf(q.to, "Check the date") ?? day,
    from = dayOf(q.from, "Check the date") ?? to.slice(0, 8) + "01",
    filter = labourFilters.includes(q.filter) ? q.filter : "all",
    offsetRows = /^\d{1,6}$/.test(q.offset ?? "") ? Number(q.offset) : 0,
    seesMoney = Object.fromEntries(
      codes.map((c) => [c, may({ ...g, projectId: c }, money)]),
    ),
    marks = codes.map(() => "?").join(),
    where = `h.company_id=? AND h.project_id IN (${marks}) AND h.day BETWEEN ? AND ? AND h.deleted_at IS NULL AND h.reversed_at IS NULL`,
    args = [s.c, ...codes, from, to],
    counts = s.one(
      `SELECT count(*) "all",sum(h.state='SUBMITTED') "check",sum(h.short_people>0) short,sum(h.state='DRAFT') draft FROM site_daily_labour h WHERE ${where}`,
      ...args,
    );
  check(from <= to, 422, "Check the date");
  return {
    today: day,
    from,
    to,
    filter,
    offset: offsetRows,
    limit: pageSize,
    total: counts[filter] ?? 0,
    counts: Object.fromEntries(labourFilters.map((k) => [k, counts[k] ?? 0])),
    projects,
    canEnter: codes.filter((c) => may({ ...g, projectId: c }, labourCreate)),
    // The days that are not in, for the maker and for the one who checks.
    due: projects.flatMap((p) =>
      lateDays(deps, actor, p.code, { withToday: true }),
    ),
    rows: s
      .all(
        `SELECT h.id,h.reference,h.version,h.project_id,h.day,h.state,h.sent_back,h.replaces_id,h.entered_offline,h.amount_paise,h.short_people,h.committed_people committed,t.name site,u.name maker,
          ${summed("STAFF")} staff,${summed("OWN_GANG")} ours,${summed("HIRED")} hired,${summed("SUBCONTRACTOR")} gangs
         FROM site_daily_labour h LEFT JOIN site_daily_labour_lines l ON l.labour_id=h.id AND l.deleted_at IS NULL
         LEFT JOIN proj_sites t ON t.id=h.site_id LEFT JOIN iam_users u ON u.id=h.created_by
         WHERE ${where}${filterSql[filter]} GROUP BY h.id ORDER BY h.day DESC,h.reference DESC LIMIT ${pageSize} OFFSET ?`,
        ...args,
        offsetRows,
      )
      .map((r) => headRow(r, seesMoney[r.project_id])),
  };
}
// ---------- one paper ----------
const nameMaps = (g, rows, sql, idOf) => {
  const ids = [...new Set(rows.map(idOf).filter(Boolean))];
  return new Map(
    ids.length
      ? g.s
          .all(sql(ids.map(() => "?").join()), g.s.c, ...ids)
          .map((r) => [r.id, r])
      : [],
  );
};
// The paper with the names of what its lines point to.
function withNames(g, paper) {
  const parts = paper.lines.flatMap((l) => l.split),
    items = nameMaps(
      g,
      parts,
      (m) =>
        `SELECT id,reference,title,crew_needed,work_order_id FROM site_work_items WHERE company_id=? AND id IN (${m})`,
      (p) => p.workItemId,
    ),
    activities = nameMaps(
      g,
      parts,
      (m) =>
        `SELECT id,title FROM plan_activities WHERE company_id=? AND id IN (${m})`,
      (p) => p.activityId,
    ),
    wbs = nameMaps(
      g,
      parts,
      (m) =>
        `SELECT code id,name FROM proj_wbs WHERE company_id=? AND code IN (${m}) AND deleted_at IS NULL`,
      (p) => p.wbsCode,
    ),
    orders = nameMaps(
      g,
      paper.lines,
      (m) =>
        `SELECT o.id,o.reference,c.name FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id WHERE o.company_id=? AND o.id IN (${m})`,
      (l) => l.work_order_id,
    ),
    title = (p) =>
      p.note ??
      items.get(p.workItemId)?.title ??
      activities.get(p.activityId)?.title ??
      wbs.get(p.wbsCode)?.name ??
      p.wbsCode,
    // The work of the day with its people. Planned work of our own side has its
    // need from the plan; the need of a work order stands with the subcontractor.
    works = new Map();
  for (const l of paper.lines)
    for (const p of l.split) {
      const key = [p.workItemId ?? p.activityId ?? "", p.wbsCode, p.note].join(
          "|",
        ),
        item = items.get(p.workItemId),
        row = works.get(key) ?? {
          key,
          title: title(p),
          reference: item?.reference ?? null,
          wbsCode: p.wbsCode,
          needed: item && !item.work_order_id ? item.crew_needed : null,
          manDaysMilli: 0,
        };
      row.manDaysMilli += p.manDaysMilli;
      // Held for a permit: no active permit covered these man-days (ERP-118).
      if (p.heldMilli) row.heldMilli = (row.heldMilli ?? 0) + p.heldMilli;
      works.set(key, row);
    }
  return {
    ...paper,
    lines: paper.lines.map(({ split_json, ...l }) => ({
      ...l,
      split: l.split.map((p) => ({ ...p, title: title(p) })),
      ...(l.work_order_id && {
        order: orders.get(l.work_order_id)?.reference,
        firm: orders.get(l.work_order_id)?.name,
      }),
    })),
    works: [...works.values()].map((w) => ({
      ...w,
      word:
        w.needed === null ? null : crewWord(w.manDaysMilli, w.needed * 1000),
    })),
  };
}
// The people on the paper beside the punches of the day: our staff one by one,
// the gangs as their crews were counted at the gate.
function attendanceOf(g, paper) {
  const crews = new Map(
      g.s
        .all(
          "SELECT lower(crew) crew,max(crew) name,sum(headcount_milli) n FROM hr_punches WHERE company_id=? AND project_id=? AND work_day=? AND direction='in' AND channel='crew-punch' AND deleted_at IS NULL GROUP BY lower(crew)",
          g.s.c,
          g.projectId,
          paper.day,
        )
        .map((r) => [r.crew, { name: r.name, punched: r.n / 1000 }]),
    ),
    take = (key) => {
      const c = crews.get(key.toLowerCase());
      crews.delete(key.toLowerCase());
      return c?.punched ?? null;
    },
    people = (rows) => rows.reduce((n, l) => n + l.headcount, 0),
    of = (kind) => paper.lines.filter((l) => l.category === kind),
    rows = [
      {
        label: labourCategories.STAFF,
        entered: paper.staff,
        punched: staffPresent(g, paper.day),
      },
      {
        label: labourCategories.OWN_GANG,
        entered: paper.ours,
        punched: take("Own workers"),
      },
    ];
  for (const [kind, key] of [
    ["HIRED", "contractor"],
    ["SUBCONTRACTOR", "firm"],
  ])
    for (const [name, list] of Map.groupBy(of(kind), (l) => l[key] ?? null))
      rows.push({
        ...(name ? { name } : { label: labourCategories[kind] }),
        entered: people(list),
        punched: name ? take(name) : null,
      });
  // A crew at the gate that nobody entered.
  for (const c of crews.values())
    rows.push({ name: c.name, entered: 0, punched: c.punched });
  return rows.filter((r) => r.entered || r.punched);
}
export function getLabour(deps, { actor, params }) {
  const { row, ...g } = siteRecord(
      deps,
      actor,
      papers,
      params?.id,
      labourView,
      flag,
    ),
    { s } = g,
    paper = withNames(g, labourPaper(g, row)),
    linked = (id) => id && s.find(papers, id),
    next = s.one(
      "SELECT id,reference,state FROM site_daily_labour WHERE company_id=? AND replaces_id=? AND deleted_at IS NULL",
      s.c,
      row.id,
    ),
    old = linked(row.replaces_id),
    maker = may(g, labourCreate),
    ref = (r) => r && { id: r.id, reference: r.reference, state: r.state };
  return {
    ...paper,
    today: g.day,
    site: row.site_id ? s.find("proj_sites", row.site_id)?.name : null,
    maker: nameOf(s, row.created_by),
    corrects: ref(old),
    correctedBy: ref(next),
    attendance: attendanceOf(g, paper),
    seesMoney: may(g, money),
    canEdit: maker && row.state === "DRAFT",
    canSend:
      maker && row.state === "DRAFT" && row.created_by === actor.userId,
    canCorrect:
      maker && row.state === "APPROVED" && !row.reversed_at && !next,
  };
}
// ---------- what a new paper starts with ----------
// The planned work that is open on a day, or was closed on it or later.
const planOf = (g, day) =>
  g.s
    .all(
      `SELECT i.id,i.reference,i.title,i.wbs_code,i.location,i.crew_needed,i.work_order_id FROM site_work_items i
       WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND i.kind IN ('PLAN','TASK') AND i.wbs_code IS NOT NULL
         AND i.state<>'REJECTED' AND coalesce(i.day,substr(i.created_at,1,10))<=? AND (i.closed_at IS NULL OR substr(i.closed_at,1,10)>=?) ORDER BY i.reference LIMIT 100`,
      g.s.c,
      g.projectId,
      day,
      day,
    )
    .map((i) => ({
      id: i.id,
      reference: i.reference,
      title: i.title,
      wbsCode: i.wbs_code,
      location: i.location,
      needed: i.work_order_id ? null : i.crew_needed,
    }));
// The trades with an approved rate on a day, ours and those of each contractor.
function ratesOf(g, day, seesMoney) {
  return g.s
    .all(
      `SELECT DISTINCT r.trade,r.skill,r.contractor FROM hr_wages r JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='HR_WAGE' AND w.doc_id=r.id AND w.status='APPROVED' AND w.deleted_at IS NULL
       WHERE r.company_id=? AND r.project_id=? AND r.effective_on<=? AND r.deleted_at IS NULL ORDER BY r.contractor,r.trade,r.skill`,
      g.s.c,
      g.projectId,
      day,
    )
    .map((r) => {
      const rate = wageRate(g, r.trade, day, r.skill, r.contractor);
      return {
        trade: r.trade,
        skill: r.skill,
        contractor: r.contractor,
        overtime: !!rate.ot_hour_paise,
        ...(seesMoney && {
          dailyPaise: rate.daily_paise,
          otHourPaise: rate.ot_hour_paise,
        }),
      };
    });
}
// The approved work orders with the trades that were promised for the day.
const ordersOf = (g, day) =>
  g.s
    .all(
      `SELECT o.id,o.reference,c.name firm,o.starts_on,o.ends_on FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE o.company_id=? AND o.project_id=? AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL ORDER BY o.reference`,
      g.s.c,
      g.projectId,
    )
    .map((o) => ({
      id: o.id,
      reference: o.reference,
      firm: o.firm,
      trades: g.s
        .all(
          "SELECT DISTINCT trade FROM ctr_labour_commitments WHERE company_id=? AND project_id=? AND work_order_id=? AND from_on<=? AND to_on>=? AND deleted_at IS NULL ORDER BY trade",
          g.s.c,
          g.projectId,
          o.id,
          day,
          day,
        )
        .map(({ trade }) => ({
          trade,
          committed: committed(g, o.id, trade, day),
        })),
    }));
export function startLabour(deps, { actor, query: q = {} }) {
  // The start of a correction is an older day, so the paper itself opens it.
  const old = q.id
      ? siteRecord(deps, actor, papers, q.id, labourCreate, flag)
      : null,
    g = old ?? projectOf(deps, actor, q.projectId, labourCreate),
    { s } = g,
    back = optionOf(s, g.projectId, "site.offline_max_days"),
    day = old?.row.day ?? dayOf(q.day, "Check the date") ?? g.day,
    punched = optionOf(s, g.projectId, "site.opt.labour_from_attendance"),
    seesMoney = may(g, money);
  return {
    projectId: g.projectId,
    today: g.day,
    earliest: offset(g.day, -back),
    day,
    fromPunches: punched,
    staff: punched ? staffPresent(g, day) : null,
    seesMoney,
    sites: s.all(
      "SELECT id,name FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      g.projectId,
    ),
    // The papers of the day: a second one for the same site is refused.
    entered: s.all(
      "SELECT id,reference,state,site_id FROM site_daily_labour WHERE company_id=? AND project_id=? AND day=? AND replaces_id IS NULL AND deleted_at IS NULL ORDER BY reference",
      s.c,
      g.projectId,
      day,
    ),
    plan: planOf(g, day),
    wbs: s.all(
      "SELECT w.code,w.name FROM proj_wbs w WHERE w.company_id=? AND w.project_id=? AND w.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM proj_wbs c WHERE c.company_id=w.company_id AND c.project_id=w.project_id AND c.code LIKE w.code||'.%' AND c.deleted_at IS NULL) ORDER BY w.code",
      s.c,
      g.projectId,
    ),
    rates: ratesOf(g, day, seesMoney),
    contractors: s
      .all(
        "SELECT contractor name,expires_on FROM hr_expiries WHERE company_id=? AND project_id=? AND category='contractor' AND deleted_at IS NULL ORDER BY contractor",
        s.c,
        g.projectId,
      )
      .map((c) => ({ name: c.name, expired: c.expires_on < day })),
    orders: ordersOf(g, day),
  };
}
// ---------- the month ----------
// GET site/labour/summary?projectId=&month= : the approved papers of a month by
// category and trade, and our cost beside the labour that the approved budget
// planned for the month.
export function labourSummary(deps, { actor, query: q = {} }) {
  const g = projectOf(deps, actor, q.projectId, labourView),
    { s } = g,
    month = q.month ?? g.day.slice(0, 7);
  check(
    valid(month) && /^20\d\d-(0[1-9]|1[0-2])$/.test(month),
    422,
    "Check the month",
  );
  const seesMoney = may(g, money),
    live =
      "h.company_id=? AND h.project_id=? AND h.day BETWEEN ? AND ? AND h.state='APPROVED' AND h.reversed_at IS NULL AND h.deleted_at IS NULL",
    args = [s.c, g.projectId, month + "-01", month + "-31"],
    head = s.one(
      `SELECT count(DISTINCT h.day) days,coalesce(sum(h.amount_paise),0) cost,max(h.day) last FROM site_daily_labour h WHERE ${live}`,
      ...args,
    ),
    rows = s
      .all(
        `SELECT l.category,l.trade,sum(l.headcount) people,sum(l.man_days_milli) manDaysMilli,sum(l.ot_hours_milli) otHoursMilli,sum(l.needed) needed,
          sum(CASE WHEN l.needed IS NULL THEN 0 ELSE l.headcount END) met,sum(max(0,coalesce(l.needed,0)-l.headcount)) missing,sum(l.amount_paise) amount_paise
         FROM site_daily_labour_lines l JOIN site_daily_labour h ON h.id=l.labour_id WHERE ${live} AND l.deleted_at IS NULL
         GROUP BY l.category,l.trade ORDER BY CASE l.category WHEN 'STAFF' THEN 1 WHEN 'OWN_GANG' THEN 2 WHEN 'HIRED' THEN 3 ELSE 4 END,l.trade`,
        ...args,
      )
      .map(({ amount_paise, met, ...r }) => ({
        ...r,
        word: crewWord(met, r.needed || null),
        // Days with too few people are not made good by days with too many.
        shortBp: r.needed ? Math.round((r.missing * 10000) / r.needed) : null,
        ...(seesMoney && { amount_paise }),
      }));
  return {
    projectId: g.projectId,
    month,
    days: head.days,
    last: head.last,
    rows,
    ...(seesMoney && { cost: head.cost, ...monthBudget(g, month, head.cost) }),
  };
}
// The labour lines of the approved budget in its plan by month. No approved plan
// for the month: no comparison, and the page says so.
function monthBudget(g, month, cost) {
  const budget = current(g),
    projects = g.s.all(
      "SELECT * FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    ),
    plan =
      budget &&
      phasing({ ...g, projects }, budget).months.find((m) => m.month === month);
  if (!plan) return { budget: null, budgetWord: null };
  const labour = new Set(
      g.s
        .all(
          "SELECT id FROM bud_lines WHERE company_id=? AND budget_id=? AND category='LABOUR' AND deleted_at IS NULL",
          g.s.c,
          budget.id,
        )
        .map((l) => l.id),
    ),
    amount = Object.entries(plan.items).reduce(
      (n, [id, v]) => n + (labour.has(id) ? v : 0),
      0,
    );
  return {
    budget: amount,
    budgetWord: cost > amount ? "Over budget" : "Within budget",
  };
}
export const routes = [
  ["get", "/site/labour", labourView, listLabour],
  ["get", "/site/labour/start", labourCreate, startLabour],
  ["get", "/site/labour/summary", labourView, labourSummary],
  ["get", "/site/labour/:id", labourView, getLabour],
  ["post", "/site/labour", labourCreate, saveLabour, 201],
  ["put", "/site/labour/:id", labourCreate, saveLabour],
  ["post", "/site/labour/:id/send", labourCreate, sendLabour],
  ["post", "/site/labour/:id/correct", labourCreate, correctLabour, 201],
];
