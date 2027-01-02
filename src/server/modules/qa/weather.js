// The weather of a pour (qa.opt.pour_weather): the forecast for its place and hours, or
// what a person enters, or the weather of the site report of that day. Rain, heat and
// cold beyond the limits of the project are a warning: the Project Manager is told, and
// the pouring permission then needs the measures ticked, or a reason.
import { cardCheck, cardCreate, cardRelease, cardView, pourFlag } from "../../../shared/qa.js";
import { measuresFor, warningsOf, weatherMeasures, weatherSources, weatherWarnings } from "../../../shared/qaAdditions.js";
import { forecast, weatherSet } from "../core/weather.js";
import { check } from "../eng/validators.js";
import { listOf, textOf } from "../engg/service.js";
import { may, nameOf, sameVersion, wholeOf } from "../site/service.js";
import { atomic, instant, offset, store } from "../updates/store.js";
import { addition, needed } from "./additions.js";
import { indiaDay, midnight, momentOf, onlineOnly, qaRecord, sitePoints } from "./service.js";
const option = "qa.opt.pour_weather",
  table = "qa_pour_weather",
  hour = 3600000,
  // The hours that are read for a pour whose end nobody gave.
  pourHours = 12;
const latest = (g, cardId) =>
  g.s.one(
    `SELECT * FROM ${table} WHERE company_id=? AND pour_card_id=? AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT 1`,
    g.s.c,
    cardId,
  );
// The site report of the day of the pour, as long as nobody read or entered anything.
function siteLog(g, card) {
  const row = g.s.one(
    "SELECT day,weather,temperature_c FROM site_dprs WHERE company_id=? AND project_id=? AND day=? AND (weather IS NOT NULL OR temperature_c IS NOT NULL) AND deleted_at IS NULL ORDER BY scope='SITE' DESC,updated_at DESC LIMIT 1",
    g.s.c,
    g.projectId,
    indiaDay(card.poured_from ?? card.planned_at),
  );
  if (!row) return null;
  const wet = ["LIGHT_RAIN", "HEAVY_RAIN"].includes(row.weather),
    milli = row.temperature_c === null ? null : row.temperature_c * 1000;
  // It rains or it does not: the report gives no chance.
  return { rainPercent: row.weather === null ? null : wet ? 100 : 0, leastMilli: milli, mostMilli: milli };
}
const read = (row) => ({
  rainPercent: row.rain_percent,
  rainFrom: row.rain_from,
  rainTo: row.rain_to,
  leastMilli: row.least_milli,
  mostMilli: row.most_milli,
});
/** What stands on the card, or null where the option is off. */
export function weatherOf(g, card) {
  const limits = addition(g, option);
  if (!limits) return null;
  const row = latest(g, card.id),
    log = row ? null : siteLog(g, card),
    values = row ? read(row) : log && { ...log, rainFrom: null, rainTo: null },
    warnings = row ? JSON.parse(row.warnings_json) : values ? warningsOf(values, limits) : [],
    ticked = row ? JSON.parse(row.measures_json) : [],
    wanted = measuresFor(warnings),
    settled = wanted.every((k) => ticked.includes(k)),
    over = card.state === "POURED",
    mine = may(g, cardCreate) || may(g, cardCheck) || may(g, cardRelease);
  return {
    id: row?.id ?? null,
    version: row?.version ?? null,
    source: row?.source ?? (log ? "SITE_LOG" : null),
    sourceWord: weatherSources[row?.source ?? (log ? "SITE_LOG" : "")] ?? null,
    from: row?.from_at ?? card.poured_from ?? card.planned_at,
    to: row?.to_at ?? card.poured_to,
    ...(values ?? { rainPercent: null, rainFrom: null, rainTo: null, leastMilli: null, mostMilli: null }),
    limits: row ? JSON.parse(row.limits_json) : { rain: limits.rain, hot: limits.hot, cold: limits.cold },
    readAt: row?.created_at ?? null,
    warnings: warnings.map((key) => ({ key, word: weatherWarnings[key] })),
    measures: Object.entries(weatherMeasures)
      .filter(([key]) => wanted.includes(key) || ticked.includes(key))
      .map(([key, m]) => ({ key, text: m.text, needed: wanted.includes(key), ticked: ticked.includes(key) })),
    joint: row?.joint ?? null,
    settled: settled || !!row?.reason,
    reason: row?.reason ?? null,
    reasonBy: nameOf(g.s, row?.reason_by),
    toldTo: nameOf(g.s, row?.told_to),
    toldAt: row?.told_at ?? null,
    automatic: weatherSet(g.deps),
    can: { enter: !over && mine, tick: !over && !!row && warnings.length > 0 && mine },
  };
}
const taskOf = (id) => "qa-weather:" + id;
// A new reading. What was ticked stays, because the measures at the site stay.
function keep(g, card, source, { from, to, values }) {
  const limits = needed(g, option),
    before = latest(g, card.id),
    warnings = warningsOf(values, limits),
    pm = warnings.length ? g.s.role("PM", g.projectId) : null,
    id = g.s.save(table, {
      project_id: g.projectId,
      pour_card_id: card.id,
      source,
      from_at: from,
      to_at: to,
      rain_percent: values.rainPercent,
      rain_from: values.rainFrom ?? null,
      rain_to: values.rainTo ?? null,
      least_milli: values.leastMilli,
      most_milli: values.mostMilli,
      limits_json: JSON.stringify({ rain: limits.rain, hot: limits.hot, cold: limits.cold }),
      warnings_json: JSON.stringify(warnings),
      measures_json: before?.measures_json ?? "[]",
      joint: before?.joint ?? null,
      told_to: pm?.id ?? null,
      told_at: pm ? instant(g.deps) : null,
    });
  if (before) g.s.finish(taskOf(before.id));
  if (pm)
    g.s.assign(
      taskOf(id),
      pm.id,
      g.projectId,
      "qa",
      "Weather warning for a pour",
      [card.reference, card.title].join(" · "),
      indiaDay(card.planned_at),
      `/qa/pour-cards?id=${card.id}&project=${g.projectId}`,
      cardView,
    );
  return id;
}
function open(deps, r) {
  const { row, ...g } = qaRecord(deps, r.actor, "qa_pour_cards", r.params?.id, cardView, pourFlag);
  needed(g, option);
  check(may(g, cardCreate) || may(g, cardCheck) || may(g, cardRelease), 403, "Quality access denied");
  onlineOnly(r.body);
  check(row.state !== "POURED", 409, "This pour is over");
  return { g, row };
}
const degrees = (v) => {
  check(v === undefined || v === null || (Number.isSafeInteger(v) && v >= -50000 && v <= 70000), 422, "Check the temperature");
  return v ?? null;
};
export function getWeather(deps, { actor, params }) {
  const { row, ...g } = qaRecord(deps, actor, "qa_pour_cards", params?.id, cardView, pourFlag);
  needed(g, option);
  return {
    ...weatherOf(g, row),
    earlier: g.s
      .all(`SELECT * FROM ${table} WHERE company_id=? AND pour_card_id=? AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT 20 OFFSET 1`, g.s.c, row.id)
      .map((x) => ({ id: x.id, ...read(x), readAt: x.created_at, by: nameOf(g.s, x.created_by), sourceWord: weatherSources[x.source] })),
  };
}
// What a person read in the forecast of a newspaper, a phone or the weather office.
export function enterWeather(deps, r) {
  const { g, row } = open(deps, r),
    b = r.body ?? {},
    from = momentOf(b.from ?? row.planned_at, "Check the time of the pour"),
    to = momentOf(b.to, "Check the time of the pour"),
    rain = wholeOf(b.rainPercent, "Check the chance of rain", { needed: true, most: 100 }),
    leastMilli = degrees(b.leastMilli),
    mostMilli = degrees(b.mostMilli ?? b.leastMilli),
    wet = [b.rainFrom, b.rainTo].map((x) => (x ? momentOf(x, "Check the hours of the rain") : null));
  check(to > from, 422, "Check the time of the pour");
  check(mostMilli !== null, 422, "Check the temperature");
  check(leastMilli === null || leastMilli <= mostMilli, 422, "Check the temperature");
  check(!wet[0] === !wet[1] && (!wet[0] || wet[1] > wet[0]), 422, "Check the hours of the rain");
  return atomic(deps.db, () => {
    keep(g, row, "MANUAL", {
      from,
      to,
      values: { rainPercent: rain, rainFrom: wet[0], rainTo: wet[1], leastMilli: leastMilli ?? mostMilli, mostMilli },
    });
    return weatherOf(g, row);
  });
}
export function tickMeasures(deps, r) {
  const { g, row } = open(deps, r),
    b = r.body ?? {},
    w = latest(g, row.id);
  check(w && JSON.parse(w.warnings_json).length, 409, "There is no weather warning");
  sameVersion(w, b, () => weatherOf(g, row));
  const keys = listOf(b.measures, "Tick the measures", 10);
  check(keys.every((k) => Object.hasOwn(weatherMeasures, k)), 422, "Tick the measures");
  const joint = textOf(b.joint, "The text is too long", { most: 100 });
  check(!keys.includes("JOINT") || joint, 422, "Say where the pour can stop");
  return atomic(deps.db, () => {
    g.s.save(table, { measures_json: JSON.stringify([...new Set(keys)]), joint }, w);
    return weatherOf(g, row);
  });
}
// The pouring permission, also from My approvals: a warning needs its measures, or the
// words of the Project Manager.
export function weatherGate(g, card, words) {
  const now = weatherOf(g, card);
  if (!now || !now.warnings.length || now.settled) return;
  const reason = textOf(words, "The text is too long", { most: 1000 });
  check(
    reason?.length >= 10,
    422,
    "Weather warning: tick the measures, or give the reason in 10 letters or more",
  );
  let w = latest(g, card.id);
  // The warning came from the site report: it is kept with the reason.
  if (!w) {
    const id = keep(g, card, "MANUAL", { from: now.from, to: now.to ?? new Date(Date.parse(now.from) + pourHours * hour).toISOString(), values: now });
    w = g.s.find(table, id);
  }
  g.s.save(table, { reason, reason_by: g.actor.userId }, w);
}
// The task of the Project Manager ends with the permission.
export const weatherDone = (g, card) => {
  const w = latest(g, card.id);
  if (w) g.s.finish(taskOf(w.id));
};
// Every three hours the forecast of the pours of the next three days.
export async function readForecasts(deps) {
  if (!weatherSet(deps)) return 0;
  const now = instant(deps),
    day = indiaDay(now);
  let read = 0;
  for (const card of deps.db
    .prepare(
      `SELECT c.* FROM qa_pour_cards c WHERE c.state IN ('DRAFT','SUBMITTED','RELEASED') AND c.planned_at>=? AND c.planned_at<? AND c.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM ${table} w WHERE w.pour_card_id=c.id AND w.created_at>? AND w.deleted_at IS NULL) ORDER BY c.planned_at LIMIT 50`,
    )
    .all(now, midnight(offset(day, 4)), new Date(Date.parse(now) - 3 * hour).toISOString())) {
    const actor = { companyId: card.company_id, userId: "scheduler" },
      g = { deps, actor, s: store(deps, actor), projectId: card.project_id, day },
      limits = addition(g, option),
      [at] = sitePoints(g);
    if (!limits || !at) continue;
    const from = card.planned_at,
      to = new Date(Date.parse(from) + pourHours * hour).toISOString(),
      values = await forecast(deps, { ...at, from, to }, limits);
    if (!values) continue;
    atomic(deps.db, () => keep(g, card, "FORECAST", { from, to, values }));
    read++;
  }
  return read;
}
// One question at a time; a service that does not answer stops nothing.
let asking = false;
export function scheduledWeather(deps) {
  if (asking || !weatherSet(deps)) return;
  asking = true;
  readForecasts(deps)
    .catch((e) => console.error("Weather of the pours failed", e.message))
    .finally(() => (asking = false));
}
export const routes = [
  ["get", "/qa/pour-cards/:id/weather", cardView, getWeather],
  ["post", "/qa/pour-cards/:id/weather", cardView, enterWeather, 201],
  ["post", "/qa/pour-cards/:id/weather/measures", cardView, tickMeasures],
];
