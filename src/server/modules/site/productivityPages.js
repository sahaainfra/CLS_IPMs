// The pages of the productivity: the table with its trend, the lowest works for the
// tile, the norm of each work, the machine hours by work, the concrete by place,
// the files of each list and the reminder on My day.
import { createHash } from "node:crypto";
import { fullDate } from "../../../shared/longDate.js";
import { measureCreate, settingsEdit } from "../../../shared/site.js";
import {
  alertOption,
  gapWords,
  noForeman,
  normSources,
  productivityFlag as flag,
  productivityOption,
  productivityPath,
  productivityReports,
  productivityView,
  unitKey,
} from "../../../shared/siteProductivity.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { ownReport } from "../core/ownedReports.js";
import { reportPaper } from "../core/reportPaper.js";
import { dayOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { normBook } from "../est/norms.js";
import { concreteSupply } from "../rmc/siteSupply.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { optionOf } from "./options.js";
import {
  chosenNorms,
  dailyRows,
  groupKeys,
  grouped,
  lowWorks,
  scopesOf,
  summed,
} from "./productivity.js";
import { activityOf, hasRole, may, siteScope } from "./service.js";
const longest = 366;
const scopes = (deps, actor, asked) => {
  const list = scopesOf(deps, actor, asked);
  check(list.length, 404, "Page unavailable");
  return list;
};
const one = (deps, actor, projectId, right) => {
  const g = siteScope(deps, actor, projectId, right, flag);
  check(may(g, productivityView), 403, "Site work access denied");
  check(optionOf(g.s, projectId, productivityOption), 404, "Page unavailable");
  return g;
};
// Monday of the week of a day.
const monday = (day) => offset(day, -((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7));
function period(q, day, first = monday(day)) {
  const to = dayOf(q.to, "Check the date", { latest: day }) ?? day,
    from = dayOf(q.from, "Check the date") ?? (first <= to ? first : monday(to));
  check(from <= to, 422, "The first day comes after the last one");
  check(offset(from, longest) >= to, 422, "Choose a year at most");
  return { from, to };
}
const people = (g) => ({ projectId: g.projectId, name: g.name });
// ---------- the table ----------
export function getProductivity(deps, { actor, query: q = {} }) {
  const list = scopes(deps, actor, q.projectId),
    [{ day, s }] = list,
    { from, to } = period(q, day),
    by = q.groupBy ?? "activity";
  check(groupKeys.includes(by), 422, "Choose how to group");
  const read = list.map((g) => ({ g, ...dailyRows(g, from, to) })),
    wanted = (r) =>
      (!q.activityId || r.activityId === q.activityId) &&
      (!q.gang || (r.foreman || noForeman) === q.gang) &&
      (!q.subcontractorId ||
        (r.subcontractorId ?? "OWN") === q.subcontractorId),
    rows = read.flatMap((r) => r.rows).filter(wanted),
    // A year of days is no picture: longer periods are drawn by month.
    trendBy = offset(from, 62) >= to ? "day" : "month",
    oneGang = !!(q.gang || q.subcontractorId),
    groups = grouped(rows, by, { trendBy, oneGang }),
    gangs = grouped(rows, "gang", { trendBy }).filter((x) => x.bp !== null),
    codes = JSON.stringify(list.map((g) => g.projectId));
  return {
    today: day,
    from,
    to,
    groupBy: by,
    trendBy,
    projects: list.map(people),
    limits: Object.fromEntries(
      list.map((g) => [g.projectId, optionOf(s, g.projectId, alertOption)]),
    ),
    // Where the person may see money in one project only, the other has none.
    money: list.some((g) => may(g, "bud.ledger.view")),
    rows: groups,
    total: summed(rows, oneGang),
    best: gangs.length > 1 ? gangs.at(-1) : null,
    worst: gangs.length > 1 ? gangs[0] : null,
    low: list.flatMap((g) => lowWorks(g)).filter((a) => wanted(a)).map(lowView),
    // Papers on their way: their work is not in the figures yet.
    waiting: s.one(
      "SELECT count(*) n FROM site_daily_measure_sheets WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND state='SUBMITTED' AND day BETWEEN ? AND ? AND deleted_at IS NULL",
      s.c,
      codes,
      from,
      to,
    ).n,
    loose: looseOf(read),
    last: rows.length
      ? null
      : s.one(
          "SELECT max(day) day FROM site_daily_measure_sheets WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND state='APPROVED' AND deleted_at IS NULL",
          s.c,
          codes,
        ).day,
  };
}
// Labour that stands on a work without a measured quantity on that day.
function looseOf(read) {
  const sums = new Map();
  for (const { g, loose } of read)
    for (const p of loose) {
      const key = [g.projectId, p.wbsCode, p.note, p.trade].join("|"),
        x = sums.get(key) ?? {
          projectId: g.projectId,
          wbsCode: p.wbsCode,
          note: p.note,
          trade: p.trade,
          milli: 0,
        };
      x.milli += p.milli;
      sums.set(key, x);
    }
  return [...sums.values()].sort((a, b) => b.milli - a.milli);
}
const lowView = (a) => ({
  projectId: a.projectId,
  activityId: a.activityId,
  activity: a.activity,
  limitPct: a.limitPct,
  last: a.last.map((x) => ({ day: x.at, bp: x.bp })),
});
// The lowest five works of the last seven days, for a dashboard.
export function getLowest(deps, { actor, query: q = {} }) {
  const list = scopes(deps, actor, q.projectId),
    [{ day }] = list,
    { from, to } = period(q, day, offset(day, -6)),
    groups = list
      .flatMap((g) => grouped(dailyRows(g, from, to).rows, "activity"))
      .filter((a) => a.bp !== null)
      .sort((a, b) => a.bp - b.bp);
  return {
    from,
    to,
    compared: groups.length,
    rows: groups.slice(0, 5).map((a) => ({
      projectId: a.projectId,
      activityId: a.activityId,
      activity: a.activity,
      unit: a.unit,
      bp: a.bp,
      outputMilli: a.outputMilli,
      normOutputMilli: a.normOutputMilli,
      limitPct: optionOf(list[0].s, a.projectId, alertOption),
    })),
  };
}
// ---------- the norm of each work ----------
const normShown = (a) => ({
  code: a.code,
  revision: a.revision,
  title: a.title,
  unit: a.unit,
  basisMilli: a.basisMilli,
  labour: a.labour.map(({ label, micro }) => ({ label, micro })),
  machines: a.machines.map(({ label, micro }) => ({ label, micro })),
  labourMicro: a.labourMicro,
  machineMicro: a.machineMicro,
  // Lines that are not in days or hours are named, never converted.
  others: [...a.labourOther, ...a.machineOther],
});
function normRows(g) {
  const { s, projectId } = g,
    book = normBook(s, projectId),
    chosen = new Map(
      chosenNorms(g).map((n) => [n.wbs_code + "|" + unitKey(n.unit), n]),
    ),
    works = s.all(
      `SELECT r.wbs_code,r.unit,count(DISTINCT r.activity_id) activities,max(r.day) last,(SELECT name FROM proj_wbs w WHERE w.company_id=r.company_id AND w.project_id=r.project_id AND w.code=r.wbs_code AND w.deleted_at IS NULL) name
       FROM site_daily_measures r JOIN site_daily_measure_sheets h ON h.id=r.sheet_id AND h.state IN ('SUBMITTED','APPROVED') AND h.deleted_at IS NULL
       WHERE r.company_id=? AND r.project_id=? AND r.wbs_code IS NOT NULL AND r.deleted_at IS NULL GROUP BY r.wbs_code,r.unit ORDER BY r.wbs_code,r.unit`,
      s.c,
      projectId,
    );
  return [...Map.groupBy(works, (w) => w.wbs_code + "|" + unitKey(w.unit))].map(
    ([key, list]) => {
      const [w] = list,
        own = chosen.get(key),
        found = book.norm({
          wbsCode: w.wbs_code,
          unit: w.unit,
          day: g.day,
          chosen: own?.analysis_code,
        });
      return {
        id: projectId + "|" + key,
        projectId,
        wbsCode: w.wbs_code,
        name: w.name,
        unit: w.unit,
        activities: list.reduce((n, x) => n + x.activities, 0),
        norm: found.norm && normShown(found.norm),
        source: found.source,
        word: found.word,
        chosen: own ? { code: own.analysis_code, version: own.version } : null,
        choices: book.choices(w.unit).map((a) => ({ code: a.code, title: a.title })),
      };
    },
  );
}
export function getNorms(deps, { actor, query: q = {} }) {
  const list = scopes(deps, actor, q.projectId);
  return {
    projects: list.map(people),
    canChoose: list.filter((g) => may(g, settingsEdit)).map((g) => g.projectId),
    rows: list.flatMap(normRows),
  };
}
// Which rate analysis is the norm of a work that the estimate does not name. Without
// a code the choice goes away again and the estimate speaks for itself.
export function putNorm(deps, { actor, body: b = {} }) {
  const g = one(deps, actor, b.projectId, settingsEdit),
    { s } = g;
  return atomic(deps.db, () => {
    const row = normRows(g).find(
      (w) => w.wbsCode === b.wbsCode && unitKey(w.unit) === unitKey(b.unit),
    );
    check(row, 422, "Choose a work that is measured");
    check(
      (row.chosen?.version ?? 0) === (b.version ?? 0),
      409,
      "This record changed. Read it again.",
    );
    const code = b.code ?? null,
      old = chosenNorms(g).find(
        (n) => n.wbs_code === row.wbsCode && unitKey(n.unit) === unitKey(row.unit),
      );
    check(
      code === null || (valid(code) && row.choices.some((c) => c.code === code)),
      422,
      "Choose a released rate analysis in the same unit",
    );
    if (code === null) {
      if (old) s.save("site_productivity_norms", { deleted_at: instant(deps) }, old);
    } else if (old?.analysis_code !== code)
      s.save(
        "site_productivity_norms",
        {
          project_id: g.projectId,
          wbs_code: row.wbsCode,
          unit: row.unit,
          analysis_code: code,
        },
        old,
      );
    return normRows(g).find((w) => w.id === row.id);
  });
}
// ---------- the hours of the machines ----------
const logs = (g, from, to, id = null) =>
  g.s.all(
    `SELECT e.id,e.number,e.day,e.shift,m.name machine,m.code machine_code,d.operator,coalesce(d.working_milli,CASE WHEN u.meter='HOUR' THEN e.closing_milli-e.opening_milli END) working_milli
     FROM plant_entries e JOIN plant_machines m ON m.id=e.machine_id LEFT JOIN plant_shift_details d ON d.id=e.id AND d.deleted_at IS NULL LEFT JOIN plant_machine_units u ON u.id=e.machine_id AND u.deleted_at IS NULL
     WHERE e.company_id=? AND e.project_id=? AND e.kind='logs' AND e.day BETWEEN ? AND ? AND e.closing_milli IS NOT NULL AND e.deleted_at IS NULL ${id ? "AND e.id=?" : ""}
      AND EXISTS (SELECT 1 FROM wf_instances w WHERE w.company_id=e.company_id AND w.doc_type='PLANT_LOG' AND w.doc_id=e.id AND w.status='APPROVED' AND w.deleted_at IS NULL) ORDER BY e.day DESC,e.number`,
    g.s.c,
    g.projectId,
    from,
    to,
    ...(id ? [id] : []),
  );
const partsOf = (g, id) =>
  g.s.all(
    "SELECT x.*,a.title activity,a.code activity_code FROM site_productivity_machines x JOIN plan_activities a ON a.id=x.activity_id WHERE x.company_id=? AND x.entry_id=? AND x.deleted_at IS NULL ORDER BY x.created_at,x.rowid",
    g.s.c,
    id,
  );
// The works that were measured on a day: what a machine can have stood on.
const worksOn = (g, day) =>
  g.s.all(
    `SELECT DISTINCT a.id,a.code,a.title FROM site_daily_measures r JOIN site_daily_measure_sheets h ON h.id=r.sheet_id AND h.state IN ('SUBMITTED','APPROVED') AND h.deleted_at IS NULL JOIN plan_activities a ON a.id=r.activity_id
     WHERE r.company_id=? AND r.project_id=? AND r.day=? AND r.deleted_at IS NULL ORDER BY a.code`,
    g.s.c,
    g.projectId,
    day,
  );
function logView(g, e, works = worksOn(g, e.day)) {
  const parts = partsOf(g, e.id),
    given = parts.reduce((n, p) => n + p.hours_milli, 0);
  return {
    id: e.id,
    projectId: g.projectId,
    number: e.number,
    day: e.day,
    shift: e.shift,
    machine: e.machine,
    machineCode: e.machine_code,
    operator: e.operator,
    workingMilli: e.working_milli,
    givenMilli: given,
    parts: parts.map((p) => ({
      id: p.id,
      activityId: p.activity_id,
      activity: p.activity,
      activityCode: p.activity_code,
      hoursMilli: p.hours_milli,
      // The page sends back what it saw, so that nobody writes over another person.
      version: p.version,
    })),
    works,
  };
}
export function getMachines(deps, { actor, query: q = {} }) {
  const list = scopes(deps, actor, q.projectId),
    { from, to } = period(q, list[0].day);
  return {
    from,
    to,
    projects: list.map(people),
    canWrite: list.filter((g) => may(g, measureCreate)).map((g) => g.projectId),
    rows: list.flatMap((g) => {
      const seen = new Map(),
        worksFor = (day) => {
          if (!seen.has(day)) seen.set(day, worksOn(g, day));
          return seen.get(day);
        };
      return logs(g, from, to).map((e) => logView(g, e, worksFor(e.day)));
    }),
  };
}
// The hours of one log on the works of its day, all of them in one save. `known` are
// the parts that the page showed, each as id:version.
export function putMachine(deps, { actor, params, body: b = {} }) {
  const entry = store(deps, actor).find("plant_entries", String(params.id ?? ""));
  check(
    entry?.kind === "logs" &&
      can(actor, productivityView, { projectId: entry.project_id }),
    404,
    "Record not found",
  );
  const g = one(deps, actor, entry.project_id, measureCreate),
    { s } = g,
    [log] = logs(g, entry.day, entry.day, entry.id);
  check(log, 409, "The machine log is not approved yet");
  check(log.working_milli, 422, "This log has no working hours");
  check(
    Array.isArray(b.parts) &&
      b.parts.length <= 20 &&
      b.parts.every((p) => Number.isSafeInteger(p?.hoursMilli) && p.hoursMilli > 0),
    422,
    "Enter the hours of each work",
  );
  return atomic(deps.db, () => {
    const old = partsOf(g, entry.id),
      works = worksOn(g, entry.day);
    check(
      Array.isArray(b.known) &&
        JSON.stringify([...b.known].sort()) ===
          JSON.stringify(old.map((p) => p.id + ":" + p.version).sort()),
      409,
      "This record changed. Read it again.",
    );
    for (const p of b.parts) activityOf(g, p.activityId);
    check(
      b.parts.every((p) => works.some((w) => w.id === p.activityId)),
      422,
      "Choose a work that was measured on this day",
    );
    check(
      new Set(b.parts.map((p) => p.activityId)).size === b.parts.length,
      422,
      "Each work stands once",
    );
    check(
      b.parts.reduce((n, p) => n + p.hoursMilli, 0) <= log.working_milli,
      422,
      "More hours than the machine worked",
    );
    for (const p of old)
      if (!b.parts.some((x) => x.activityId === p.activity_id))
        s.save("site_productivity_machines", { deleted_at: instant(deps) }, saved(s, p));
    for (const p of b.parts) {
      const was = old.find((x) => x.activity_id === p.activityId);
      if (was?.hours_milli !== p.hoursMilli)
        s.save(
          "site_productivity_machines",
          {
            project_id: g.projectId,
            entry_id: entry.id,
            activity_id: p.activityId,
            hours_milli: p.hoursMilli,
          },
          was ? saved(s, was) : undefined,
        );
    }
    return logView(g, log);
  });
}
const saved = (s, p) => s.find("site_productivity_machines", p.id);
// ---------- concrete by place ----------
export function getConcrete(deps, { actor, query: q = {} }) {
  const list = scopes(deps, actor, q.projectId),
    // A request is for a day to come, so the period may end after today.
    { from, to } = concretePeriod(q, list[0].day),
    all = list.flatMap((g) => concreteSupply(g.s, g.projectId, { from, to })),
    rows = all.filter((r) => !q.place || r.place === q.place),
    demand = rows.filter((r) => r.approved),
    total = (key, of = rows) => of.reduce((n, r) => n + r[key], 0);
  return {
    from,
    to,
    projects: list.map(people),
    places: [...new Set(all.map((r) => r.place))].sort(),
    place: q.place || "",
    rows,
    total: {
      demandMilli: total("demandMilli"),
      receivedMilli: total("receivedMilli", demand),
      onWayMilli: total("onWayMilli", demand),
      toComeMilli: total("toComeMilli", demand),
      notTakenMilli: total("notTakenMilli", demand),
      overMilli: total("overMilli", demand),
      backMilli: total("backMilli"),
      notApprovedMilli: total(
        "askedMilli",
        rows.filter((r) => !r.approved),
      ),
    },
  };
}
function concretePeriod(q, day) {
  const from = dayOf(q.from, "Check the date") ?? monday(day),
    to = dayOf(q.to, "Check the date") ?? offset(from, 13);
  check(from <= to, 422, "The first day comes after the last one");
  check(offset(from, longest) >= to, 422, "Choose a year at most");
  return { from, to };
}
// ---------- Excel and PDF ----------
const text = (key, label, width = 14) => ({ key, label, width, type: "text" }),
  money = (key, label, width = 14) => ({ key, label, width, type: "money" }),
  three = (milli) => (milli === null ? "" : (milli / 1000).toFixed(3)),
  share = (bp) => (bp === null ? "" : (bp / 100).toFixed(1) + " %"),
  hours = (micro) => (micro / 1000000).toFixed(3);
const labels = {
  activity: ["Activity", (r) => r.activity],
  gang: ["Gang", (r, t) => [r.foreman, r.firm ?? t("Our gang")].filter(Boolean).join(", ")],
  subcontractor: ["Subcontractor", (r, t) => r.firm ?? t("Our gang")],
  day: ["Day", (r) => fullDate(r.day)],
  month: ["Month", (r) => r.month],
  project: ["Project", (r) => r.projectId],
};
const makers = {
  output(deps, actor, q, t) {
    const d = getProductivity(deps, { actor, query: q }),
      [head, name] = labels[d.groupBy];
    return {
      ...d,
      columns: [
        text("project", "Project", 10),
        text("name", head, 34),
        text("done", "Done", 12),
        text("unit", "Unit", 8),
        text("days", "Labour days", 10),
        text("output", "For a labour day", 12),
        text("norm", "Norm", 12),
        text("share", "Of the norm", 10),
        text("gap", "Gap", 10),
        text("hours", "Machine hours", 10),
        text("machine", "For a machine hour", 12),
        text("machineNorm", "Norm of the machine", 12),
        text("machineShare", "Machine, of the norm", 10),
        money("cost", "Cost of the gap"),
        text("note", "Note", 28),
      ],
      list: d.rows.map((r) => ({
        project: r.projectId,
        name: name(r, t),
        done: three(r.doneMilli),
        unit: r.unit ?? "",
        days: three(r.spentMilli),
        output: three(r.outputMilli),
        norm: three(r.normOutputMilli),
        share: share(r.labourBp),
        gap: r.labourBp === null ? "" : share(10000 - r.labourBp),
        hours: three(r.machineMilli),
        machine: three(r.machineOutputMilli),
        machineNorm: three(r.machineNormMilli),
        machineShare: share(r.machineBp),
        cost: r.costPaise,
        note: r.words.map((w) => `${t(gapWords[w.word])}: ${w.rows}`).join(", "),
      })),
      // What the file was made of: the question of the page, with its period.
      filters: pick({ ...q, groupBy: d.groupBy }, ["groupBy", "activityId", "gang", "subcontractorId"]),
    };
  },
  norms(deps, actor, q, t) {
    const d = getNorms(deps, { actor, query: q });
    return {
      columns: [
        text("project", "Project", 10),
        text("code", "WBS code", 16),
        text("name", "Work", 30),
        text("unit", "Unit", 8),
        text("norm", "Rate analysis", 30),
        text("labour", "Labour days", 36),
        text("machines", "Machine hours", 30),
        text("source", "Source", 20),
      ],
      list: d.rows.map((r) => ({
        project: r.projectId,
        code: r.wbsCode,
        name: r.name ?? "",
        unit: r.unit,
        norm: r.norm ? `${r.norm.code}, ${r.norm.title}` : t(gapWords[r.word]),
        labour: normLines(r.norm, "labour"),
        machines: normLines(r.norm, "machines"),
        source: r.source ? t(normSources[r.source]) : "",
      })),
      filters: {},
    };
  },
  machines(deps, actor, q) {
    const d = getMachines(deps, { actor, query: q });
    return {
      ...d,
      columns: [
        text("project", "Project", 10),
        text("day", "Day", 14),
        text("number", "Number", 12),
        text("machine", "Machine", 24),
        text("hours", "Working hours", 12),
        text("work", "Work", 34),
        text("part", "Hours on this work", 12),
      ],
      list: d.rows.flatMap((r) =>
        (r.parts.length ? r.parts : [null]).map((p) => ({
          project: r.projectId,
          day: fullDate(r.day),
          number: r.number,
          machine: [r.machine, r.machineCode].join(", "),
          hours: three(r.workingMilli),
          work: p?.activity ?? "",
          part: p ? three(p.hoursMilli) : "",
        })),
      ),
      filters: {},
    };
  },
  concrete(deps, actor, q, t) {
    const d = getConcrete(deps, { actor, query: q });
    return {
      ...d,
      columns: [
        text("project", "Project", 10),
        text("place", "Place", 28),
        text("number", "Request", 12),
        text("day", "Day", 14),
        text("grade", "Grade", 8),
        text("demand", "Approved m³", 12),
        text("received", "Received m³", 12),
        text("way", "On the way m³", 12),
        text("rest", "To come m³", 12),
        text("back", "Sent back m³", 12),
        text("note", "Note", 24),
      ],
      list: d.rows.map((r) => ({
        project: r.projectId,
        place: r.place,
        number: r.number,
        day: fullDate(r.day),
        grade: r.grade ?? "",
        demand: r.approved ? three(r.demandMilli) : "",
        received: three(r.receivedMilli),
        way: three(r.onWayMilli),
        rest: three(r.toComeMilli),
        back: three(r.backMilli),
        note: [
          !r.approved && t("Not approved") + " " + three(r.askedMilli),
          r.notTakenMilli > 0 && t("Closed with less") + " " + three(r.notTakenMilli),
          r.overMilli > 0 && t("More than asked") + " " + three(r.overMilli),
        ]
          .filter(Boolean)
          .join(", "),
      })),
      filters: pick(q, ["place"]),
    };
  },
};
const pick = (q, names) =>
  Object.fromEntries(names.filter((k) => q[k]).map((k) => [k, String(q[k])]));
const normLines = (norm, key) =>
  norm
    ? norm[key]
        .map((l) => `${l.label} ${hours(l.micro)}`)
        .concat(norm[key].length ? [`/ ${three(norm.basisMilli)} ${norm.unit}`] : [])
        .join(", ")
    : "";
export function productivityReport(deps, actor, key, q = {}) {
  const report = productivityReports.find((r) => r.key === key);
  check(report, 404, "Unknown report");
  const t = (words) => say(actor.language, words),
    made = makers[key](deps, actor, q, t),
    chosen = scopes(deps, actor, q.projectId),
    columns = made.columns.filter(
      (c) => c.type !== "money" || made.list.some((r) => r[c.key] !== null),
    ),
    result = {
      key,
      logKey: report.logKey,
      title: report.title,
      projectId: q.projectId && q.projectId !== "all" ? q.projectId : "all",
      asOf: chosen[0].day,
      ...(made.from && { from: made.from, to: made.to }),
      filters: made.filters,
      columns,
      rows: made.list.map((r) => Object.fromEntries(columns.map((c) => [c.key, r[c.key]]))),
      totals: {},
      notes: chosen.map((g) => g.name).join(", "),
    };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
ownReport("siteProductivity", (deps, actor, logKey, q) =>
  productivityReport(
    deps,
    actor,
    productivityReports.find((r) => r.logKey === logKey)?.key,
    q,
  ),
);
function reportFile(deps, { actor, params, query: q = {} }) {
  check(["xlsx", "pdf"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(deps, actor, productivityReport(deps, actor, params.key, q), {
    format: q.format,
    view: q.view,
  });
}
// ---------- the reminder ----------
// The Construction Manager and the Project Manager read it as long as it is true.
registerMyDaySection("siteProductivity", (deps, actor, projectId) => {
  if (
    !can(actor, productivityView, { projectId }) ||
    !["CM", "PM"].some((role) => hasRole(actor, role, projectId)) ||
    !isEnabled(deps.db, flag, deps.config.mode, actor.companyId)
  )
    return 0;
  const s = store(deps, actor);
  if (!optionOf(s, projectId, productivityOption)) return 0;
  const low = lowWorks({ deps, actor, s, projectId, day: today(deps) });
  return (
    low.length && {
      title: "Productivity below the norm",
      permission: productivityView,
      rows: low.map((a) => ({
        id: "site-productivity-" + a.activityId,
        title: a.activity,
        project: projectId,
        detail: a.last
          .map((x) => `${fullDate(x.at)} ${(x.bp / 100).toFixed(1)} %`)
          .join(" · "),
        link: productivityPath + "?project=" + projectId,
      })),
    }
  );
});
export const routes = [
  ["get", "/site/productivity", productivityView, getProductivity],
  ["get", "/site/productivity/lowest", productivityView, getLowest],
  ["get", "/site/productivity/norms", productivityView, getNorms],
  ["put", "/site/productivity/norms", settingsEdit, putNorm],
  ["get", "/site/productivity/machines", productivityView, getMachines],
  ["put", "/site/productivity/machines/:id", measureCreate, putMachine],
  ["get", "/site/productivity/concrete", productivityView, getConcrete],
  ["get", "/site/productivity/reports/:key", productivityView, reportFile],
];
