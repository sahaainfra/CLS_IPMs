import { todayIST } from "../../../shared/today.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";

// The one calendar of the company. Every module asks here whether a day is a
// working day. A government list never gives a day off by itself.
export const mainState = "MP";
export const officeSetting = "core.calendar.office_state";
export const working = ["WORKING", "NOT_DECIDED", "SITE_WORKS"];
const next = (day, n = 1) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
export const eachDay = (from, to) => {
  const days = [];
  for (let day = from; day <= to; day = next(day)) days.push(day);
  return days;
};

export function officeState(db, companyId) {
  return (
    db
      .prepare(
        "SELECT setting_value AS v FROM core_parameters WHERE company_id=? AND code=? AND state='Live' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
      )
      .get(companyId, officeSetting)?.v ?? mainState
  );
}

/**
 * A scope names one of: { person }, { site }, { project }, { state } or
 * { office: true }. An empty scope is the whole company.
 */
export function calendarFor({ db }, companyId) {
  const all = (sql, ...args) => db.prepare(sql).all(companyId, ...args);
  const cache = {};
  const once = (key, load) => (cache[key] ??= load());
  const projects = () =>
    once(
      "projects",
      () =>
        new Map(
          all(
            "SELECT code,name,state_code AS state FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
          ).map((p) => [p.code, p]),
        ),
    );
  const sites = () =>
    once(
      "sites",
      () =>
        new Map(
          all(
            "SELECT id,code,name,project_id AS project,state_code AS state FROM proj_sites WHERE company_id=? AND deleted_at IS NULL",
          ).flatMap((s) => [
            [s.id, s],
            [s.code, s],
          ]),
        ),
    );
  // One approved decision counts for a scope and a day: the latest.
  const decisions = () =>
    once("decisions", () => {
      const map = new Map();
      for (const r of all(
        "SELECT scope,scope_id,holiday_on,name,name_te,decision,sites_work FROM core_company_holidays WHERE company_id=? AND state='Approved' AND deleted_at IS NULL ORDER BY approved_at,created_at,id",
      ))
        map.set([r.scope, r.scope_id, r.holiday_on].join("|"), r);
      return map;
    });
  const weeks = () =>
    once("weeks", () => {
      const map = new Map();
      for (const r of all(
        "SELECT scope,scope_id,off_days,from_on FROM core_work_weeks WHERE company_id=? AND state='Approved' AND deleted_at IS NULL ORDER BY from_on DESC,approved_at DESC",
      )) {
        const key = r.scope + "|" + r.scope_id;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push({ from: r.from_on, off: JSON.parse(r.off_days) });
      }
      return map;
    });
  const lists = () =>
    once("lists", () => {
      const map = new Map();
      for (const r of all(
        "SELECT state_code AS state,holiday_on AS date,name_en AS en,name_te AS te,name_hi AS hi,kind,moon,source_title AS source,origin,verified_at IS NOT NULL AS verified FROM core_state_holidays WHERE company_id=? AND deleted_at IS NULL ORDER BY holiday_on,kind,name_en",
      )) {
        const key = r.state + "|" + r.date;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(r);
      }
      return map;
    });

  // The project and site of the current primary posting. A transfer moves the
  // person on the day after the last day at the old project.
  function posting(userId, date) {
    const held = once("held " + userId, () =>
      all(
        "SELECT project_id AS project,site_code AS site,expires_on AS until FROM iam_assignments WHERE company_id=? AND user_id=? AND project_id IS NOT NULL AND deleted_at IS NULL ORDER BY created_at,project_id,id",
        userId,
      ),
    ).filter((p) => (!p.until || p.until >= date) && projects().has(p.project));
    if (!held.length) return null;
    const moves = once("moves " + userId, () =>
      all(
        "SELECT project_id AS old,destination,last_day FROM iam_transfer_events WHERE company_id=? AND user_id=? AND deleted_at IS NULL ORDER BY last_day,created_at",
        userId,
      ),
    );
    const done = moves.filter((m) => m.last_day < date).at(-1),
      ahead = moves.find((m) => m.last_day >= date);
    const at = (code) => code && held.find((p) => p.project === code);
    return at(done?.destination) ?? at(ahead?.old) ?? held[0];
  }
  function place(scope = {}, date) {
    if (scope.person) {
      const p = posting(scope.person, date);
      return p
        ? place(
            p.site && sites().has(p.site)
              ? { site: p.site }
              : { project: p.project },
          )
        : place({ office: true });
    }
    if (scope.site) {
      const s = sites().get(scope.site);
      check(s, 404, "Site not found");
      return {
        ...place({ project: s.project }),
        site: s.id,
        ...(s.state ? { state: s.state } : {}),
      };
    }
    if (scope.project) {
      const p = projects().get(scope.project);
      check(p, 404, "Project not found");
      return { project: p.code, state: p.state ?? mainState, onSite: true };
    }
    if (scope.office)
      return { state: once("office", () => officeState(db, companyId)) };
    return { state: scope.state ?? null };
  }
  const chain = (at) =>
    [
      ["SITE", at.site],
      ["PROJECT", at.project],
      ["STATE", at.state],
      ["COMPANY", ""],
    ].filter(([, id]) => id != null);
  function offDays(scope, date) {
    for (const [level, id] of chain(place(scope, date))) {
      const row = weeks()
        .get(level + "|" + id)
        ?.find((w) => w.from <= date);
      if (row) return row.off;
    }
    return [0];
  }
  function government(state, date) {
    return [
      ...((state && lists().get(state + "|" + date)) || []),
      ...(lists().get("|" + date) || []),
    ];
  }
  function dayStatus(scope, date) {
    check(
      typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date),
      422,
      "Invalid date",
    );
    const at = place(scope, date);
    const named = government(at.state, date);
    for (const [level, id] of chain(at)) {
      const row = decisions().get([level, id, date].join("|"));
      if (!row) continue;
      const reason = {
        kind: "COMPANY",
        scope: level,
        name: row.name,
        te: row.name_te,
        decision: row.decision,
      };
      const status =
        row.decision === "WORKING"
          ? "WORKING"
          : row.sites_work && at.onSite
            ? "SITE_WORKS"
            : "HOLIDAY";
      return { date, status, reasons: [reason], government: named };
    }
    if (offDays(scope, date).includes(new Date(date).getUTCDay()))
      return {
        date,
        status: "WEEKLY_OFF",
        reasons: [{ kind: "WEEKLY_OFF" }],
        government: named,
      };
    const open = named.filter((h) => ["NATIONAL", "GENERAL"].includes(h.kind));
    return {
      date,
      status: open.length ? "NOT_DECIDED" : "WORKING",
      reasons: open.map((h) => ({
        kind: "GOVERNMENT",
        name: h.en,
        te: h.te,
        hi: h.hi,
      })),
      government: named,
    };
  }
  const isWorkingDay = (scope, date) =>
    working.includes(dayStatus(scope, date).status);
  const workDates = (scope, from, to) =>
    eachDay(from, to).filter((day) => isWorkingDay(scope, day));
  return {
    dayStatus,
    isWorkingDay,
    workDates,
    workingDays: (scope, from, to) => workDates(scope, from, to).length,
    offDays,
    posting,
    place,
    // Approved company holidays of a scope that stop its work.
    holidays: (scope, from, to) =>
      eachDay(from, to)
        .map((day) => dayStatus(scope, day))
        .filter((d) => d.status === "HOLIDAY")
        .map((d) => ({ date: d.date, name: d.reasons[0].name })),
  };
}
export const dayStatus = (deps, companyId, scope, date) =>
  calendarFor(deps, companyId).dayStatus(scope, date);
export const isWorkingDay = (deps, companyId, scope, date) =>
  calendarFor(deps, companyId).isWorkingDay(scope, date);
export const workingDays = (deps, companyId, scope, from, to) =>
  calendarFor(deps, companyId).workingDays(scope, from, to);

/** The year a page opens on: this year, or the next one when only it has lists. */
export function openYear(db, companyId, today) {
  const year = Number(today.slice(0, 4));
  const has = (y) =>
    db
      .prepare(
        "SELECT 1 FROM core_state_holidays WHERE company_id=? AND holiday_year=? AND deleted_at IS NULL LIMIT 1",
      )
      .get(companyId, y);
  return !has(year) && has(year + 1) ? year + 1 : year;
}
// The old project list was the company's own list. Its rows are copied once.
export function copyOldHolidays(db, companyId) {
  return db
    .prepare(
      `INSERT INTO core_company_holidays(id,company_id,scope,scope_id,holiday_on,name,decision,state,note,approved_at,created_at,created_by,updated_at,updated_by)
 SELECT 'old:'||id,company_id,'PROJECT',project_id,holiday_on,name,'HOLIDAY','Approved','from the old holiday list',updated_at,created_at,created_by,updated_at,updated_by
 FROM core_holidays WHERE company_id=? AND deleted_at IS NULL ON CONFLICT DO NOTHING`,
    )
    .run(companyId).changes;
}
export function projectHolidays(db, companyId, projectId) {
  return db
    .prepare(
      "SELECT holiday_on AS date,name FROM core_company_holidays WHERE company_id=? AND scope='PROJECT' AND scope_id=? AND decision='HOLIDAY' AND state='Approved' AND deleted_at IS NULL ORDER BY holiday_on",
    )
    .all(companyId, projectId);
}

// PIN codes.
export function pinStates(db, pin) {
  return db
    .prepare(
      "SELECT DISTINCT p.state_code AS code,s.name FROM core_pincodes p JOIN core_states s ON s.code=p.state_code WHERE p.pin_code=? AND p.deleted_at IS NULL ORDER BY s.position",
    )
    .all(pin);
}
/**
 * The place fields to save on a project or a site. `input` may hold pin and
 * state. A state picked by hand stays when the PIN changes later.
 */
export function placeFields(db, input = {}, old = {}) {
  const has = (key) => Object.hasOwn(input, key);
  if (!has("pin") && !has("state")) return {};
  const pin = has("pin")
    ? String(input.pin ?? "").trim() || null
    : old.pin_code;
  check(!pin || /^[1-9]\d{5}$/.test(pin), 422, "Check the PIN code");
  const picked = has("state") ? input.state || null : null;
  if (picked && (picked !== old.state_code || old.state_source !== "HAND")) {
    check(
      db.prepare("SELECT 1 FROM core_states WHERE code=?").get(picked),
      422,
      "Choose a state",
    );
    const found = pin ? pinStates(db, pin) : [];
    return {
      pin_code: pin ?? null,
      state_code: picked,
      state_source:
        found.length === 1 && found[0].code === picked ? "PIN" : "HAND",
    };
  }
  if (old.state_source === "HAND" && old.state_code)
    return {
      pin_code: pin ?? null,
      state_code: old.state_code,
      state_source: "HAND",
    };
  const found = pin ? pinStates(db, pin) : [];
  return found.length === 1
    ? { pin_code: pin, state_code: found[0].code, state_source: "PIN" }
    : { pin_code: pin ?? null, state_code: null, state_source: null };
}

// Items of other modules on a person's calendar. A module names its items by
// date, kind and title; amounts of money never pass.
const feeds = new Map();
export function registerCalendarFeed(module, fn) {
  check(valid(module) && typeof fn === "function", 422, "Invalid feed");
  feeds.set(module, fn);
}
const fields = [
  "id",
  "date",
  "kind",
  "title",
  "detail",
  "project",
  "link",
  "month",
  "unit",
  "target",
  "done",
  "left",
  "workDays",
  "daysLeft",
  "perDay",
];
export function feedItems(deps, actor, from, to, calendar) {
  return [...feeds].flatMap(([module, fn]) =>
    fn({ deps, actor, from, to, calendar }).map((item) => {
      const row = { module };
      for (const key of fields)
        if (item[key] !== undefined) row[key] = item[key];
      return row;
    }),
  );
}
export function readCalendar(deps, actor, query = {}) {
  const { db, clock = Date.now } = deps,
    { from, to } = query;
  const real = (d) =>
    typeof d === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d;
  check(
    real(from) &&
      real(to) &&
      from <= to &&
      Date.parse(to) - Date.parse(from) <= 366 * 86400000,
    422,
    "Choose dates up to one year apart",
  );
  const today = todayIST(clock()),
    scope = { person: actor.userId };
  const calendar = calendarFor(deps, actor.companyId),
    at = calendar.place(scope, today);
  const state = db
    .prepare("SELECT code,name FROM core_states WHERE code=?")
    .get(at.state);
  const all = eachDay(from, to).map((day) => calendar.dayStatus(scope, day));
  const items = feedItems(deps, actor, from, to, calendar);
  const project = at.project
    ? db
        .prepare(
          "SELECT code,name FROM proj_projects WHERE company_id=? AND code=?",
        )
        .get(actor.companyId, at.project)
    : null;
  return {
    today,
    state,
    project,
    office: !at.project,
    declare: can(actor, "core.company_holiday.declare"),
    days: all,
    workingDays: all.filter((d) => working.includes(d.status)).length,
    targets: items
      .filter((i) => i.date)
      .sort((a, b) => a.date.localeCompare(b.date)),
    monthly: items.filter((i) => i.month),
  };
}
