// The company's basic rates by place: cement, steel, labour and machines of a city, a
// state or for everywhere. The rate of a project stays in its own rate library; the
// lookup takes the project, then the city, then the state, then central, on a date, and
// says which one it used. The basic rates of a book stay in the book and only stand
// beside ours.
import { basicFlag, rateLevels, resourceKinds } from "../../../shared/basicRates.js";
import { rateDraft, rateView, sameUnit } from "../../../shared/rateSchedules.js";
import { can } from "../../platform/authz/index.js";
import { filedUnder } from "../../platform/workflow/companyPapers.js";
import { bdOption } from "../bd/options.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { catalogue, lookup } from "../est/sources.js";
import { offset, today } from "../updates/store.js";
import { rateRight } from "./books.js";
import { states } from "./masters.js";
import { rateScope } from "./rates.js";
import { dayOf, holding } from "./sorLibrary.js";
import { rateOf } from "./sorRate.js";
const size = 50;
export function basicRight(deps, a, right = rateView) {
  const s = rateRight(deps, a, right);
  check(isEnabled(deps.db, basicFlag, deps.config.mode, a.companyId), 404, "Rate pages unavailable");
  return s;
}
// ---------- the place ----------
// A city keeps the spelling it was first written with.
export const cityAs = (s, state, city) =>
  s.one(
    `SELECT city FROM (SELECT city,state_code,created_at FROM ra_rate_sheets WHERE company_id=?1 AND deleted_at IS NULL
      UNION ALL SELECT city,state_code,created_at FROM ra_lead_lift WHERE company_id=?1 AND deleted_at IS NULL
      UNION ALL SELECT district,state_code,'~' FROM core_pincodes WHERE deleted_at IS NULL)
     WHERE city=?2 COLLATE NOCASE AND state_code=?3 ORDER BY created_at LIMIT 1`,
    s.c,
    city,
    state,
  )?.city ?? city;
export function placeOf(s, p = {}) {
  const level = p.level || (p.city ? "CITY" : p.state ? "STATE" : "CENTRAL"),
    state = level === "CENTRAL" ? null : p.state,
    city = level === "CITY" ? p.city : null;
  check(["CENTRAL", "STATE", "CITY"].includes(level), 422, "Choose the place");
  check(level === "CENTRAL" || states(s).some((x) => x.code === state), 422, "Choose the state");
  check(level !== "CITY" || (valid(city) && city.trim().length <= 80), 422, "Choose the city");
  return { level, state: state ?? null, city: city ? cityAs(s, state, city.trim()) : null };
}
export const placeName = (s, p) =>
  p.city ?? (p.state ? (states(s).find((x) => x.code === p.state)?.name ?? p.state) : rateLevels.CENTRAL);
// ---------- the rates in force ----------
const rank = "CASE h.level WHEN 'CITY' THEN 1 WHEN 'STATE' THEN 2 ELSE 3 END",
  // The newest day counts; of two on one day, the one that was released last.
  newest = "r.effective_from DESC,h.updated_at DESC,r.id DESC",
  released = `FROM ra_resource_rates r JOIN ra_rate_sheets h ON h.id=r.sheet_id AND h.state='APPROVED' AND h.deleted_at IS NULL
   WHERE r.company_id=? AND r.deleted_at IS NULL AND r.effective_from<=?`,
  // What holds at a place: its own rates, those of its state and the central ones.
  holds = "(h.level='CENTRAL' OR (h.level='STATE' AND h.state_code=?) OR (h.level='CITY' AND h.state_code=? AND h.city=? COLLATE NOCASE))",
  columns = "r.*,h.level,h.state_code,h.city,h.reference sheet_no";
// One row a resource: the nearest level that has it on the day.
const nearest = `SELECT * FROM (SELECT ${columns},row_number() OVER (PARTITION BY r.code ORDER BY ${rank},${newest}) n ${released} AND ${holds}) WHERE n=1`;
const nearestArgs = (s, p, day) => [s.c, day, p.state, p.state, p.city];
export const ratesAt = (s, place, day) => s.all(nearest, ...nearestArgs(s, place, day));
export const rateAt = (s, place, code, day) =>
  s.one(nearest + " AND code=?", ...nearestArgs(s, place, day), code) ?? null;
// The own rates of one level and place only, as a copy takes them.
export const ownRatesOf = (s, p, day) => ratesAt(s, p, day).filter((r) => r.level === p.level);
// The same rows as the rate library gives them, so that one lookup reads both.
const asLibrary = (r) => ({
  id: r.id,
  code: r.code,
  itemId: r.code,
  name: r.name,
  unit: r.unit,
  projectId: null,
  level: r.level,
  stateCode: r.state_code,
  cityCode: r.city,
  effective: r.effective_from,
  ratePaise: r.rate_paise,
  source: r.source_note,
  basis: r.basis,
  sheet: r.sheet_no,
  basic: true,
});
export const placeRates = (s, day) =>
  s.all(`SELECT ${columns} ${released} ORDER BY ${newest}`, s.c, day).map(asLibrary);
// Where a project stands: its state, and its city where we have rates of that city.
export function placeOfProject(s, code) {
  const p = s.one(
    "SELECT state_code,place FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
    s.c,
    code,
  );
  if (!p?.state_code) return { level: "CENTRAL", state: null, city: null };
  const known = s.one(
    "SELECT city FROM ra_rate_sheets WHERE company_id=? AND state_code=? AND city=? COLLATE NOCASE AND deleted_at IS NULL LIMIT 1",
    s.c,
    p.state_code,
    p.place ?? "",
  );
  return { level: known ? "CITY" : "STATE", state: p.state_code, city: known?.city ?? null };
}
// The one lookup: project, city, state, central.
export function lookupIn(s, library, { code, projectId, place, day }) {
  return lookup(library, {
    itemId: code,
    projectId,
    stateCode: place.state,
    cityCode: place.city,
    date: day,
  });
}
// GET mdm/resource-rates/lookup?code=&projectId=&state=&city=&date=
export function basicLookup(deps, a, q = {}) {
  const s = basicRight(deps, a),
    day = dayOf(deps, q.date),
    code = q.code || q.itemId;
  check(valid(code), 422, "Choose the resource");
  // A project opens only to its own people.
  if (q.projectId) rateScope(deps, a, { projectId: q.projectId }, true);
  const place = q.state || q.city || !q.projectId ? placeOf(s, q) : placeOfProject(s, q.projectId),
    library = [
      ...(q.projectId ? catalogue({ deps, actor: a, s }, q.projectId, day) : []),
      ...placeRates(s, day),
    ],
    used = lookupIn(s, library, { code, projectId: q.projectId, place, day }),
    // What each level has, so that a person sees why this one counts.
    steps = Object.entries(rateLevels)
      .filter(([level]) =>
        level === "PROJECT" ? q.projectId : level === "CITY" ? place.city : level === "STATE" ? place.state : true,
      )
      .map(([level, word]) => {
        const r = lookupIn(s, library.filter((x) => x.level === level), { code, projectId: q.projectId, place, day });
        return {
          level,
          word,
          place: level === "PROJECT" ? q.projectId : placeName(s, { ...place, ...(level !== "CITY" && { city: null }), ...(level === "CENTRAL" && { state: null }) }),
          paise: r?.ratePaise ?? null,
          effective: r?.effective ?? null,
          used: !!r && r.id === used?.id,
        };
      });
  return {
    day,
    place,
    level: used?.level ?? null,
    levelWord: used ? rateLevels[used.level] : null,
    rate: used
      ? {
          id: used.id,
          code: used.code,
          name: used.name,
          unit: used.unit,
          paise: used.ratePaise,
          effective: used.effective,
          basis: used.basis ?? null,
          source: used.source ?? null,
          sheet: used.sheet ?? null,
          stale: isStale(staleDays(s), used.effective, today(deps)),
        }
      : null,
    steps,
  };
}
// ---------- out of date ----------
export const staleDays = (s) => bdOption(s, "bd.rates.own_rate_stale_days");
export const isStale = (days, effective, day) => effective < offset(day, -days);
// Every rate in force at its own place, older than the option says.
const staleEverywhere = (s, day) =>
  s.one(
    `SELECT count(*) n FROM (SELECT r.effective_from,row_number() OVER (PARTITION BY h.level,h.state_code,h.city COLLATE NOCASE,r.code ORDER BY ${newest}) n ${released}) WHERE n=1 AND effective_from<?`,
    s.c,
    day,
    offset(day, -staleDays(s)),
  ).n;
// ---------- beside the book ----------
// The basic rates of a book: a book of that kind, or the chapter of it in a schedule.
const inChapter = (word) =>
  `EXISTS (SELECT 1 FROM ra_sor_chapters c WHERE c.book_id=b.id AND c.code=i.chapter_id AND c.title LIKE '%${word}%' AND c.deleted_at IS NULL)`;
// Its carriage rates are no rate of a resource; lead and lift takes them.
const basicItem = `((b.book_kind='BASIC_RATES' AND NOT ${inChapter("carriage")}) OR ${inChapter("basic rate")})`;
const fromBooks = `FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id AND b.company_wide=1 AND b.state IN ('APPROVED','SUPERSEDED') AND b.deleted_at IS NULL
 WHERE i.company_id=? AND i.deleted_at IS NULL AND i.rate_kind='RATE' AND i.is_deleted_in_edition=0 AND ${basicItem}`;
export const basicItemOf = (s, id) => s.one(`SELECT i.id,i.code,i.unit,b.code book ${fromBooks} AND i.id=?`, s.c, id);
function besideBook(s, r, place, day) {
  const linked = r.book_item_id && s.one("SELECT i.code,b.code book FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id WHERE i.id=? AND i.company_id=?", r.book_item_id, s.c),
    // The edition that counts on the day, not the one that was linked once.
    item =
      linked &&
      s.one(`SELECT i.id ${fromBooks} AND b.code=? AND i.code=? AND b.effective_from<=? ORDER BY b.effective_from DESC LIMIT 1`, s.c, linked.book, linked.code, day);
  if (!item) return null;
  try {
    const x = rateOf(s, item.id, { place: place.city ?? "", day }),
      base = x.steps.findLast((y) => y.kind !== "INDEX").paise,
      index = x.steps.find((y) => y.kind === "INDEX"),
      same = sameUnit(x.item.unit, r.unit),
      diff = (paise) => (same ? Math.round(((r.rate_paise - paise) * 10000) / paise) : null);
    return {
      itemId: item.id,
      bookId: x.book.id,
      book: x.book.code,
      year: x.book.year,
      itemCode: x.item.code,
      unit: x.item.unit,
      paise: base,
      diffBp: diff(base),
      index: index && { milli: index.index.milli, paise: index.paise, diffBp: diff(index.paise) },
    };
  } catch (e) {
    // The book has no rate of this item on the day.
    if (!e.status) throw e;
    return null;
  }
}
const quotesOf = (r) => (r.quotes_json ? JSON.parse(r.quotes_json) : null);
export function rateShown(s, r) {
  const from = r.copied_from_id && s.one("SELECT h.city,r.effective_from day FROM ra_resource_rates r JOIN ra_rate_sheets h ON h.id=r.sheet_id WHERE r.id=?", r.copied_from_id);
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    kind: r.kind,
    unit: r.unit,
    paise: r.rate_paise,
    effective: r.effective_from,
    basis: r.basis,
    source: r.source_note,
    atSource: !!r.at_source,
    quotes: quotesOf(r),
    bookItemId: r.book_item_id,
    copied: from ? { city: from.city, day: from.day } : null,
  };
}
// The places that have rates, for the switch.
export const placesOf = (s) =>
  s
    .all(
      `SELECT h.level,h.state_code state,h.city,count(DISTINCT r.code) rates FROM ra_rate_sheets h LEFT JOIN ra_resource_rates r ON r.sheet_id=h.id AND h.state='APPROVED' AND r.deleted_at IS NULL
       WHERE h.company_id=? AND h.state NOT IN ('REJECTED','WITHDRAWN') AND h.deleted_at IS NULL GROUP BY h.level,h.state_code,h.city COLLATE NOCASE ORDER BY ${rank} DESC,h.state_code,h.city`,
      s.c,
    )
    .map((p) => ({ ...p, name: placeName(s, p) }));
// GET mdm/resource-rates?level=&state=&city=&kind=&search=&page=
export function basicRates(deps, a, q = {}) {
  const s = basicRight(deps, a),
    day = dayOf(deps, q.date),
    place = placeOf(s, q),
    page = q.page || "1";
  check(/^[1-9]\d{0,5}$/.test(page), 422, "Check the page");
  check(!q.kind || Object.hasOwn(resourceKinds, q.kind), 422, "Choose the kind");
  check(!q.search || valid(q.search), 422, "Check the filter");
  const where = `${nearest} AND (?='' OR kind=?) AND (?='' OR name LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\')`,
    words = holding(q.search),
    args = [...nearestArgs(s, place, day), q.kind || "", q.kind || "", q.search || "", words, words],
    limit = offset(today(deps), -staleDays(s)),
    counted = s.one(`SELECT count(*) n,coalesce(sum(effective_from<?),0) stale FROM (${where})`, limit, ...args),
    drafting = can(a, rateDraft);
  return {
    day,
    place: { ...place, name: placeName(s, place) },
    rows: s
      .all(
        `SELECT * FROM (${where}) ORDER BY CASE kind WHEN 'MATERIAL' THEN 1 WHEN 'LABOUR' THEN 2 ELSE 3 END,name COLLATE NOCASE,code LIMIT ? OFFSET ?`,
        ...args,
        size,
        (page - 1) * size,
      )
      .map((r) => ({
        ...rateShown(s, r),
        level: r.level,
        levelWord: rateLevels[r.level],
        levelPlace: placeName(s, { state: r.state_code, city: r.city }),
        sheetId: r.sheet_id,
        sheet: r.sheet_no,
        stale: r.effective_from < limit,
        book: besideBook(s, r, place, day),
      })),
    total: counted.n,
    page: Number(page),
    size,
    stale: counted.stale,
    staleEverywhere: staleEverywhere(s, today(deps)),
    staleDays: staleDays(s),
    places: placesOf(s),
    states: states(s),
    sheets: openSheets(s, place),
    canDraft: drafting,
    leadOn: bdOption(s, "bd.rates.lead_lift") === true,
    project: filedUnder(s),
  };
}
// The sheets of a place that are not released yet.
const openSheets = (s, p) =>
  s
    .all(
      `SELECT h.*,(SELECT name FROM iam_users u WHERE u.id=h.created_by) maker,(SELECT count(*) FROM ra_resource_rates r WHERE r.sheet_id=h.id AND r.deleted_at IS NULL) lines FROM ra_rate_sheets h
       WHERE h.company_id=? AND h.level=? AND h.state_code IS ? AND h.city IS ? COLLATE NOCASE AND h.state IN ('DRAFT','SUBMITTED','RETURNED') AND h.deleted_at IS NULL ORDER BY h.created_at DESC,h.reference DESC`,
      s.c,
      p.level,
      p.state,
      p.city,
    )
    .map((h) => ({
      id: h.id,
      reference: h.reference,
      state: h.state,
      maker: h.maker,
      lines: h.lines,
      copiedFrom: h.copied_from,
      mine: h.created_by === s.me,
    }));
// The basic rates of the books by words, to link one to ours.
export function bookItems(deps, a, q = {}) {
  const s = basicRight(deps, a);
  check(valid(q.search), 422, "Write what to look for");
  return {
    rows: s
      .all(
        `SELECT i.id,i.code,i.full_description words,i.unit,i.rate_paise paise,b.code book,b.year_label year ${fromBooks} AND b.state='APPROVED' AND (i.code LIKE ? ESCAPE '\\' OR i.full_description LIKE ? ESCAPE '\\') ORDER BY b.code,coalesce(i.sort_key,i.code) LIMIT 20`,
        s.c,
        holding(q.search),
        holding(q.search),
      )
      .map((x) => ({ ...x })),
  };
}
