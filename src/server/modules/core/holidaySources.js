import {mentionsHoliday} from "../../../shared/words/holiday.js";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { todayIST } from "../../../shared/today.js";
import { check } from "../eng/validators.js";
import { atomic, instant, offset, store } from "../updates/store.js";
import {
  calendarFor,
  copyOldHolidays,
  officeState,
  mainState,
} from "./calendar.js";
import {
  clearNews,
  onHolidayApproval,
  projectCodes,
} from "./companyHolidays.js";
import { isEnabled } from "./flags.js";
import { can } from "../../platform/authz/index.js";
import { holidays2027 } from "../../../../seeds/base/holidays-2027.js";

// The lists of the states: the first rows, the daily check of the sources and
// what may change by itself. A government row never gives a day off, so a row
// of the holiday service may come in at once. Company holidays never change.
export const autoUpdate = "core.opt.calendar_auto_update";
const table = "core_state_holidays",
  sources = "core_holiday_sources";
export const plain = (name) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function seedHolidays(deps, a) {
  const s = store(deps, a),
    at = instant(deps);
  const insert = deps.db.prepare(
    `INSERT INTO core_state_holidays(id,company_id,state_code,holiday_year,holiday_on,name_en,name_te,kind,moon,note,source_title,origin,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,'SEED',?,?,?,?) ON CONFLICT DO NOTHING`,
  );
  // The rows come in once. A row that a person changed or removed stays so.
  if (
    s.one(
      "SELECT 1 FROM core_state_holidays WHERE company_id=? AND id=?",
      s.c,
      s.c + ":2027::" + holidays2027.length,
    )
  )
    return 0;
  return atomic(deps.db, () => {
    let added = 0;
    holidays2027.forEach((h, i) => {
      added += insert.run(
        s.c + ":2027::" + (i + 1),
        s.c,
        h.state,
        2027,
        h.date,
        h.en,
        h.te,
        h.kind,
        Number(h.moon),
        h.note,
        h.source,
        at,
        s.me,
        at,
        s.me,
      ).changes;
    });
    return added;
  });
}
const hrPeople = (s) =>
  s
    .all(
      "SELECT DISTINCT user_id AS id FROM iam_assignments WHERE company_id=? AND role_code='HRMGR' AND deleted_at IS NULL",
      s.c,
    )
    .map((r) => s.person(r.id))
    .filter(Boolean);
export function tellHr(s, id, title, detail, due, link) {
  for (const user of hrPeople(s)) {
    const project = projectCodes(s).find((projectId) =>
      can(user, "ui.home.view", { projectId }),
    );
    if (!project) continue;
    const old = s.find("ui_work_items", id + ":" + user.userId);
    if (old?.completed_at && old.detail === detail) continue;
    if (old?.completed_at)
      s.save("ui_work_items", { completed_at: null, title, detail, due }, old);
    else
      s.assign(
        id + ":" + user.userId,
        user.userId,
        project,
        "core",
        title,
        detail,
        due,
        link,
      );
  }
}
export function connected(deps, s) {
  const map = new Map([[officeState(deps.db, s.c), []]]);
  for (const p of s.all(
    `SELECT p.code,p.name,COALESCE(p.state_code,?) AS state FROM proj_projects p WHERE p.company_id=? AND p.deleted_at IS NULL
 UNION SELECT p.code,p.name,x.state_code FROM proj_sites x JOIN proj_projects p ON p.company_id=x.company_id AND p.code=x.project_id
 WHERE x.company_id=? AND x.state_code IS NOT NULL AND x.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY 1`,
    mainState,
    s.c,
    s.c,
  )) {
    if (!map.has(p.state)) map.set(p.state, []);
    map.get(p.state).push({ code: p.code, name: p.name });
  }
  return map;
}

// A company decision on the old date is never moved. HR decides again.
function moved(deps, s, row, to) {
  const decided = s.all(
    "SELECT scope,scope_id,name FROM core_company_holidays WHERE company_id=? AND holiday_on=? AND state='Approved' AND deleted_at IS NULL",
    s.c,
    row.holiday_on,
  );
  const calendar = calendarFor(deps, s.c);
  const hangs = decided.some(
    (d) =>
      d.scope === "COMPANY" ||
      calendar.place(
        {
          STATE: { state: d.scope_id },
          PROJECT: { project: d.scope_id },
          SITE: { site: d.scope_id },
        }[d.scope],
        to,
      ).state === row.state_code,
  );
  if (hangs)
    tellHr(
      s,
      "holiday-moved:" + row.id + ":" + to,
      "Holiday date changed. Decide again",
      row.name_en + " · " + row.holiday_on + " → " + to,
      [row.holiday_on, to].sort()[0],
      "/admin/company-holidays?year=" +
        to.slice(0, 4) +
        "&state=" +
        row.state_code,
    );
}
/** Rows of the holiday service: { date, name, kind }. */
export function applyRows(deps, a, state, year, incoming, source) {
  const s = store(deps, a);
  return atomic(deps.db, () => {
    const result = { added: 0, changed: 0, kept: 0, same: 0 };
    const rows = s.all(
      "SELECT * FROM core_state_holidays WHERE company_id=? AND state_code=? AND holiday_year=?",
      s.c,
      state,
      year,
    );
    const used = new Set();
    for (const h of incoming) {
      const matches = rows.filter(
        (r) => !used.has(r.id) && plain(r.name_en) === plain(h.name),
      );
      const old = matches.find((r) => r.holiday_on === h.date) ?? matches[0];
      if (!old) {
        s.save(table, {
          state_code: state,
          holiday_year: year,
          holiday_on: h.date,
          name_en: h.name,
          kind: h.kind,
          source_title: source,
          origin: "SERVICE",
        });
        result.added++;
        continue;
      }
      used.add(old.id);
      if (old.deleted_at) continue; // A person removed it.
      if (old.holiday_on === h.date) {
        if (old.proposed_on)
          s.save(table, { proposed_on: null, proposed_source: null }, old);
        result.same++;
        continue;
      }
      if (old.edited || old.verified_at) {
        if (old.proposed_on !== h.date)
          s.save(table, { proposed_on: h.date, proposed_source: source }, old);
        result.kept++;
        continue;
      }
      moved(deps, s, old, h.date);
      s.save(
        table,
        { holiday_on: h.date, source_title: source, origin: "SERVICE" },
        old,
      );
      result.changed++;
    }
    return result;
  });
}

const serviceName = "Calendarific holiday service";
const kinds = [
  [/national|gazetted/i, "NATIONAL"],
  [/optional|restricted/i, "OPTIONAL"],
  [/local|state|public|common/i, "GENERAL"],
];
function serviceKind(h) {
  const days = ["01-26", "08-15", "10-02"];
  const words = [h.primary_type, ...(Array.isArray(h.type) ? h.type : [h.type])]
    .filter(Boolean)
    .join(" ");
  const kind = kinds.find(([pattern]) => pattern.test(words))?.[1];
  // Only the three national days are national. Other gazetted days are general.
  return kind === "NATIONAL" && !days.includes(h.date.iso.slice(5, 10))
    ? "GENERAL"
    : kind;
}
const timeout = 20000;
const problem = (error) =>
  error.name === "TimeoutError" || error.name === "AbortError"
    ? "The page did not answer in time"
    : error.expected
      ? error.message
      : "The page refused the server or could not be reached";
const fault = (message) => Object.assign(Error(message), { expected: true });
async function readService(deps, state, year) {
  const url = new URL("https://calendarific.com/api/v2/holidays");
  for (const [k, v] of Object.entries({
    api_key: deps.config.holidayApiKey,
    country: "IN",
    location: "in-" + state.toLowerCase(),
    year,
  }))
    url.searchParams.set(k, v);
  const response = await (deps.fetch ?? fetch)(url, {
    signal: AbortSignal.timeout(timeout),
    redirect: "error",
  });
  if (!response.ok)
    throw fault("The holiday service answered " + response.status);
  const list = (await response.json())?.response?.holidays;
  if (!Array.isArray(list) || !list.length)
    throw fault("The holiday service sent no list");
  return list
    .filter(
      (h) =>
        typeof h?.name === "string" &&
        /^\d{4}-\d\d-\d\d/.test(h.date?.iso ?? ""),
    )
    .map((h) => ({
      name: h.name.trim(),
      date: h.date.iso.slice(0, 10),
      kind: serviceKind(h),
    }))
    .filter((h) => h.kind && h.date.startsWith(String(year)));
}
export function pageAddress(value) {
  check(
    typeof value === "string" && URL.canParse(value),
    422,
    "Check the address",
  );
  const url = new URL(value);
  check(
    url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.hostname.includes(".") &&
      !isIP(url.hostname.replace(/^\[|\]$/g, "")) &&
      !/\.(local|internal|localhost|lan)$/i.test(url.hostname),
    422,
    "Enter a public https address",
  );
  return url;
}
const inside = (ip) =>
  /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(
    ip.replace(/^::ffff:/i, ""),
  ) || /^(::1?$|f[cd]|fe[89ab])/i.test(ip);
async function readPage(deps, address) {
  let url = pageAddress(address);
  for (let hop = 0; hop < 4; hop++) {
    // The server never opens an address inside its own network.
    if (!deps.fetch)
      for (const { address: ip } of await lookup(url.hostname, { all: true }))
        if (inside(ip)) throw fault("The address is not public");
    const response = await (deps.fetch ?? fetch)(url, {
      signal: AbortSignal.timeout(timeout),
      redirect: "manual",
    });
    if (response.status >= 300 && response.status < 400) {
      url = pageAddress(new URL(response.headers.get("location"), url).href);
      continue;
    }
    if (!response.ok) throw fault("The page answered " + response.status);
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let html = "",
      size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return { html, url };
      size += value.length;
      if (size > 3000000) {
        await reader.cancel();
        throw fault("The page is too large");
      }
      html += decoder.decode(value, { stream: true });
    }
  }
  throw fault("The page sends the server around too often");
}
// Links of the page that name the year in their text or their file name.
export function documents({ html, url }, year) {
  const found = [];
  for (const [, before, href, after, label] of html.matchAll(
    /<a\b([^>]*?)href\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi,
  )) {
    const text =
      label.replace(/<[^>]*>/g, " ") + " " + before + " " + after + " " + href;
    if (
      !text.includes(String(year)) ||
      !mentionsHoliday(text)
    )
      continue;
    const link = href.replaceAll("&amp;", "&");
    if (URL.canParse(link, url)) {
      const target = new URL(link, url);
      if (["http:", "https:"].includes(target.protocol))
        found.push(target.href);
    }
  }
  return [...new Set(found)].slice(0, 50);
}
export function source(s, state, kind) {
  return s.one(
    "SELECT * FROM core_holiday_sources WHERE company_id=? AND state_code=? AND kind=? AND deleted_at IS NULL",
    s.c,
    state,
    kind,
  );
}
export async function checkSource(deps, a, state, kind, years) {
  const s = store(deps, a);
  let row = source(s, state, kind);
  if (!row || !row.enabled) return "Off";
  if (
    kind === "SERVICE" &&
    (!deps.config.holidayApiKey || !s.option(autoUpdate))
  )
    return "Off";
  if (kind === "OFFICIAL_PAGE" && !row.address) return "Off";
  let result;
  const more = {};
  try {
    if (kind === "SERVICE") {
      const parts = [];
      for (const year of years) {
        const rows = await readService(deps, state, year);
        const n = applyRows(deps, a, state, year, rows, serviceName);
        parts.push(
          year +
            ": " +
            n.added +
            " new, " +
            n.changed +
            " changed, " +
            n.kept +
            " different",
        );
      }
      result = parts.join(" · ");
    } else {
      const page = await readPage(deps, row.address),
        year = Math.max(...years),
        seen = JSON.parse(row.seen || "[]");
      const fresh = documents(page, year).filter(
        (link) => !seen.includes(link),
      );
      if (fresh.length)
        atomic(deps.db, () =>
          tellHr(
            s,
            "holiday-page:" + state + ":" + year,
            "New holiday document for " + year + " · " + state,
            fresh[0],
            offset(todayIST((deps.clock ?? Date.now)()), 7),
            "/admin/company-holidays?year=" + year + "&state=" + state,
          ),
        );
      more.seen = JSON.stringify([...seen, ...fresh].slice(-200));
      result = fresh.length
        ? fresh.length + " new documents"
        : "No new document";
    }
  } catch (error) {
    // The last list stays as it is.
    result = "Failed: " + problem(error);
  }
  row = source(s, state, kind);
  if (row)
    atomic(deps.db, () =>
      s.save(sources, { ...more, checked_at: instant(deps), result }, row),
    );
  return result;
}
export function yearsToCheck(day) {
  const year = Number(day.slice(0, 4));
  return day.slice(5) >= "10-01" ? [year, year + 1] : [year];
}
function due(row, day) {
  if (!row.checked_at) return true;
  const last = todayIST(row.checked_at);
  return day.slice(5) >= "10-01" ? last < day : last <= offset(day, -7);
}
const running = new Set();
export async function runSources(deps, a, day) {
  const s = store(deps, a);
  if (running.has(s.c)) return;
  running.add(s.c);
  try {
    for (const row of s.all(
      "SELECT * FROM core_holiday_sources WHERE company_id=? AND enabled=1 AND deleted_at IS NULL ORDER BY state_code,kind",
      s.c,
    ))
      if (due(row, day))
        await checkSource(deps, a, row.state_code, row.kind, yearsToCheck(day));
  } finally {
    running.delete(s.c);
  }
}
export function daily(deps, a) {
  const s = store(deps, a),
    day = todayIST((deps.clock ?? Date.now)()),
    coming = Number(day.slice(0, 4)) + 1;
  atomic(deps.db, () => {
    copyOldHolidays(deps.db, s.c);
    seedHolidays(deps, a);
    for (const [state, projects] of connected(deps, s)) {
      if (!source(s, state, "SERVICE"))
        s.save(sources, { state_code: state, kind: "SERVICE", enabled: 1 });
      const id = "holiday-list:" + state + ":" + coming;
      const there = s.one(
        "SELECT 1 FROM core_state_holidays WHERE company_id=? AND state_code=? AND holiday_year=? AND deleted_at IS NULL",
        s.c,
        state,
        coming,
      );
      if (there) {
        for (const { id: task } of s.all(
          "SELECT id FROM ui_work_items WHERE company_id=? AND id LIKE ? AND completed_at IS NULL",
          s.c,
          id + ":%",
        ))
          s.finish(task);
      } else if (projects.length && day.slice(5) >= "12-01")
        tellHr(
          s,
          id,
          "No holiday list for " + coming + " · " + state,
          projects.map((p) => p.code).join(", "),
          day.slice(0, 4) + "-12-31",
          "/admin/company-holidays?year=" + coming + "&state=" + state,
        );
    }
    clearNews(deps, a);
  });
  return day;
}
const done = new WeakMap();
const targets = [];
export const onCalendarDay = (fn) => {
  if (!targets.includes(fn)) {
    targets.push(fn);
    onHolidayApproval(fn);
  }
};
// The server's timer calls this every minute. The work is done once a day.
export function scheduledCalendar(deps) {
  const { db, config } = deps,
    day = todayIST((deps.clock ?? Date.now)());
  if (!done.has(db)) done.set(db, new Map());
  const last = done.get(db);
  for (const { id } of db
    .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
    .all()) {
    if (
      last.get(id) === day ||
      !isEnabled(db, "ff.core.calendar", config.mode, id)
    )
      continue;
    const a = { companyId: id, userId: "scheduler" };
    daily(deps, a);
    for (const fn of targets) atomic(db, () => fn(deps, a));
    last.set(id, day);
    runSources(deps, a, day).catch((error) =>
      console.error("Holiday sources failed", error.name),
    );
  }
}
