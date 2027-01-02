import {
  bookKinds,
  libraryFlag,
  rateDraft,
  rateView,
} from "../../../shared/rateSchedules.js";
import { can } from "../../platform/authz/index.js";
import { bdOption } from "../bd/options.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, today } from "../updates/store.js";
import { editions, rateRight, released } from "./books.js";
import { authorities, disciplines, states } from "./masters.js";
import { urlOf } from "./partnerChanges.js";
import { schedules } from "./schedules.js";
import { sourceOf } from "./sorSource.js";
// The library of the company's schedules, read only: each authority with its
// disciplines, books and years, the items of one edition as they stand on a day,
// and the search. An edition is never changed; the slips released up to the day
// stand over it.
const size = 50;
export function libraryRight(deps, a, right = rateView) {
  const s = rateRight(deps, a, right);
  check(
    isEnabled(deps.db, libraryFlag, deps.config.mode, a.companyId),
    404,
    "Rate pages unavailable",
  );
  return s;
}
export const dayOf = (deps, v) => {
  check(v === undefined || v === "" || date(v), 422, "Check the date");
  return v || today(deps);
};
const pageOf = (v = "1") => {
  check(
    typeof v === "string" && /^[1-9]\d{0,5}$/.test(v),
    422,
    "Check the page",
  );
  return Number(v);
};
// The rows of an item (`i`) as they stand on a day: `l` is the line of the last
// released slip about it and `k` that slip. It takes the day twice; `standing`
// takes it once more and leaves out what a later slip adds.
const withSlips = (
  i,
  l,
  k,
) => `LEFT JOIN ra_sor_correction_lines ${l} ON ${l}.id=(
  SELECT x.id FROM ra_sor_correction_lines x JOIN ra_sor_corrections c ON c.id=x.correction_id
  WHERE x.item_id=${i}.id AND x.action<>'ADD' AND x.deleted_at IS NULL AND c.state='APPROVED' AND c.deleted_at IS NULL AND c.effective_from<=? ORDER BY c.effective_from DESC LIMIT 1)
 LEFT JOIN ra_sor_corrections ${k} ON ${k}.id=coalesce(${l}.correction_id,${i}.correction_id) AND ${k}.effective_from<=?`;
const standing = (i) =>
  `(${i}.correction_id IS NULL OR EXISTS (SELECT 1 FROM ra_sor_corrections c WHERE c.id=${i}.correction_id AND c.effective_from<=?))`;
const now = (i, l, column) =>
  `CASE WHEN ${l}.id IS NULL THEN ${i}.${column} ELSE ${l}.${column} END`;
const gone = (i, l) =>
  `(${i}.is_deleted_in_edition=1 OR coalesce(${l}.action,'')='DELETE')`;
const facts = [
  "item_text",
  "full_description",
  "unit",
  "rate_paise",
  "rate_labour_paise",
  "rate_material_paise",
  "rate_note",
  "region_rates_json",
]
  .map((c) => now("i", "l", c) + " AS " + c)
  .join();
const itemColumns = `i.id,i.book_id,i.code,i.chapter_id,i.level,i.rate_kind,i.data_book_ref,i.sort_key,${facts},
 ${gone("i", "l")} AS deleted,k.id AS slip_id,k.number AS slip_number,k.effective_from AS slip_from,i.correction_id IS NOT NULL AS added`;
export const itemsFrom = `FROM ra_sor_items i ${withSlips("i", "l", "k")}`;
export const slipDays = (day) => [day, day];
// All items of one edition on a day, for the services that check a whole book.
export const editionItems = (s, book, day) =>
  s.all(
    `SELECT ${itemColumns} ${itemsFrom} WHERE i.company_id=? AND i.book_id=? AND i.deleted_at IS NULL AND ${standing("i")} ORDER BY coalesce(i.sort_key,i.code)`,
    ...slipDays(day),
    s.c,
    book.id,
    day,
  );
export const itemOn = (s, id, day) =>
  s.one(
    `SELECT ${itemColumns},${standing("i")} AS stands ${itemsFrom} WHERE i.company_id=? AND i.id=? AND i.deleted_at IS NULL`,
    day,
    ...slipDays(day),
    s.c,
    id,
  );
const words = (s) => {
  const publishers = authorities(s),
    works = disciplines(s);
  return {
    publishers,
    works,
    of: (b) => ({
      authority: publishers.find((x) => x.id === b.authority_id)?.name ?? "",
      discipline: works.find((x) => x.code === b.discipline)?.name ?? "",
      kind: bookKinds[b.book_kind] ?? b.book_kind,
    }),
  };
};
// The edition that counts on a day: the newest released one that had started.
export const inForce = (list, day) =>
  list
    .filter((e) => released.includes(e.state) && e.effective_from <= day)
    .sort((x, y) => y.effective_from.localeCompare(x.effective_from))
    .find((e, i) => i === 0 && (!e.effective_to || e.effective_to >= day)) ??
  null;
const brief = (e) => ({
  id: e.id,
  year: e.year_label,
  state: e.state,
  items: e.itemCount,
  from: e.effective_from,
  to: e.effective_to,
});
const grouped = (list, key) => {
  const map = new Map();
  for (const x of list) {
    if (!map.has(x[key])) map.set(x[key], []);
    map.get(x[key]).push(x);
  }
  return map;
};
export const indexOn = (s) => bdOption(s, "bd.rates.cost_index");
export function library(deps, a) {
  const s = libraryRight(deps, a),
    day = today(deps),
    { publishers, works } = words(s),
    all = editions(s),
    slips = new Map(
      s
        .all(
          "SELECT book_id,count(*) n FROM ra_sor_corrections WHERE company_id=? AND state='APPROVED' AND deleted_at IS NULL GROUP BY book_id",
          s.c,
        )
        .map((r) => [r.book_id, r.n]),
    ),
    indexes = indexOn(s)
      ? s.all(
          `SELECT authority_id,book_code,year_label,place,index_milli,effective_from FROM ra_cost_indexes x WHERE company_id=? AND state='APPROVED' AND deleted_at IS NULL AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?)
           AND NOT EXISTS (SELECT 1 FROM ra_cost_indexes y WHERE y.company_id=x.company_id AND y.authority_id=x.authority_id AND y.book_code IS x.book_code AND y.year_label=x.year_label AND y.place=x.place COLLATE NOCASE AND y.state='APPROVED' AND y.deleted_at IS NULL AND y.effective_from<=? AND y.effective_from>x.effective_from) ORDER BY place`,
          s.c,
          day,
          day,
          day,
        )
      : [];
  const bookOf = (list) => {
    const [first] = list,
      force = inForce(list, day);
    return {
      code: first.code,
      title: first.title,
      kind: bookKinds[first.book_kind] ?? first.book_kind,
      region: first.region_label,
      note: (force ?? first).source_note,
      inForce: force?.id ?? null,
      editions: list.map((e) => ({ ...brief(e), slips: slips.get(e.id) ?? 0 })),
      indexes: indexes
        .filter(
          (x) =>
            x.authority_id === first.authority_id &&
            [null, first.code].includes(x.book_code) &&
            x.year_label === force?.year_label,
        )
        .map((x) => ({
          place: x.place,
          milli: x.index_milli,
          from: x.effective_from,
        })),
    };
  };
  const byAuthority = grouped(all, "authority_id");
  return {
    day,
    disciplines: works.map(({ code, name }) => ({ code, name })),
    authorities: publishers
      .filter((p) => byAuthority.has(p.id))
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        kind: p.kind,
        state: p.state,
        disciplines: [...grouped(byAuthority.get(p.id), "discipline")].map(
          ([code, list]) => ({
            code,
            books: [...grouped(list, "code").values()].map(bookOf),
          }),
        ),
      })),
    canDraft: can(a, rateDraft),
  };
}
export function companyBook(s, id) {
  const book = valid(id) && s.find("ra_sor_books", id);
  check(book?.company_wide, 404, "Schedule unavailable");
  return book;
}
// The released edition of the same book before this one.
const before = (list, book) =>
  list.find(
    (e) => released.includes(e.state) && e.effective_from < book.effective_from,
  ) ?? null;
const places = (s, book) =>
  s
    .all(
      "SELECT DISTINCT place FROM ra_cost_indexes WHERE company_id=? AND authority_id=? AND (book_code IS NULL OR book_code=?) AND state='APPROVED' AND deleted_at IS NULL ORDER BY place",
      s.c,
      book.authority_id,
      book.code,
    )
    .map((r) => r.place);
export function bookRecord(deps, a, id) {
  const s = libraryRight(deps, a),
    book = companyBook(s, id),
    list = editions(s, book.code),
    day = today(deps),
    lines = grouped(
      s.all(
        "SELECT l.* FROM ra_sor_correction_lines l JOIN ra_sor_corrections c ON c.id=l.correction_id WHERE c.company_id=? AND c.book_id=? AND c.deleted_at IS NULL AND l.deleted_at IS NULL AND l.by_heading=0 ORDER BY l.rowid",
        s.c,
        id,
      ),
      "correction_id",
    );
  return {
    day,
    ...brief(list.find((e) => e.id === id)),
    code: book.code,
    title: book.title,
    region: book.region_label,
    place: book.base_place,
    note: book.source_note,
    ...words(s).of(book),
    version: book.version,
    project: book.project_id,
    editions: list.map(brief),
    inForce: inForce(list, day)?.id ?? null,
    previous: before(list, book)?.id ?? null,
    indexOn: indexOn(s),
    escalateOn: bdOption(s, "bd.rates.escalate_old_year"),
    places: places(s, book),
    source: sourceOf(deps, a, s, book),
    slips: s
      .all(
        "SELECT c.*,u.name AS maker,f.name AS file_name FROM ra_sor_corrections c LEFT JOIN iam_users u ON u.id=c.created_by LEFT JOIN core_files f ON f.id=c.file_id WHERE c.company_id=? AND c.book_id=? AND c.deleted_at IS NULL ORDER BY c.effective_from DESC,c.created_at DESC",
        s.c,
        id,
      )
      .map((c) => ({
        id: c.id,
        number: c.number,
        date: c.slip_date,
        from: c.effective_from,
        note: c.source_note,
        state: c.state,
        version: c.version,
        maker: c.maker ?? "",
        mine: c.created_by === a.userId,
        file: c.file_id && {
          id: c.file_id,
          name: c.file_name,
          url: urlOf(deps, a, c.file_id),
        },
        lines: (lines.get(c.id) ?? []).map((l) => ({
          action: l.action,
          code: l.code,
          chapter: l.chapter_id,
          level: l.level,
          kind: l.rate_kind,
          text: l.item_text,
          words: l.full_description,
          unit: l.unit,
          rate: l.rate_paise,
          labour: l.rate_labour_paise,
          material: l.rate_material_paise,
          note: l.rate_note,
          regions: l.region_rates_json && JSON.parse(l.region_rates_json),
          oldWords: l.old_description,
          oldRate: l.old_rate_paise,
          oldUnit: l.old_unit,
        })),
      })),
    canDraft: can(a, rateDraft),
    canRelease:
      book.state === "DRAFT" ||
      (book.state === "RETURNED" && book.created_by === a.userId)
        ? can(a, "mdm.analyse.edit")
        : false,
  };
}
export function chapters(deps, a, id) {
  const s = libraryRight(deps, a),
    book = companyBook(s, id);
  return {
    rows: s.all(
      `SELECT i.chapter_id AS code,coalesce(c.title,'') AS title,c.notes,count(*) FILTER(WHERE i.rate_kind<>'NOT_PRICED') AS items
       FROM ra_sor_items i LEFT JOIN ra_sor_chapters c ON c.book_id=i.book_id AND c.code=i.chapter_id AND c.deleted_at IS NULL
       WHERE i.company_id=? AND i.book_id=? AND i.deleted_at IS NULL AND i.chapter_id IS NOT NULL AND ${standing("i")}
       GROUP BY i.chapter_id ORDER BY c.position IS NULL,c.position,min(i.sort_key)`,
      s.c,
      book.id,
      today(deps),
    ),
  };
}
// A LIKE pattern for the words as they are typed: % and _ are plain letters.
export const holding = (w = "") => "%" + w.replace(/[\\%_]/g, "\\$&") + "%";
// Every word must stand in the code, the complete words or the unit.
function searchFor(text) {
  check(
    typeof text === "string" && text.length <= 200,
    422,
    "Check search text",
  );
  const list = text.trim().split(/\s+/).filter(Boolean).slice(0, 12);
  return {
    sql: list
      .map(
        () =>
          ` AND (i.code LIKE ? ESCAPE '\\' OR ${now("i", "l", "full_description")} LIKE ? ESCAPE '\\' OR ${now("i", "l", "unit")} LIKE ? ESCAPE '\\')`,
      )
      .join(""),
    args: list.flatMap((w) => Array(3).fill(holding(w))),
  };
}
const percent = (from, to) =>
  from ? Math.round(((to - from) * 10000) / from) / 100 : null;
export const itemOf = (r) => ({
  id: r.id,
  code: r.code,
  chapter: r.chapter_id,
  level: r.level,
  text: r.item_text,
  words: r.full_description,
  unit: r.unit,
  kind: r.rate_kind,
  rate: r.rate_paise,
  labour: r.rate_labour_paise,
  material: r.rate_material_paise,
  note: r.rate_note,
  analysis: r.data_book_ref,
  regions: r.region_rates_json ? JSON.parse(r.region_rates_json) : null,
  deleted: !!r.deleted,
  slip: r.slip_id && {
    id: r.slip_id,
    number: r.slip_number,
    from: r.slip_from,
    added: !!r.added,
  },
});
export function bookItems(deps, a, id, q = {}) {
  const s = libraryRight(deps, a),
    book = companyBook(s, id),
    list = editions(s, book.code),
    day = today(deps),
    page = pageOf(q.page),
    against = q.against
      ? list.find((e) => e.id === q.against && e.id !== id)
      : before(list, book),
    find = searchFor(q.search ?? "");
  check(!q.against || against, 422, "Choose the edition to compare with");
  check(!q.chapter || valid(q.chapter), 422, "Choose the chapter");
  const where = `WHERE i.company_id=? AND i.book_id=? AND i.deleted_at IS NULL AND ${standing("i")}${q.chapter ? " AND i.chapter_id=?" : ""}${find.sql}`,
    args = [s.c, id, day, ...(q.chapter ? [q.chapter] : []), ...find.args];
  const rows = s.all(
    `SELECT ${itemColumns},o.id AS old_id,${now("o", "ol", "rate_paise")} AS old_rate,${now("o", "ol", "unit")} AS old_unit,${gone("o", "ol")} AS old_deleted
     ${itemsFrom} LEFT JOIN ra_sor_items o ON o.book_id=? AND o.code=i.code AND o.deleted_at IS NULL AND ${standing("o")} ${withSlips("o", "ol", "ok")}
     ${where} ORDER BY coalesce(i.sort_key,i.code) LIMIT ? OFFSET ?`,
    ...slipDays(day),
    against?.id ?? "",
    day,
    ...slipDays(day),
    ...args,
    size,
    (page - 1) * size,
  );
  return {
    against: against && { id: against.id, year: against.year_label },
    rows: rows.map((r) => {
      const item = itemOf(r),
        old = r.old_id && !r.old_deleted && r.old_rate > 0,
        priced = item.kind !== "NOT_PRICED" && !item.deleted;
      return {
        ...item,
        isNew: !!against && priced && (!r.old_id || !!r.old_deleted),
        old: old ? { rate: r.old_rate, unit: r.old_unit } : null,
        // Two rates compare only when they are for the same unit.
        change:
          old && priced && r.old_unit === item.unit
            ? {
                paise: item.rate - r.old_rate,
                percent: percent(r.old_rate, item.rate),
              }
            : null,
      };
    }),
    total: s.one(
      `SELECT count(*) n ${itemsFrom} ${where}`,
      ...slipDays(day),
      ...args,
    ).n,
    page,
    size,
  };
}
// One path for both: the books of a project keep their own list.
export const anyBookItems = (deps, a, q, id) =>
  a?.userId && store(deps, a).find("ra_sor_books", id)?.company_wide
    ? bookItems(deps, a, id, q)
    : schedules(deps, a, q, id);
export function search(deps, a, q = {}) {
  const s = libraryRight(deps, a),
    page = pageOf(q.page),
    find = searchFor(q.q ?? ""),
    names = words(s);
  check(find.args.length, 422, "Type what to look for");
  const filters = [
    ["authority", "b.authority_id"],
    ["discipline", "b.discipline"],
    ["book", "b.code"],
    ["year", "b.year_label"],
    ["chapter", "i.chapter_id"],
  ].filter(([k]) => q[k]);
  check(
    filters.every(([k]) => valid(q[k])),
    422,
    "Check the filter",
  );
  const from = `${itemsFrom} JOIN ra_sor_books b ON b.id=i.book_id
     WHERE i.company_id=? AND b.company_wide=1 AND b.deleted_at IS NULL AND b.state IN ('APPROVED','SUPERSEDED') AND i.deleted_at IS NULL AND i.rate_kind<>'NOT_PRICED' AND ${standing("i")} AND NOT ${gone("i", "l")}
     ${filters.map(([, c]) => ` AND ${c}=?`).join("")}${find.sql}`,
    day = today(deps),
    args = [
      ...slipDays(day),
      s.c,
      day,
      ...filters.map(([k]) => q[k]),
      ...find.args,
    ];
  return {
    rows: s
      .all(
        `SELECT ${itemColumns},b.code AS book,b.year_label,b.state,b.authority_id,b.discipline,b.book_kind,b.title,
         (SELECT title FROM ra_sor_chapters c WHERE c.book_id=b.id AND c.code=i.chapter_id AND c.deleted_at IS NULL) AS chapter_title ${from}
         ORDER BY b.state='SUPERSEDED',b.code,b.effective_from DESC,coalesce(i.sort_key,i.code) LIMIT ? OFFSET ?`,
        ...args,
        size,
        (page - 1) * size,
      )
      .map((r) => ({
        ...itemOf(r),
        chapterTitle: r.chapter_title,
        book: {
          id: r.book_id,
          code: r.book,
          title: r.title,
          year: r.year_label,
          state: r.state,
          ...names.of(r),
        },
      })),
    total: s.one("SELECT count(*) n " + from, ...args).n,
    page,
    size,
  };
}
// The books that fit a tender: the ones of its state and of the authorities that
// stand over every state, each with the edition that counted on the day.
export function pick(deps, a, q = {}) {
  const s = libraryRight(deps, a),
    day = dayOf(deps, q.date),
    names = words(s);
  check(
    !q.discipline || names.works.some((x) => x.code === q.discipline),
    422,
    "Choose the discipline",
  );
  check(
    !q.state || states(s).some((x) => x.code === q.state),
    422,
    "Choose the state",
  );
  check(
    !q.authority || names.publishers.some((x) => x.id === q.authority),
    422,
    "Choose the authority",
  );
  const stateOf = new Map(names.publishers.map((x) => [x.id, x.state]));
  const fit = editions(s).filter(
    (e) =>
      released.includes(e.state) &&
      // Basic rates price a resource, never an item of a tender.
      e.book_kind !== "BASIC_RATES" &&
      (!q.discipline || e.discipline === q.discipline) &&
      (!q.authority || e.authority_id === q.authority) &&
      (!q.state ||
        [null, undefined, q.state].includes(stateOf.get(e.authority_id))),
  );
  return {
    day,
    rows: [...grouped(fit, "code").values()].map((list) => {
      const force = inForce(list, day);
      return {
        code: list[0].code,
        title: list[0].title,
        authorityId: list[0].authority_id,
        region: list[0].region_label,
        ...names.of(list[0]),
        inForce: force && brief(force),
        editions: list.map(brief),
      };
    }),
  };
}
