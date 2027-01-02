// The Site work dashboard: tiles, the plan beside the budget, what needs a
// decision and the work of the desk. Every figure of plan and budget comes from
// workComparison.js, and every other one from the records of its own page. Each
// tile and block asks for the right of that page.
import {
  deskView,
  dprFlag,
  hindranceCauses,
  hindranceFlag,
  hindranceView,
  itemStates,
  labourFlag,
  labourView,
  measureFlag,
  measureView,
  workHomeView,
} from "../../../shared/site.js";
import {
  costView,
  planWord,
  workChips,
  workHomePath,
} from "../../../shared/siteHome.js";
import { dprView } from "../../../shared/siteDpr.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { can } from "../../platform/authz/index.js";
import { buildHome } from "../../platform/widgets/home.js";
import { calendarFor } from "../core/calendar.js";
import { isEnabled } from "../core/flags.js";
import { instant, offset } from "../updates/store.js";
import { listApprovals } from "./approvals.js";
import { inPlan } from "../inv/requisitions.js";
import { deskRows, deskScopesOf, run, visibleItems } from "./desk.js";
import { daysOf } from "./hindrances.js";
import { optionOf } from "./options.js";
import { listRequests, openRequests } from "./requisitions.js";
import { compare, gangCost, workScopes } from "./workComparison.js";
import "../../../shared/words/siteHome.js";

const within = "IN (SELECT value FROM json_each(?))",
  json = (list) => JSON.stringify(list),
  sum = (list, read) => list.reduce((n, x) => n + read(x), 0),
  indiaDay = (at) =>
    new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
  link = (path, query) =>
    path + (query ? "?" + new URLSearchParams(query) : ""),
  workListSize = 40;
// The projects of the dashboard in which this person holds the right and the
// switch of a page is on.
const open = (scopes, right, flag) =>
  scopes.filter(
    (g) =>
      can(g.actor, right, { projectId: g.projectId }) &&
      isEnabled(g.deps.db, flag, g.deps.config.mode, g.actor.companyId),
  );
const codes = (scopes) => scopes.map((g) => g.projectId);
// A part of a page that this person may not open is left out, not refused.
const unlessRefused = (read, otherwise) => {
  try {
    return read();
  } catch (e) {
    if ([403, 404].includes(e.status)) return otherwise;
    throw e;
  }
};

// ---------- the work of the desk ----------
function deskPart(deps, actor, asked, scopes) {
  const desk = unlessRefused(
    () =>
      deskScopesOf(deps, actor, asked).filter((g) =>
        codes(scopes).includes(g.projectId),
      ),
    [],
  );
  if (!desk.length) return null;
  const { s, day } = desk[0],
    { where, args } = visibleItems(desk),
    base = { ...args, c: s.c, me: actor.userId, day, size: workListSize },
    live = `${where} AND i.state NOT IN ('CLOSED','REJECTED')`,
    n = (sql) => `coalesce(sum(CASE WHEN ${sql} THEN 1 ELSE 0 END),0)`,
    chipSql = {
      All: "1",
      "Due today": "i.due_on=:day",
      Overdue: "i.due_on<:day",
      Blocked: "i.state='BLOCKED'",
      "Waiting with me": "i.holder_id=:me",
    },
    counts = run(
      s,
      "get",
      `SELECT ${workChips.map((k, x) => `${n(chipSql[k])} AS c${x}`).join()} FROM site_work_items i WHERE ${live}`,
      base,
    ),
    // The overdue and the blocked ones stand first, whatever the limit.
    rows = run(
      s,
      "all",
      `SELECT i.* FROM site_work_items i WHERE ${live}
       ORDER BY CASE WHEN i.due_on<:day THEN 0 WHEN i.state='BLOCKED' THEN 1 ELSE 2 END,i.due_on,coalesce(i.due_time,'99'),i.reference LIMIT :size`,
      base,
    );
  return {
    scopes: desk,
    counts: Object.fromEntries(workChips.map((k, x) => [k, counts["c" + x]])),
    work: deskRows(desk, rows).map((r) => {
      const word = r.overdue
        ? "Overdue"
        : r.state === "BLOCKED"
          ? "Blocked"
          : r.crewWord === "Short"
            ? "Short"
            : r.due === day
              ? "Due"
              : r.state === "REVIEW"
                ? "Waiting"
                : itemStates[r.state];
      return {
        id: r.id,
        reference: r.reference,
        projectId: r.projectId,
        project: r.projectId,
        // The strip of alerts says the number; the list says what the work is.
        title: r.reference,
        name: r.title,
        holder: r.holder.name,
        word,
        label: word,
        state: r.state,
        due: r.due,
        dueTime: r.dueTime,
        crew: r.crew,
        crewNeeded: r.crewNeeded,
        actual: r.actual,
        planned: r.planned,
        unit: r.unit,
        blockedBy: r.blockedBy?.reference ?? null,
        status: r.overdue || word === "Blocked" ? "Late" : "Waiting",
        chips: [
          r.due === day && "Due today",
          r.overdue && "Overdue",
          r.state === "BLOCKED" && "Blocked",
          r.holder.id === actor.userId && "Waiting with me",
        ].filter(Boolean),
        link: link("/site/desk", { id: r.id, project: r.projectId }),
      };
    }),
  };
}

// ---------- the week ----------
// The planned work of the week by activity: what is planned for the week, what is
// done, and whether what was due before today is done. Quantities of different
// units are never added up.
function weekPlan(desk) {
  if (!desk) return null;
  const { s, day, deps } = desk.scopes[0],
    weekday = (new Date(day).getUTCDay() + 6) % 7,
    from = offset(day, -weekday),
    to = offset(from, 6),
    calendar = calendarFor(deps, s.c),
    out = [];
  for (const g of desk.scopes) {
    const days = Array.from({ length: 7 }, (_, n) => offset(from, n)).filter(
        (d) => calendar.isWorkingDay({ project: g.projectId }, d),
      ),
      gone = days.filter((d) => d < day).length,
      band = optionOf(s, g.projectId, "site.plan_band_pct"),
      { where, args } = visibleItems([g]),
      rows = run(
        s,
        "all",
        `SELECT coalesce(i.activity_id,i.title) AS k,i.unit,max(coalesce(i.wbs_code,(SELECT a.wbs_code FROM plan_activities a WHERE a.id=i.activity_id))) AS wbs,max(i.reference) AS last,sum(i.planned_milli) AS planned,sum(coalesce(i.actual_milli,0)) AS done,
          sum(CASE WHEN coalesce(i.day,i.due_on)<:day THEN i.planned_milli ELSE 0 END) AS due
         FROM site_work_items i WHERE ${where} AND i.kind='PLAN' AND i.state<>'REJECTED' AND i.planned_milli>0 AND coalesce(i.day,i.due_on) BETWEEN :from AND :to
         GROUP BY 1,2 ORDER BY 1`,
        { ...args, c: s.c, me: g.actor.userId, day, from, to },
      );
    for (const r of rows) {
      const item = s.one(
        "SELECT title,crew,crew_needed FROM site_work_items WHERE company_id=? AND project_id=? AND reference=?",
        s.c,
        g.projectId,
        r.last,
      );
      const doneBp = Math.round((r.done * 10000) / r.planned);
      out.push({
        projectId: g.projectId,
        wbs: r.wbs,
        title: item.title,
        unit: r.unit,
        plannedMilli: r.planned,
        doneMilli: r.done,
        doneBp,
        goneBp: days.length ? Math.round((gone * 10000) / days.length) : 0,
        word: planWord(
          doneBp,
          Math.round((r.due * 10000) / r.planned),
          band,
        ),
        crew: item.crew,
        crewNeeded: item.crew_needed,
      });
    }
  }
  return { from, to, rows: out };
}

// ---------- labour ----------
// Who was at the site on the last day that has a paper of labour, up to today.
function labourPart(scopes) {
  const own = open(scopes, labourView, labourFlag);
  if (!own.length) return null;
  return own.map((g) => {
    const live =
        "company_id=? AND project_id=? AND state IN ('SUBMITTED','APPROVED') AND reversed_at IS NULL AND replaces_id IS NULL AND deleted_at IS NULL",
      last = g.s.one(
        `SELECT max(day) AS day FROM site_daily_labour WHERE ${live} AND day<=?`,
        g.s.c,
        g.projectId,
        g.day,
      ).day,
      lines = last
        ? g.s.all(
            `SELECT l.category,l.headcount,l.needed,c.name AS firm FROM site_daily_labour_lines l JOIN site_daily_labour h ON h.id=l.labour_id
             LEFT JOIN ctr_subcontractors f ON f.id=l.subcontractor_id LEFT JOIN mdm_catalog c ON c.id=f.partner_id
             WHERE h.company_id=? AND h.project_id=? AND h.day=? AND h.state IN ('SUBMITTED','APPROVED') AND h.reversed_at IS NULL AND h.replaces_id IS NULL AND h.deleted_at IS NULL AND l.deleted_at IS NULL`,
            g.s.c,
            g.projectId,
            last,
          )
        : [],
      people = (category) =>
        sum(
          lines.filter((l) => l.category === category),
          (l) => l.headcount,
        ),
      firms = [
        ...Map.groupBy(
          lines.filter((l) => l.category === "SUBCONTRACTOR"),
          (l) => l.firm,
        ),
      ].map(([firm, list]) => {
        const present = sum(list, (l) => l.headcount),
          committed = sum(list, (l) => l.needed ?? 0);
        return {
          firm,
          present,
          committed,
          shortBp:
            committed > present
              ? Math.round(((committed - present) * 10000) / committed)
              : 0,
        };
      });
    return {
      projectId: g.projectId,
      day: last,
      staff: people("STAFF"),
      ours: people("OWN_GANG") + people("HIRED"),
      firms,
    };
  });
}
// Daily labour and measurement of today that are not sent: on a working day, or
// where a draft was begun.
function dueToday(scopes) {
  const parts = [
      [labourView, labourFlag, "site_daily_labour", "/site/labour"],
      [measureView, measureFlag, "site_daily_measure_sheets", "/site/measure"],
    ],
    out = [];
  let seen = false;
  for (const [right, flag, table, path] of parts)
    for (const g of open(scopes, right, flag)) {
      seen = true;
      const papers = g.s.all(
          `SELECT state FROM ${table} WHERE company_id=? AND project_id=? AND day=? AND deleted_at IS NULL`,
          g.s.c,
          g.projectId,
          g.day,
        ),
        working = calendarFor(g.deps, g.s.c).isWorkingDay(
          { project: g.projectId },
          g.day,
        );
      if (papers.some((p) => p.state !== "DRAFT") || (!working && !papers.length))
        continue;
      const dueTime = optionOf(g.s, g.projectId, "site.daily_entry_due_time");
      out.push({
        projectId: g.projectId,
        path,
        dueTime,
        late:
          Date.parse(instant(g.deps)) >
          Date.parse(g.day + "T" + dueTime + ":00+05:30"),
      });
    }
  return seen ? out : null;
}
const waitingSheets = (own) =>
  own.length
    ? own[0].s.all(
        `SELECT id,project_id,reference FROM site_daily_measure_sheets WHERE company_id=? AND project_id ${within} AND state='SUBMITTED' AND deleted_at IS NULL ORDER BY day,reference`,
        own[0].s.c,
        json(codes(own)),
      )
    : [];
// The open hindrances with their days, by cause.
function hindrances(scopes) {
  const own = open(scopes, hindranceView, hindranceFlag).filter((g) =>
    optionOf(g.s, g.projectId, "site.opt.hindrance"),
  );
  if (!own.length) return null;
  const rows = own.flatMap((g) =>
    g.s
      .all(
        "SELECT * FROM site_hindrances WHERE company_id=? AND project_id=? AND state='OPEN' AND deleted_at IS NULL ORDER BY from_at",
        g.s.c,
        g.projectId,
      )
      .map((h) => ({
        reference: h.reference,
        projectId: g.projectId,
        cause: h.cause,
        causeWord: hindranceCauses[h.cause],
        days: daysOf({ ...g }, h).days.length,
        since: indiaDay(h.from_at),
      })),
  );
  return {
    rows,
    causes: [...Map.groupBy(rows, (h) => h.causeWord)].map(([cause, list]) => ({
      cause,
      count: list.length,
    })),
    days: Math.max(0, ...rows.map((h) => h.days)),
  };
}

// ---------- requisitions ----------
// Whether a line of a waiting requisition is outside the approved material plan of
// the month that it is needed in.
function outsidePlan(g, id) {
  return g.s
    .all(
      `SELECT l.rowid,l.wbs_code,l.unit,l.quantity_milli,i.id,i.name,r.need_by FROM inv_requisition_lines l JOIN inv_requisitions r ON r.id=l.requisition_id JOIN mdm_items i ON i.id=l.item_id
       WHERE l.company_id=? AND l.requisition_id=? AND l.deleted_at IS NULL`,
      g.s.c,
      id,
    )
    .some(
      (l) =>
        !inPlan(g, {
          item: l,
          wbsCode: l.wbs_code,
          resource: l.name,
          unit: l.unit,
          milli: l.quantity_milli,
          needBy: l.need_by,
          rowid: l.rowid,
        }).inPlan,
    );
}

// ---------- what needs a decision ----------
function decisions(comparison, week, labour, requests, desk) {
  const out = [];
  for (const line of comparison.lines) {
    const behind =
      line.planWord === "BEHIND" &&
      line.plannedMilli > 0 &&
      line.behindMilli * 10 > line.plannedMilli;
    if (behind) {
      const own = week?.rows.find(
          (r) =>
            r.projectId === line.projectId &&
            r.wbs === line.wbs &&
            r.unit === line.unit,
        ),
        short = labour
          ?.find((x) => x.projectId === line.projectId)
          ?.firms.find((f) => f.shortBp > 0);
      out.push({
        id: "behind-" + line.id,
        kind: "BEHIND",
        projectId: line.projectId,
        wbs: line.wbs,
        name: line.name,
        unit: line.unit,
        doneMilli: line.doneMilli,
        plannedMilli: line.plannedMilli,
        week: own
          ? {
              title: own.title,
              doneMilli: own.doneMilli,
              plannedMilli: own.plannedMilli,
              goneBp: own.goneBp,
            }
          : null,
        short: short ?? null,
        link: link(workHomePath, { project: line.projectId }),
      });
    }
    if (["CLOSE", "OVER"].includes(line.budgetWord))
      out.push({
        id: "budget-" + line.id,
        kind: line.budgetWord,
        projectId: line.projectId,
        wbs: line.wbs,
        name: line.name,
        usedBp: line.usedBp ?? null,
        link: link(workHomePath, { project: line.projectId }),
      });
  }
  for (const r of requests)
    out.push({
      id: "request-" + r.id,
      kind: "REQUEST",
      projectId: r.projectId,
      reference: r.reference,
      purpose: r.purpose,
      names: r.waitingWith,
      notInPlan: outsidePlan(
        desk.scopes.find((g) => g.projectId === r.projectId),
        r.id,
      ),
      link: r.link ?? link("/site/requisitions", { project: r.projectId }),
    });
  return out;
}

// ---------- charts ----------
// Seven days up to today: work of the plan done against planned by project and
// unit, and the people at the site against those that were needed.
function charts(scopes, desk) {
  const day = scopes[0].day,
    days = Array.from({ length: 7 }, (_, n) => offset(day, n - 6)),
    work = [];
  if (desk) {
    const { where, args } = visibleItems(desk.scopes),
      { s } = desk.scopes[0];
    work.push(
      ...run(
        s,
        "all",
        `SELECT i.project_id AS projectId,i.unit,coalesce(i.day,i.due_on) AS day,sum(i.planned_milli) AS plannedMilli,sum(coalesce(i.actual_milli,0)) AS doneMilli
         FROM site_work_items i WHERE ${where} AND i.kind='PLAN' AND i.state<>'REJECTED' AND i.planned_milli>0 AND coalesce(i.day,i.due_on) BETWEEN :from AND :day
         GROUP BY 1,2,3 ORDER BY 1,2,3`,
        { ...args, c: s.c, me: desk.scopes[0].actor.userId, from: days[0], day },
      ),
    );
  }
  const own = open(scopes, labourView, labourFlag),
    crew = own.length
      ? own[0].s.all(
          `SELECT h.project_id AS projectId,h.day,sum(CASE WHEN l.needed IS NULL THEN 0 ELSE l.headcount END) AS present,sum(coalesce(l.needed,0)) AS needed
           FROM site_daily_labour h JOIN site_daily_labour_lines l ON l.labour_id=h.id AND l.deleted_at IS NULL
           WHERE h.company_id=? AND h.project_id ${within} AND h.day BETWEEN ? AND ? AND h.state IN ('SUBMITTED','APPROVED') AND h.reversed_at IS NULL AND h.replaces_id IS NULL AND h.deleted_at IS NULL
           GROUP BY 1,2 ORDER BY 1,2`,
          own[0].s.c,
          json(codes(own)),
          days[0],
          day,
        )
      : [];
  return { days, work, crew };
}

function load(deps, actor, scopes, asked) {
  const comparison = compare(scopes, {}),
    desk = deskPart(deps, actor, asked, scopes),
    week = weekPlan(desk),
    labour = labourPart(scopes),
    due = dueToday(scopes),
    stopped = hindrances(scopes),
    sheetsOf = open(scopes, measureView, measureFlag),
    waiting = waitingSheets(sheetsOf),
    reports = open(scopes, dprView, dprFlag),
    requests = desk
      ? unlessRefused(
          () =>
            listRequests(deps, {
              actor,
              query: { projectId: asked, state: "WAITING" },
            }).rows,
          [],
        ).filter((r) => codes(scopes).includes(r.projectId))
      : [],
    approvals = unlessRefused(
      () =>
        listApprovals(deps, {
          actor,
          query: { projectId: asked, waitingWith: "me" },
        }).counts.me,
      null,
    ),
    gang = open(scopes, costView, labourFlag).map((g) =>
      gangCost(g, g.day.slice(0, 7)),
    ),
    short = labour?.flatMap((p) =>
      p.firms.filter((f) => f.shortBp > 0).map((f) => ({ ...f, p: p.projectId })),
    ),
    worst = short?.length ? Math.max(...short.map((f) => f.shortBp)) : 0;
  const to = (path, query = {}) =>
    sitePageBuilt(path)
      ? link(path, { ...(asked !== "all" && { project: asked }), ...query })
      : null;
  const tile = (key, permission, formula, value, more = {}) => ({
    key,
    permission,
    formula,
    value,
    ...more,
  });
  const tiles = [
    desk &&
      tile(
        "items",
        deskView,
        "Work items of the desk that are not closed, of the work that you see",
        desk.counts.All,
        {
          overdue: desk.counts.Overdue,
          blocked: desk.counts.Blocked,
          link: to("/site/desk"),
          tone: desk.counts.Overdue ? "error" : "",
        },
      ),
    due &&
      tile(
        "due",
        workHomeView,
        "Daily labour and daily measurement of today that are not sent yet",
        due.length,
        {
          dueTime: due[0]?.dueTime ?? null,
          late: due.some((d) => d.late),
          link: to(due[0]?.path ?? "/site/labour"),
          tone: due.some((d) => d.late) ? "error" : "",
        },
      ),
    desk &&
      tile(
        "requests",
        deskView,
        "Requisitions of the work that are still open",
        openRequests(desk.scopes),
        { waiting: requests.length, link: to("/site/requisitions") },
      ),
    labour &&
      tile(
        "short",
        labourView,
        "Gangs of subcontractors with fewer people than promised, on the last day with a paper of labour",
        short.length,
        {
          shortBp: worst,
          day: labour.map((p) => p.day).sort().at(-1) ?? null,
          link: to("/site/labour"),
          tone: short.length ? "error" : "",
        },
      ),
    sheetsOf.length &&
      tile(
        "measure",
        measureView,
        "Sheets of the daily measurement that wait for their check or approval",
        waiting.length,
        { link: to("/site/measure") },
      ),
    week &&
      tile(
        "week",
        deskView,
        "Planned work of this week that is behind what was due before today",
        week.rows.filter((r) => r.word === "BEHIND").length,
        { of: week.rows.length, link: to("/site/planning") },
      ),
    stopped &&
      tile(
        "hindrances",
        hindranceView,
        "Hindrances that are open, and the days of the longest one",
        stopped.rows.length,
        {
          days: stopped.days,
          causes: stopped.causes,
          link: to("/site/hindrances"),
          tone: stopped.rows.length ? "error" : "",
        },
      ),
    reports.length &&
      tile(
        "reports",
        dprView,
        "Daily progress reports that are sent and not approved yet",
        reports[0].s.one(
          `SELECT count(*) n FROM site_dprs WHERE company_id=? AND project_id ${within} AND state='SUBMITTED' AND deleted_at IS NULL`,
          reports[0].s.c,
          json(codes(reports)),
        ).n,
        { link: to("/site/dprs") },
      ),
    gang.length &&
      tile(
        "gang",
        costView,
        "Cost of our gangs and hired labour on approved papers of this month, against the labour that the budget plans for the month",
        sum(gang, (x) => x.actualPaise),
        {
          unit: "paise",
          budgetPaise: gang.some((x) => x.budgetPaise == null)
            ? null
            : sum(gang, (x) => x.budgetPaise),
          tone: gang.some((x) => x.budgetWord === "OVER") ? "error" : "",
          link: to("/site/labour"),
        },
      ),
    tile(
      "behind",
      workHomeView,
      "Lines with work this month where less is done than planned to date",
      comparison.totals.behind,
      { of: comparison.lines.length, tone: comparison.totals.behind ? "error" : "" },
    ),
    approvals != null &&
      tile(
        "approvals",
        deskView,
        "Papers of Site work that wait for your check or approval",
        approvals,
        { link: to("/site/approvals", { tab: "me" }) },
      ),
  ].filter(Boolean);
  return {
    extra: {
      seesMoney: comparison.seesMoney,
      comparison: {
        lines: comparison.lines,
        totals: comparison.totals,
        from: comparison.from,
        to: comparison.to,
      },
      gang,
      labour,
      week,
      decisions: decisions(comparison, week, labour, requests, desk),
      chipCounts: desk?.counts ?? null,
      byProject: {},
    },
    tiles,
    chips: desk
      ? workChips.map((key) => ({ key: key.toLowerCase(), count: desk.counts[key] }))
      : [],
    work: desk?.work ?? [],
    chart: charts(scopes, desk),
  };
}

// GET /api/v1/site/work-home
export function getWorkHome(deps, { actor, query: q = {} }) {
  const asked = q.projectId || "all",
    scopes = workScopes(deps, actor, asked);
  return buildHome(actor, {
    module: "site",
    projectId: asked,
    deps,
    sections: {
      permission: workHomeView,
      projects: scopes.map((g) => ({ code: g.projectId, name: g.name })),
      clock: deps.clock,
      load: ({ projects }) =>
        load(
          deps,
          actor,
          scopes.filter((g) => projects.some((p) => p.code === g.projectId)),
          asked,
        ),
    },
  });
}
export const routes = [
  ["get", "/site/work-home", workHomeView, getWorkHome],
];
