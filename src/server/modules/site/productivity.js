// What a gang puts out for each labour day and each machine hour, against the norm
// of the rate analysis. Reads only, and every figure comes from an approved paper:
// the measurement of the day, the labour of the day and the log of the machine.
// Nothing is stored, so a corrected paper never leaves an old figure behind.
//   A work that waits for its inspection is not counted, neither its quantity nor
//   its labour. Labour that stands on several works without saying how much on each
//   is not divided by this page; it says so.
import { paidLabour } from "../../../shared/site.js";
import {
  alertDays,
  alertOption,
  productivityFlag as flag,
  productivityOption,
  productivityView,
  unitKey,
} from "../../../shared/siteProductivity.js";
import { normBook } from "../est/norms.js";
import { share } from "../inv/posting.js";
import { budgetInForce } from "../proc/service.js";
import { offset, store, today } from "../updates/store.js";
import { optionOf } from "./options.js";
import { may, siteProjects } from "./service.js";
const million = 1000000;
// A project with the page switched on. What a later module asks with.
export function scopesOf(deps, actor, asked, right = productivityView) {
  const s = store(deps, actor);
  return siteProjects(deps, actor, asked, right, flag)
    .filter((p) => optionOf(s, p.code, productivityOption))
    .map((p) => ({ deps, actor, s, projectId: p.code, name: p.name, day: today(deps) }));
}
// ---------- the sources ----------
const measured = (g, from, to) =>
  g.s.all(
    `SELECT r.*,h.reference sheet_no,h.site_id,a.code activity_code,a.title activity,c.name firm
     FROM site_daily_measures r JOIN site_daily_measure_sheets h ON h.id=r.sheet_id AND h.state='APPROVED' AND h.deleted_at IS NULL
     JOIN plan_activities a ON a.id=r.activity_id LEFT JOIN ctr_subcontractors f ON f.id=r.subcontractor_id LEFT JOIN mdm_catalog c ON c.id=f.partner_id
     WHERE r.company_id=? AND r.project_id=? AND r.day BETWEEN ? AND ? AND r.quantity_milli>0 AND r.deleted_at IS NULL ORDER BY r.day,h.reference,r.rowid`,
    g.s.c,
    g.projectId,
    from,
    to,
  );
// The labour that an approved paper puts on a work, one part for each trade.
function labourParts(g, from, to) {
  return g.s
    .all(
      `SELECT l.*,h.day,h.site_id,h.reference paper_no FROM site_daily_labour_lines l JOIN site_daily_labour h ON h.id=l.labour_id AND h.state='APPROVED' AND h.reversed_at IS NULL AND h.deleted_at IS NULL
       WHERE l.company_id=? AND l.project_id=? AND h.day BETWEEN ? AND ? AND l.category<>'STAFF' AND l.deleted_at IS NULL ORDER BY h.reference,l.position`,
      g.s.c,
      g.projectId,
      from,
      to,
    )
    .flatMap((l) => {
      const split = JSON.parse(l.split_json);
      return split.map((p) => ({
        day: l.day,
        siteId: l.site_id,
        own: paidLabour.includes(l.category),
        subcontractorId: l.subcontractor_id,
        foreman: l.foreman_name,
        trade: l.trade,
        paperNo: l.paper_no,
        activityId: p.activityId ?? null,
        wbsCode: p.wbsCode ?? null,
        note: p.note ?? null,
        milli: p.manDaysMilli,
        // Hours after the day, in the part of this work.
        otMilli: l.man_days_milli
          ? share(l.ot_hours_milli ?? 0, p.manDaysMilli, l.man_days_milli)
          : 0,
      }));
    });
}
export const machineWorks = (g, from, to) =>
  g.s.all(
    `SELECT x.*,e.day,e.number log_no,m.name machine,m.code machine_code FROM site_productivity_machines x JOIN plant_entries e ON e.id=x.entry_id AND e.deleted_at IS NULL JOIN plant_machines m ON m.id=e.machine_id
     WHERE x.company_id=? AND x.project_id=? AND e.day BETWEEN ? AND ? AND x.deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM wf_instances w WHERE w.company_id=x.company_id AND w.doc_type='PLANT_LOG' AND w.doc_id=e.id AND w.status='APPROVED' AND w.deleted_at IS NULL) ORDER BY e.day,e.number`,
    g.s.c,
    g.projectId,
    from,
    to,
  );
export const chosenNorms = (g) =>
  g.s.all(
    "SELECT * FROM site_productivity_norms WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
// The rate of a trade or a machine in the budget in force. The budget names them
// as the rate analysis does; where it does not, the rate of the analysis stands.
function budgetRates(g) {
  const rates = new Map(
    budgetInForce(g)
      .lines.filter((l) => ["LABOUR", "EQUIPMENT"].includes(l.category) && l.rate_paise > 0)
      .map((l) => [[l.wbs_code, l.resource.toLowerCase(), unitKey(l.unit)].join("|"), l.rate_paise]),
  );
  return (wbsCode, line, unit) =>
    rates.get([wbsCode, line.label.toLowerCase(), unit].join("|")) ?? null;
}
// Paise for the days or hours above (or below) the norm, at the rates of the crew
// that the norm names. A minus is a saving.
function costOf(overMicro, lines, rateFor) {
  let paise = 0,
    all = 0,
    budget = true;
  for (const l of lines) {
    const rate = rateFor(l);
    budget &&= rate !== null;
    paise += share(l.micro, rate ?? l.ratePaise, 1);
    all += l.micro;
  }
  const size = share(share(paise, 1, all), Math.abs(overMicro), million);
  return { paise: overMicro < 0 ? -size : size, budget };
}
// ---------- the days ----------
const gangOf = (r) =>
  [r.day, r.site_id ?? "", r.activity_id, unitKey(r.unit), r.subcontractor_id ?? "", r.foreman_name ?? ""].join("|");
/**
 * One row for each day, work and gang of a project, with what was done, who did it
 * and the norm. `word` says why there is no comparison (gapWords).
 */
export function dailyRows(g, from, to) {
  const book = normBook(g.s, g.projectId),
    chosen = new Map(
      chosenNorms(g).map((n) => [n.wbs_code + "|" + unitKey(n.unit), n.analysis_code]),
    ),
    rateOf = may(g, "bud.ledger.view") ? budgetRates(g) : null,
    rows = [...Map.groupBy(measured(g, from, to), gangOf).values()].map((list) => {
      const [r] = list,
        crews = list.filter((x) => x.crew);
      return {
        projectId: g.projectId,
        day: r.day,
        siteId: r.site_id,
        activityId: r.activity_id,
        activityCode: r.activity_code,
        activity: r.activity,
        wbsCode: r.wbs_code,
        unit: r.unit,
        own: !r.subcontractor_id,
        subcontractorId: r.subcontractor_id,
        firm: r.firm,
        foreman: r.foreman_name,
        places: [...new Set(list.map((x) => x.location))],
        doneMilli: list.reduce((n, x) => n + x.quantity_milli, 0),
        sheets: [...new Set(list.map((x) => x.sheet_no))],
        // The people that the measurement itself names. On several rows they may be
        // the same people, so then they say nothing.
        crew: crews.length === 1 ? crews[0].crew : null,
        waits: list.some((x) => JSON.parse(x.checks_json).waits),
        labour: [],
        papers: [],
        otMilli: 0,
        machines: [],
        undivided: false,
      };
    }),
    byDay = Map.groupBy(rows, (r) => r.day),
    loose = [];
  for (const p of labourParts(g, from, to)) {
    const here = (byDay.get(p.day) ?? []).filter(
        (r) =>
          r.siteId === p.siteId &&
          r.own === p.own &&
          r.subcontractorId === (p.own ? null : p.subcontractorId) &&
          (p.activityId
            ? r.activityId === p.activityId
            : !!p.wbsCode && r.wbsCode === p.wbsCode),
      ),
      mine = here.filter((r) => p.foreman && r.foreman === p.foreman),
      fit = mine.length ? mine : here;
    if (!fit.length) loose.push(p);
    else if (fit.length > 1) for (const r of fit) r.undivided = true;
    else {
      const [r] = fit,
        same = r.labour.find((l) => l.trade === p.trade);
      if (same) same.milli += p.milli;
      else r.labour.push({ trade: p.trade, milli: p.milli });
      r.otMilli += p.otMilli;
      if (!r.papers.includes(p.paperNo)) r.papers.push(p.paperNo);
    }
  }
  for (const x of machineWorks(g, from, to)) {
    const fit = (byDay.get(x.day) ?? []).filter((r) => r.activityId === x.activity_id),
      machine = { machine: x.machine, code: x.machine_code, log: x.log_no, milli: x.hours_milli };
    // Work in two units under one activity: the hours belong to neither of them.
    if (new Set(fit.map((r) => unitKey(r.unit))).size !== 1) continue;
    // Two gangs on one work share the machine. Its hours stand once, against the
    // work of both, and no single gang is compared by them.
    const [r] = fit;
    r.machines.push(machine);
    r.machineDoneMilli = fit.reduce((n, f) => n + f.doneMilli, 0);
    r.machineShared = fit.length > 1;
    if (fit.some((f) => f.waits)) r.machineWaits = true;
  }
  return { rows: rows.map((r) => compared(r, { book, chosen, rateOf })), loose };
}
function compared(r, { book, chosen, rateOf }) {
  const { crew, undivided, waits, machineWaits, ...row } = r,
    fromPaper = r.labour.length > 0 && !undivided,
    // Where no paper says how many days this work took, the people that the
    // measurement names for it were there for the day.
    labour = fromPaper ? r.labour : crew ? [{ trade: null, milli: crew * 1000 }] : [],
    spentMilli = labour.reduce((n, l) => n + l.milli, 0),
    machineMilli = machineWaits ? 0 : r.machines.reduce((n, m) => n + m.milli, 0),
    { norm, source, word: normWord } = book.norm({
      wbsCode: r.wbsCode,
      unit: r.unit,
      day: r.day,
      chosen: chosen.get(r.wbsCode + "|" + unitKey(r.unit)),
    }),
    allowed = (doneMilli, micro) =>
      norm && micro ? share(doneMilli, micro, norm.basisMilli) : null,
    earnedMicro = spentMilli ? allowed(r.doneMilli, norm?.labourMicro) : null,
    machineEarnedMicro = machineMilli
      ? allowed(r.machineDoneMilli, norm?.machineMicro)
      : null,
    compares = !waits && (earnedMicro !== null || machineEarnedMicro !== null),
    costs = {};
  if (compares && rateOf) {
    if (earnedMicro !== null)
      costs.labour = costOf(spentMilli * 1000 - earnedMicro, norm.labour, (l) => rateOf(r.wbsCode, l, "day"));
    if (machineEarnedMicro !== null)
      costs.machine = costOf(machineMilli * 1000 - machineEarnedMicro, norm.machines, (l) => rateOf(r.wbsCode, l, "hour"));
  }
  return {
    ...row,
    labour,
    labourSource: !labour.length ? null : fromPaper ? "PAPER" : "CREW",
    spentMilli,
    earnedMicro,
    machineMilli,
    machineEarnedMicro,
    norm,
    normSource: source,
    counts: !waits,
    costs,
    word: waits
      ? "WAITS"
      : compares
        ? null
        : undivided
          ? "UNDIVIDED"
          : !spentMilli && !machineMilli
            ? "NO_LABOUR"
            : (normWord ?? "NORM_UNIT"),
  };
}
// ---------- the sums ----------
const keys = {
  activity: (r) => [r.projectId, r.activityId, unitKey(r.unit)],
  gang: (r) => [r.projectId, r.subcontractorId ?? "OWN", r.foreman ?? ""],
  subcontractor: (r) => [r.projectId, r.subcontractorId ?? "OWN"],
  day: (r) => [r.projectId, r.day],
  month: (r) => [r.projectId, r.day.slice(0, 7)],
  project: (r) => [r.projectId],
};
export const groupKeys = Object.keys(keys);
const sum = (list, key) => list.reduce((n, x) => n + (x[key] ?? 0), 0);
const bpOf = (earnedMicro, spentMilli) =>
  spentMilli ? share(earnedMicro, 10, spentMilli) : null;
// The sum of some rows. An output is told only where all of them are one work in
// one unit. The share of the norm adds up over works: the days that the norm allows
// for what was done, over the days that were spent. byGang: the rows are those of one
// gang, so a machine that several gangs shared tells nothing about it.
export function summed(list, byGang = false) {
  const counted = list.filter((r) => r.counts),
    work = counted.filter((r) => r.spentMilli),
    machine = counted.filter((r) => r.machineMilli && !(byGang && r.machineShared)),
    withNorm = work.filter((r) => r.earnedMicro !== null),
    machineNorm = machine.filter((r) => r.machineEarnedMicro !== null),
    alone =
      new Set(counted.map((r) => r.wbsCode + "|" + unitKey(r.unit))).size === 1
        ? counted[0].unit
        : null,
    spentMilli = sum(work, "spentMilli"),
    machineMilli = sum(machine, "machineMilli"),
    earned = sum(withNorm, "earnedMicro"),
    machineEarned = sum(machineNorm, "machineEarnedMicro"),
    labourBp = bpOf(earned, sum(withNorm, "spentMilli")),
    machineBp = bpOf(machineEarned, sum(machineNorm, "machineMilli")),
    trades = new Map(),
    words = new Map(),
    costs = counted
      .flatMap((r) => [r.costs.labour, !(byGang && r.machineShared) && r.costs.machine])
      .filter(Boolean);
  for (const r of work)
    for (const l of r.labour) trades.set(l.trade, (trades.get(l.trade) ?? 0) + l.milli);
  for (const r of list)
    if (r.word) words.set(r.word, (words.get(r.word) ?? 0) + 1);
  return {
    unit: alone,
    doneMilli: alone ? sum(counted, "doneMilli") : null,
    days: new Set(counted.map((r) => r.day)).size,
    spentMilli,
    otMilli: sum(work, "otMilli"),
    trades: [...trades].map(([trade, milli]) => ({ trade, milli })),
    machineMilli,
    outputMilli:
      alone && spentMilli ? share(sum(work, "doneMilli"), 1000, spentMilli) : null,
    normOutputMilli:
      alone && earned ? share(sum(withNorm, "doneMilli"), million, earned) : null,
    machineOutputMilli:
      alone && machineMilli ? share(sum(machine, "machineDoneMilli"), 1000, machineMilli) : null,
    machineNormMilli:
      alone && machineEarned
        ? share(sum(machineNorm, "machineDoneMilli"), million, machineEarned)
        : null,
    labourBp,
    machineBp,
    // The one figure of a row: by labour, and by the machine where no labour is compared.
    bp: labourBp ?? machineBp,
    costPaise: costs.length ? sum(costs, "paise") : null,
    costFromBudget: costs.every((c) => c.budget),
    words: [...words].map(([word, rows]) => ({ word, rows })),
  };
}
/**
 * The rows of dailyRows as groups, the lowest share of the norm first. oneGang: the
 * rows were narrowed to one gang or firm before.
 */
export function grouped(rows, by, { trendBy = "day", oneGang = false } = {}) {
  return [...Map.groupBy(rows, (r) => keys[by](r).join("|"))]
    .map(([id, list]) => {
      const [r] = list,
        gang = ["gang", "subcontractor"].includes(by),
        alone = gang || oneGang,
        total = summed(list, alone);
      return {
        id,
        projectId: r.projectId,
        ...(by === "activity" && {
          activityId: r.activityId,
          activityCode: r.activityCode,
          activity: r.activity,
          wbsCode: r.wbsCode,
          unit: r.unit,
          norm: list.at(-1).norm && normView(list.at(-1)),
          places: [...new Set(list.flatMap((x) => x.places))],
        }),
        ...(gang && {
          firm: r.firm,
          subcontractorId: r.subcontractorId,
        }),
        ...(by === "gang" && { foreman: r.foreman }),
        // A day names the papers that its figures come from.
        ...(by === "day" && {
          day: r.day,
          sources: [
            ...new Set(
              list.flatMap((x) => [
                ...x.sheets,
                ...(x.labourSource === "PAPER" ? x.papers : []),
                ...x.machines.map((m) => m.log),
              ]),
            ),
          ],
        }),
        ...(by === "month" && { month: r.day.slice(0, 7) }),
        ...total,
        trend: ["day", "month"].includes(by)
          ? []
          : [...Map.groupBy(list, (x) => (trendBy === "day" ? x.day : x.day.slice(0, 7)))]
              .map(([at, part]) => ({ at, ...summed(part, alone) }))
              .filter((x) => x.bp !== null || x.outputMilli !== null)
              .map((x) => ({ at: x.at, bp: x.bp, outputMilli: x.outputMilli })),
      };
    })
    .sort(
      ["day", "month"].includes(by)
        ? (a, b) => b.id.localeCompare(a.id)
        : (a, b) => (a.bp ?? Infinity) - (b.bp ?? Infinity) || a.id.localeCompare(b.id),
    );
}
const normView = (r) => ({
  code: r.norm.code,
  revision: r.norm.revision,
  title: r.norm.title,
  source: r.normSource,
});
// ---------- works below the limit for some days ----------
// The last days of work of an activity are all below the limit, and the last of
// them is not older than a week: older work cannot be helped any more.
export function lowWorks(g, rows = dailyRows(g, offset(g.day, -30), g.day).rows) {
  const limit = optionOf(g.s, g.projectId, alertOption) * 100;
  return grouped(rows, "activity")
    .map((a) => ({ ...a, last: a.trend.filter((x) => x.bp !== null).slice(-alertDays) }))
    .filter(
      (a) =>
        a.last.length === alertDays &&
        a.last.every((x) => x.bp < limit) &&
        a.last.at(-1).at >= offset(g.day, -7),
    )
    .map((a) => ({ ...a, limitPct: limit / 100 }));
}
