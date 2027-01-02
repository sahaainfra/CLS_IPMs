// The one place that says how the work of a project stands: the plan (planned to
// date against done) beside the budget (budget against committed and actual), for
// each WBS line with work in the period. The dashboard asks here, and the later
// pages of Site work ask here too, so that a figure is the same everywhere.
//
// Done to date: certified before the ERP, plus the approved joint measurements of
// days that have no approved daily row, plus the approved daily measurement. Work
// that waits for an inspection does not count yet.
//
// Planned to date: where the activities of the baseline in force carry the whole
// quantity of the line, the quantity of those that are due; else the share of the
// days of the baseline that have gone, of the quantity of the line.
import {
  workHomeFlag,
  workHomeView,
} from "../../../shared/site.js";
import { compareWays, costView, planWord } from "../../../shared/siteHome.js";
import { wordOf, projectLines } from "../ctr/budgetComparison.js";
import { settingOf } from "../ctr/values.js";
import { entries } from "../bud/ledger.js";
import { budgetInForce } from "../proc/service.js";
import { check, valid } from "../eng/validators.js";
import { dayOf } from "../engg/service.js";
import { frozen } from "../plan/revisions.js";
import { store, today } from "../updates/store.js";
import { optionOf } from "./options.js";
import { countedRows } from "./measures.js";
import { may, siteProjects } from "./service.js";
import { monthBudget } from "./labourBook.js";

const same = (a, b) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase(),
  json = (list) => JSON.stringify(list),
  sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0),
  within = (code, of) => code === of || code?.startsWith(of + "."),
  dayMs = 86400000;

export const workScopes = (deps, actor, asked, right = workHomeView) => {
  const s = store(deps, actor),
    day = today(deps);
  return siteProjects(deps, actor, asked, right, workHomeFlag).map((p) => ({
    deps,
    actor,
    s,
    day,
    projectId: p.code,
    name: p.name,
  }));
};

// The baseline in force: the approved dates of its activities, with the quantity
// that the schedule gives an activity. Null: there is no approved baseline.
function baselineOf(g) {
  const doc = g.s.one(
    "SELECT * FROM plan_documents WHERE company_id=? AND project_id=? AND kind='BASELINE' AND state='APPROVED' AND deleted_at IS NULL ORDER BY baseline_no DESC LIMIT 1",
    g.s.c,
    g.projectId,
  );
  if (!doc) return null;
  const quantities = new Map(
    g.s
      .all(
        "SELECT code,quantity_milli,unit FROM plan_activities WHERE company_id=? AND schedule_id=? AND deleted_at IS NULL",
        g.s.c,
        JSON.parse(doc.payload).schedule,
      )
      .map((a) => [a.code, a]),
  );
  return [...frozen(g, doc).values()]
    .filter((a) => !a.milestone && a.starts && a.finish)
    .map((a) => ({ ...a, ...quantities.get(a.code) }));
}
// Days of an activity from its start, both ends counted.
const daysTo = (from, to) =>
  Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / dayMs) + 1);
export function plannedOf(activities, wbs, unit, quantityMilli, asOf) {
  const own = (activities ?? []).filter((a) => within(a.wbs_code, wbs));
  if (!own.length || !quantityMilli) return null;
  const measured = own.filter((a) => a.quantity_milli && same(a.unit, unit));
  if (sum(measured, "quantity_milli") >= quantityMilli) {
    const due = Math.min(
      quantityMilli,
      sum(
        measured.filter((a) => a.finish <= asOf),
        "quantity_milli",
      ),
    );
    return {
      milli: due,
      bp: Math.round((due * 10000) / quantityMilli),
      basis: "QUANTITY",
    };
  }
  let gone = 0,
    all = 0;
  for (const a of own) {
    const days = daysTo(a.starts, a.finish);
    all += days;
    gone += Math.min(days, daysTo(a.starts, asOf));
  }
  return (
    all > 0 && {
      milli: Math.round((quantityMilli * gone) / all),
      bp: Math.round((gone * 10000) / all),
      basis: "TIME",
    }
  );
}

// The approved daily rows up to a day that count.
function dailyRows(g, to) {
  return countedRows(
    g,
    g.s.all(
      `SELECT r.*,a.title AS activity FROM site_daily_measures r LEFT JOIN plan_activities a ON a.id=r.activity_id
       WHERE r.company_id=? AND r.project_id=? AND r.state='APPROVED' AND r.day<=? AND json_extract(r.checks_json,'$.waits') IS NULL AND r.deleted_at IS NULL`,
      g.s.c,
      g.projectId,
      to,
    ),
  );
}
// The approved joint measurements of the days that have no approved daily row of
// the same work, activity and place.
const bookRows = (g, to) =>
  g.s.all(
    `SELECT l.work_order_item_id,l.activity_id,l.location,l.unit,m.measured_to AS day,a.title AS activity,
       l.quantity_milli*(CASE WHEN l.correction_of IS NOT NULL THEN -1 ELSE 1 END) AS quantity_milli
     FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id AND m.state='APPROVED' AND m.deleted_at IS NULL LEFT JOIN plan_activities a ON a.id=l.activity_id
     WHERE l.company_id=? AND l.project_id=? AND m.measured_to<=? AND l.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM site_daily_measures r WHERE r.work_order_item_id=l.work_order_item_id AND r.activity_id=l.activity_id AND r.location=l.location
        AND r.state='APPROVED' AND r.deleted_at IS NULL AND r.day BETWEEN m.measured_from AND m.measured_to)`,
    g.s.c,
    g.projectId,
    to,
  );

// The WBS codes with work in the period: measured work, sent or approved, and the
// work of our gangs on an approved paper of labour.
function workedCodes(g, from, to) {
  return g.s
    .all(
      `SELECT wbs_code AS code FROM site_daily_measures WHERE company_id=? AND project_id=? AND day BETWEEN ? AND ? AND state IN ('SUBMITTED','APPROVED') AND deleted_at IS NULL
       UNION SELECT json_extract(p.value,'$.wbsCode') FROM site_daily_labour h JOIN site_daily_labour_lines l ON l.labour_id=h.id AND l.deleted_at IS NULL, json_each(l.split_json) p
        WHERE h.company_id=? AND h.project_id=? AND h.day BETWEEN ? AND ? AND h.state='APPROVED' AND h.reversed_at IS NULL AND h.deleted_at IS NULL
       ORDER BY 1`,
      g.s.c,
      g.projectId,
      from,
      to,
      g.s.c,
      g.projectId,
      from,
      to,
    )
    .map((r) => r.code)
    .filter(Boolean);
}
// The quantity of a line and the items of the work orders that it counts. A budget
// line given as one lot has no quantity that is measured: then the largest item of
// its work orders stands for the work.
function measureOf(line, boq) {
  const items = line.items ?? [];
  if (line.budgetMilli && items.some((i) => same(i.unit, line.unit)))
    return {
      unit: line.unit,
      milli: line.budgetMilli,
      items: items.filter((i) => same(i.unit, line.unit)),
      basis: "BUDGET",
    };
  const main = [...items].sort((a, b) => b.amountPaise - a.amountPaise)[0];
  if (main)
    return {
      unit: main.unit,
      milli: main.orderMilli + main.pendingMilli,
      items: [main],
      basis: "ORDER",
    };
  return boq
    ? { unit: boq.unit, milli: boq.milli, items: [], basis: "BOQ" }
    : { unit: line.unit ?? null, milli: null, items: [], basis: null };
}
const boqOf = (g, code) => {
  const rows = g.s.all(
    `SELECT b.unit,sum(b.quantity_milli) AS milli FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.state='APPROVED' AND r.deleted_at IS NULL JOIN proj_wbs w ON w.id=b.wbs_id AND w.deleted_at IS NULL
     WHERE b.company_id=? AND b.project_id=? AND w.code=? AND b.deleted_at IS NULL GROUP BY b.unit`,
    g.s.c,
    g.projectId,
    code,
  );
  return rows.length === 1 ? rows[0] : null;
};
const wbsName = (g, code) =>
  g.s.one(
    "SELECT name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    code,
  )?.name ?? code;

// The lines of one project. `pieces` is every quantity that a line counts, with its
// activity and place, for the two other ways of looking.
function projectComparison(g, { from, to, wbs }) {
  const all = projectLines(g),
    codes = workedCodes(g, from, to).filter((c) => !wbs || within(c, wbs)),
    budget = budgetInForce(g).lines,
    warn = settingOf(g.s, g.projectId, "ctr.budget_warn_pct"),
    band = optionOf(g.s, g.projectId, "site.plan_band_pct"),
    baseline = baselineOf(g),
    daily = dailyRows(g, to),
    book = bookRows(g, to),
    ledger = entries(g),
    certified = new Map(
      g.s
        .all(
          "SELECT id,certified_milli FROM ctr_work_order_items WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
          g.s.c,
          g.projectId,
        )
        .map((i) => [i.id, i.certified_milli]),
    ),
    lines = [],
    pieces = [];
  for (const code of codes) {
    // The subcontract lines of the code: those that have work orders, or else all.
    const sub = all.filter((l) => l.wbs === code),
      ordered = sub.filter((l) => l.items.length),
      chosen = ordered.length ? ordered : sub;
    // Work of our own gangs only: the labour lines of the budget.
    if (!chosen.length) {
      const own = budget.filter(
        (l) => l.wbs_code === code && l.category === "LABOUR",
      );
      chosen.push({
        id: g.projectId + ":" + code,
        own: true,
        wbs: code,
        items: [],
        labour: own,
      });
    }
    chosen.forEach((line, n) => {
      const measure = measureOf(line, n === 0 ? boqOf(g, code) : null),
        itemIds = new Set(measure.items.map((i) => i.id)),
        fits = (r) => same(r.unit, measure.unit),
        // A daily row of a work order counts on the line of its item, and one of
        // our own gang on the first line of its code.
        counts = (r) =>
          fits(r) &&
          (r.work_order_item_id
            ? itemIds.has(r.work_order_item_id)
            : n === 0 && r.wbs_code === code),
        found = [
          ...[...itemIds]
            .filter((i) => certified.get(i))
            .map((i) => ({ milli: certified.get(i), before: true })),
          ...book
            .filter((r) => itemIds.has(r.work_order_item_id) && fits(r))
            .map(piece),
          ...daily.filter(counts).map(piece),
        ],
        doneMilli = measure.unit ? sum(found, "milli") : null,
        doneBp =
          measure.milli && doneMilli != null
            ? Math.round((doneMilli * 10000) / measure.milli)
            : null,
        planned = plannedOf(baseline, code, measure.unit, measure.milli, to),
        id = line.own ? line.id : line.id + "|" + g.projectId,
        money = line.own
          ? ownMoney(line, code, ledger, warn)
          : {
              budgetPaise: line.budgetPaise,
              committedPaise: line.orderPaise,
              pendingPaise: line.pendingPaise,
              actualPaise: line.billedPaise,
              balancePaise: line.leftPaise,
              usedBp: line.usedBp,
              budgetWord: line.word,
            };
      lines.push({
        id,
        projectId: g.projectId,
        wbs: code,
        name: wbsName(g, code),
        unit: measure.unit,
        quantityFrom: measure.basis,
        budgetMilli: measure.milli,
        plannedMilli: planned ? planned.milli : null,
        plannedBp: planned ? planned.bp : null,
        plannedFrom: planned ? planned.basis : null,
        doneMilli,
        doneBp,
        behindMilli:
          planned && doneMilli != null ? planned.milli - doneMilli : null,
        planWord: planWord(doneBp, planned ? planned.bp : null, band),
        ...money,
      });
      for (const p of found)
        pieces.push({
          ...p,
          line: id,
          projectId: g.projectId,
          wbs: code,
          unit: measure.unit,
        });
    });
  }
  return { lines, pieces };
}
const piece = (r) => ({
  milli: r.quantity_milli,
  day: r.day,
  activityId: r.activity_id,
  activity: r.activity ?? null,
  location: r.location || null,
});
// Our own work: what the ledger holds on the labour lines of the code.
function ownMoney(line, code, ledger, warn) {
  const budgetPaise = line.labour.length
      ? line.labour.reduce((n, l) => n + l.amount_paise, 0)
      : null,
    costs = new Set(line.labour.map((l) => l.cost_code)),
    held = (kind) =>
      sum(
        ledger.filter(
          (r) => r.kind === kind && r.wbs_code === code && costs.has(r.cost_code),
        ),
        "open",
      ),
    committedPaise = held("COMMITTED"),
    actualPaise = held("ACTUAL"),
    used = committedPaise + actualPaise;
  return {
    budgetPaise,
    committedPaise,
    pendingPaise: 0,
    actualPaise,
    balancePaise: budgetPaise == null ? null : budgetPaise - used,
    usedBp: budgetPaise ? Math.round((used * 10000) / budgetPaise) : null,
    budgetWord: wordOf(budgetPaise, used, warn),
  };
}

// Our gangs and hired labour: the cost of the approved papers of the month beside
// the labour that the approved budget planned for the month.
export function gangCost(g, month) {
  const cost = g.s.one(
    "SELECT coalesce(sum(amount_paise),0) AS n FROM site_daily_labour WHERE company_id=? AND project_id=? AND day BETWEEN ? AND ? AND state='APPROVED' AND reversed_at IS NULL AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    month + "-01",
    month + "-31",
  ).n;
  const { budget: budgetPaise } = monthBudget(g, month, cost);
  return {
    projectId: g.projectId,
    month,
    budgetPaise,
    actualPaise: cost,
    balancePaise: budgetPaise == null ? null : budgetPaise - cost,
    budgetWord:
      budgetPaise == null ? "MISSING" : cost > budgetPaise ? "OVER" : "WITHIN",
  };
}

const moneyKeys = [
  "budgetPaise",
  "committedPaise",
  "pendingPaise",
  "actualPaise",
  "balancePaise",
  "usedBp",
];
// Without the right to see the cost there is no amount, and the word stays.
function shown(row, seen) {
  if (seen) return row;
  const out = { ...row };
  for (const k of moneyKeys) delete out[k];
  return out;
}
const grouped = (pieces, by) =>
  [
    ...Map.groupBy(pieces, (p) =>
      [
        p.line,
        p.before ? "" : by === "activity" ? p.activityId : p.location,
        p.before ? "before" : "",
      ].join("|"),
    ),
  ].map(([id, own]) => {
    const [first] = own;
    return {
      id,
      projectId: first.projectId,
      wbs: first.wbs,
      unit: first.unit,
      before: !!first.before,
      label: first.before
        ? null
        : by === "activity"
          ? first.activity
          : first.location,
      doneMilli: sum(own, "milli"),
    };
  });

// Rows and totals for the projects of a person. The totals come from the lines,
// so they are the same for every way of looking.
export function compare(scopes, { by = "line", from, to, wbs = "" } = {}) {
  const day = scopes[0].day,
    period = { to: to ?? day, wbs };
  period.from = from ?? period.to.slice(0, 7) + "-01";
  const parts = scopes.map((g) => ({
      g,
      ...projectComparison(g, period),
      seen: may(g, costView),
    })),
    lines = parts.flatMap((p) => p.lines.map((l) => shown(l, p.seen))),
    seesAll = parts.every((p) => p.seen),
    units = [...Map.groupBy(lines.filter((l) => l.unit), (l) => l.unit)].map(
      ([unit, own]) => ({
        unit,
        budgetMilli: sum(own, "budgetMilli"),
        // A line without a baseline leaves the planned total open.
        plannedMilli: own.every((l) => l.plannedMilli != null)
          ? sum(own, "plannedMilli")
          : null,
        doneMilli: sum(own, "doneMilli"),
      }),
    );
  const totals = {
    units,
    behind: lines.filter((l) => l.planWord === "BEHIND").length,
    ...(seesAll &&
      Object.fromEntries(
        moneyKeys
          .filter((k) => k !== "usedBp")
          .map((k) => [k, sum(parts.flatMap((p) => p.lines), k)]),
      )),
  };
  return {
    by,
    from: period.from,
    to: period.to,
    seesMoney: seesAll,
    lines,
    rows:
      by === "line"
        ? lines
        : grouped(
            parts.flatMap((p) => p.pieces),
            by,
          ),
    totals,
  };
}

// GET /api/v1/site/work-comparison
export function getComparison(deps, { actor, query: q = {} }) {
  const scopes = workScopes(deps, actor, q.projectId),
    by = q.by || "line",
    now = scopes[0].day;
  check(
    compareWays.some(([k]) => k === by),
    422,
    "Choose how to add up",
  );
  check(!q.wbs || valid(q.wbs), 422, "Check the filters");
  const to = dayOf(q.to, "Check the date", { latest: now }) ?? now,
    from = dayOf(q.from, "Check the date") ?? undefined;
  check(!from || from <= to, 422, "Check the date");
  return {
    projects: scopes.map((g) => ({ code: g.projectId, name: g.name })),
    ...compare(scopes, { by, from, to, wbs: q.wbs }),
  };
}
export const routes = [
  ["get", "/site/work-comparison", workHomeView, getComparison],
];
