import {
  editionType,
  indexPath,
  indexText,
  rateDraft,
  rateView,
} from "../../../shared/rateSchedules.js";
import { can } from "../../platform/authz/index.js";
import {
  companyPaper,
  filedUnder,
} from "../../platform/workflow/companyPapers.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, store, today } from "../updates/store.js";
import { editions, rateRight, released, sendForRelease } from "./books.js";
import { draftOf, isDraft, keepCircular, optional } from "./circulars.js";
import { authorities, states } from "./masters.js";
import { rateGate } from "./rates.js";
import { holding, indexOn, libraryRight } from "./sorLibrary.js";
import { urlOf } from "./partnerChanges.js";
// The percentage an authority gives over the base of an edition, for a place and
// from a day. It holds for one book, or without a book code for every book of
// the authority of that year. A new percentage is a new row; the older ones stay.
const table = "ra_cost_indexes",
  missing = "Cost index unavailable",
  size = 50;
const booksOf = (s, authority, year) =>
  editions(s).filter(
    (e) =>
      e.authority_id === authority &&
      e.year_label === year &&
      released.includes(e.state),
  );
// `state` is DRAFT but for the demo, which files what was released long ago.
export function saveCostIndex(deps, a, b, state = "DRAFT") {
  const s = rateRight(deps, a, rateDraft),
    old = draftOf(s, table, b ?? {}, missing),
    // The code of a book names its authority; without one the authority is given.
    books = b?.code
      ? editions(s, b.code).filter(
          (e) => e.year_label === b.year_label && released.includes(e.state),
        )
      : booksOf(s, b?.authority_id, b?.year_label),
    [book] = books;
  check(book, 422, "Choose a released edition");
  check(
    valid(b.place) &&
      b.place.trim().length <= 80 &&
      Number.isSafeInteger(b.index_milli) &&
      b.index_milli > 0 &&
      b.index_milli <= 1000000 &&
      date(b.effective_from),
    422,
    "Check the place, the index and the date",
  );
  check(
    b.effective_from >= book.effective_from,
    422,
    "The index starts before its edition",
  );
  check(
    !b.state_code || states(s).some((x) => x.code === b.state_code),
    422,
    "Choose the state",
  );
  // A district is written as the PIN code directory has it, where that is loaded.
  const place =
      s.one(
        "SELECT district FROM core_pincodes WHERE district=? COLLATE NOCASE AND (? IS NULL OR state_code=?) AND deleted_at IS NULL LIMIT 1",
        b.place.trim(),
        b.state_code || null,
        b.state_code || null,
      )?.district ?? b.place.trim(),
    row = {
      authority_id: book.authority_id,
      book_code: b.code ? book.code : null,
      year_label: book.year_label,
      place,
      state_code: b.state_code || null,
      index_milli: b.index_milli,
      effective_from: b.effective_from,
      circular: optional(b.circular),
      source_note: optional(b.source_note),
      file_id: b.fileId || null,
      ...(!old && { state }),
    };
  check(
    !s.one(
      "SELECT 1 FROM ra_cost_indexes WHERE company_id=? AND authority_id=? AND book_code IS ? AND year_label=? AND place=? COLLATE NOCASE AND effective_from=? AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL AND id<>?",
      s.c,
      row.authority_id,
      row.book_code,
      row.year_label,
      place,
      row.effective_from,
      old?.id ?? "",
    ),
    409,
    "This place has a cost index from this date already",
  );
  return atomic(deps.db, () => {
    const id = s.save(table, row, old);
    keepCircular(deps, a, table, id, b.fileId);
    return id;
  });
}
const name = (r) =>
  [
    "CI",
    r.book_code ?? r.authority_id.split(":").at(-1),
    r.year_label,
    r.place,
  ].join(" ");
export function releaseCostIndex(deps, a, id, key) {
  const s = libraryRight(deps, a, rateDraft),
    row = valid(id) && s.find(table, id);
  check(row, 404, missing);
  check(row.created_by === s.me, 403, "Only the maker can do this");
  sendForRelease(
    deps,
    a,
    row,
    { docNo: name(row), projectId: filedUnder(s) },
    key,
  );
  return { id };
}
export function postCostIndex(deps, a, b, key) {
  const s = libraryRight(deps, a, rateDraft);
  check(indexOn(s), 422, "Cost indexes are switched off");
  return atomic(deps.db, () => {
    const id = saveCostIndex(deps, a, b);
    if (b.send === true) releaseCostIndex(deps, a, id, key + ":send");
    return { id };
  });
}
export function listCostIndexes(deps, a, q = {}) {
  const s = libraryRight(deps, a),
    page = q.page ?? "1",
    people = authorities(s),
    day = today(deps);
  check(
    /^[1-9]\d{0,5}$/.test(page) &&
      [q.authority, q.place, q.id].every((v) => !v || valid(v)),
    422,
    "Check the filter",
  );
  const where = `FROM ra_cost_indexes x WHERE x.company_id=? AND x.deleted_at IS NULL AND (?='' OR x.authority_id=?) AND (?='' OR x.place LIKE ? ESCAPE '\\') AND (?='' OR x.id=?)`,
    args = [
      s.c,
      ...[q.authority, q.authority, q.place, holding(q.place), q.id, q.id].map(
        (v) => v || "",
      ),
    ],
    drafting = can(a, rateDraft) && indexOn(s),
    all = editions(s).filter((e) => released.includes(e.state));
  return {
    day,
    on: indexOn(s),
    rows: s
      .all(
        `SELECT x.*,(SELECT name FROM iam_users u WHERE u.id=x.created_by) AS maker,(SELECT name FROM core_files f WHERE f.id=x.file_id) AS file_name,
         x.state='APPROVED' AND x.effective_from<=? AND (x.effective_to IS NULL OR x.effective_to>=?) AND NOT EXISTS (SELECT 1 FROM ra_cost_indexes y WHERE y.company_id=x.company_id AND y.authority_id=x.authority_id AND y.book_code IS x.book_code AND y.year_label=x.year_label AND y.place=x.place COLLATE NOCASE AND y.state='APPROVED' AND y.deleted_at IS NULL AND y.effective_from<=? AND y.effective_from>x.effective_from) AS counts
         ${where} ORDER BY x.authority_id,x.place COLLATE NOCASE,x.year_label DESC,x.effective_from DESC,x.created_at DESC LIMIT ? OFFSET ?`,
        day,
        day,
        day,
        ...args,
        size,
        (page - 1) * size,
      )
      .map((x) => ({
        id: x.id,
        version: x.version,
        authorityId: x.authority_id,
        authority: people.find((p) => p.id === x.authority_id)?.name ?? "",
        code: x.book_code,
        year: x.year_label,
        place: x.place,
        stateCode: x.state_code,
        milli: x.index_milli,
        from: x.effective_from,
        circular: x.circular,
        note: x.source_note,
        file: x.file_id && {
          id: x.file_id,
          name: x.file_name,
          url: urlOf(deps, a, x.file_id),
        },
        state: x.state,
        counts: !!x.counts,
        maker: x.maker ?? "",
        mine: drafting && x.created_by === a.userId && isDraft(x),
      })),
    total: s.one("SELECT count(*) n " + where, ...args).n,
    page: Number(page),
    size,
    places: s
      .all(
        "SELECT DISTINCT place FROM ra_cost_indexes WHERE company_id=? AND deleted_at IS NULL ORDER BY place",
        s.c,
      )
      .map((r) => r.place),
    authorities: people
      .filter((p) => all.some((e) => e.authority_id === p.id))
      .map((p) => ({
        id: p.id,
        name: p.name,
        editions: all
          .filter((e) => e.authority_id === p.id)
          .map((e) => ({ code: e.code, year: e.year_label })),
      })),
    states: states(s),
    districts: s
      .all(
        "SELECT DISTINCT district,state_code AS state FROM core_pincodes WHERE deleted_at IS NULL ORDER BY district",
      )
      .map((r) => ({ name: r.district, state: r.state })),
    project: filedUnder(s),
    canDraft: drafting,
  };
}
export const indexPaper = (deps) =>
  companyPaper(deps, {
    type: editionType,
    table,
    canView: (a) => rateGate(deps, a.companyId) && can(a, rateView),
    submitContext: () => ({ firstOfKind: false }),
    card: (d) => ({ link: indexPath + "?id=" + d.doc_id }),
    details(d) {
      const x = store(deps, { companyId: d.company_id }).find(table, d.doc_id);
      return {
        costIndex: [
          x.authority_id,
          x.book_code,
          x.year_label,
          x.place,
          indexText(x.index_milli),
          x.effective_from,
          x.circular,
          x.file_id,
        ],
      };
    },
  });
