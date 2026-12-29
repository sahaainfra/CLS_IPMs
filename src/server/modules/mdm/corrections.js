import {
  bookPath,
  editionType,
  rateDraft,
  rateView,
  slipActions,
} from "../../../shared/rateSchedules.js";
import { can } from "../../platform/authz/index.js";
import { companyPaper } from "../../platform/workflow/companyPapers.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { released, sendForRelease } from "./books.js";
import { draftOf, keepCircular, optional } from "./circulars.js";
import { rateGate } from "./rates.js";
import { codeOf, readItem, sortKey, withWords } from "./sorItems.js";
import { companyBook, editionItems, libraryRight } from "./sorLibrary.js";
// A correction slip of an authority over one released edition. The edition keeps
// what it was published with; the released slip stands over it from its day. A
// line holds the old and the new words and rate of one item.
const table = "ra_sor_corrections",
  linesTable = "ra_sor_correction_lines",
  missing = "Correction slip unavailable";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const given = (v, now) => (v === undefined ? now : v);
// The item after its change, as `readItem` takes it. What a line leaves out stays.
function changed(now, l) {
  const rate = given(l.rate, now.rate_paise),
    moved = rate !== now.rate_paise,
    regions = now.region_rates_json && JSON.parse(now.region_rates_json);
  check(
    !moved || !regions || l.regions,
    422,
    "Give the new rate of every region",
  );
  return {
    code: now.code,
    chapter_id: now.chapter_id,
    level: now.level,
    rateKind: now.rate_kind,
    dataBookRef: now.data_book_ref,
    unit: given(l.unit, now.unit),
    rate_paise: rate,
    // A new rate has its own split, or none.
    rateLabour: given(l.labour, moved ? null : now.rate_labour_paise),
    rateMaterial: given(l.material, moved ? null : now.rate_material_paise),
    rateNote: given(l.note, now.rate_note),
    regionRates: given(l.regions, regions),
    ...(now.item_text
      ? { text: given(l.text, now.item_text) }
      : { full_description: given(l.text, now.full_description) }),
  };
}
const kept = [
  "code",
  "chapter_id",
  "level",
  "rate_kind",
  "item_text",
  "full_description",
  "unit",
  "rate_paise",
  "rate_labour_paise",
  "rate_material_paise",
  "rate_note",
  "region_rates_json",
];
const values = (r) => Object.fromEntries(kept.map((k) => [k, r[k]]));
// What the slip does to the edition as it stands on its day. A heading with new
// words gives them to every item under it.
function plan(s, book, day, input) {
  const now = new Map(editionItems(s, book, day).map((r) => [r.code, r])),
    next = new Map(now),
    actions = new Map();
  const later = new Set(
    s
      .all(
        "SELECT DISTINCT l.item_id AS id FROM ra_sor_correction_lines l JOIN ra_sor_corrections c ON c.id=l.correction_id WHERE c.company_id=? AND c.book_id=? AND c.state='APPROVED' AND c.effective_from>=? AND l.deleted_at IS NULL",
        s.c,
        book.id,
        day,
      )
      .map((r) => r.id),
  );
  for (const l of input) {
    check(
      l && Object.hasOwn(slipActions, l.action ?? "") && valid(l.code),
      422,
      "Check the lines of the slip",
    );
    const code = codeOf(l.code),
      row = now.get(code);
    check(!actions.has(code), 422, "Duplicate item code");
    actions.set(code, l.action);
    if (l.action === "ADD") {
      check(
        !s.one(
          "SELECT 1 FROM ra_sor_items WHERE company_id=? AND book_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          book.id,
          code,
        ),
        422,
        "The edition has this item already",
      );
      next.set(
        code,
        readItem({
          code,
          chapter_id: l.chapter,
          level: l.level ?? 2,
          text: l.text,
          unit: l.unit,
          rate_paise: l.rate,
          rateKind: l.kind,
          rateLabour: l.labour,
          rateMaterial: l.material,
          rateNote: l.note,
          regionRates: l.regions,
        }),
      );
      continue;
    }
    check(row && !row.deleted, 422, "The edition has no such item");
    if (l.action === "DELETE")
      check(row.rate_kind !== "NOT_PRICED", 422, "A heading stays in the book");
    else {
      const after = { ...row, ...readItem(changed(row, l)) };
      check(
        !same(values(row), {
          ...values(after),
          full_description: after.item_text
            ? row.full_description
            : after.full_description,
        }),
        422,
        "Nothing changes in this item",
      );
      next.set(code, after);
    }
  }
  return withWords([...next.values()]).flatMap((r) => {
    const before = now.get(r.code),
      action = actions.get(r.code),
      heading = !action && before.full_description !== r.full_description;
    if (!action && !heading) return [];
    check(
      !before || !later.has(before.id),
      409,
      "A later slip changes this item already",
    );
    return {
      action: action ?? "CHANGE",
      by_heading: Number(heading),
      item_id: before?.id ?? null,
      old_description: before?.full_description ?? null,
      old_unit: before?.unit ?? null,
      old_rate_paise: before?.rate_paise ?? null,
      old_region_rates_json: before?.region_rates_json ?? null,
      ...values(r),
    };
  });
}
export function saveSlip(deps, a, b) {
  const s = libraryRight(deps, a, rateDraft),
    old = draftOf(s, table, b ?? {}, missing),
    book = companyBook(s, old?.book_id ?? b?.bookId);
  check(released.includes(book.state), 422, "Choose a released edition");
  check(
    valid(b.number) &&
      b.number.trim().length <= 40 &&
      date(b.slipDate) &&
      b.slipDate <= today(deps) &&
      date(b.effectiveFrom),
    422,
    "Check the number and the dates of the slip",
  );
  check(
    b.effectiveFrom >= book.effective_from,
    422,
    "The slip starts before its edition",
  );
  check(
    Array.isArray(b.lines) && b.lines.length > 0 && b.lines.length <= 500,
    422,
    "Include 1 to 500 items",
  );
  const number = b.number.trim();
  check(
    !s.one(
      "SELECT 1 FROM ra_sor_corrections WHERE company_id=? AND book_id=? AND number=? AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL AND id<>?",
      s.c,
      book.id,
      number,
      old?.id ?? "",
    ),
    409,
    "This slip is in the library already",
  );
  const lines = plan(s, book, b.effectiveFrom, b.lines);
  return atomic(deps.db, () => {
    const id = s.save(
      table,
      {
        project_id: book.project_id,
        book_id: book.id,
        number,
        slip_date: b.slipDate,
        effective_from: b.effectiveFrom,
        source_note: optional(b.note),
        file_id: b.fileId || null,
      },
      old,
    );
    keepCircular(deps, a, table, id, b.fileId);
    for (const l of old ? linesOf(s, id) : [])
      s.save(linesTable, { deleted_at: instant(deps) }, l);
    for (const l of lines)
      s.save(linesTable, {
        ...l,
        project_id: book.project_id,
        correction_id: id,
      });
    return id;
  });
}
const linesOf = (s, id) =>
  s.all(
    "SELECT * FROM ra_sor_correction_lines WHERE company_id=? AND correction_id=? AND deleted_at IS NULL ORDER BY rowid",
    s.c,
    id,
  );
export function releaseSlip(deps, a, id, key) {
  const s = libraryRight(deps, a, rateDraft),
    row = valid(id) && s.find(table, id);
  check(row, 404, missing);
  check(row.created_by === s.me, 403, "Only the maker can do this");
  const book = companyBook(s, row.book_id);
  unchanged(s, row, book);
  sendForRelease(
    deps,
    a,
    row,
    {
      docNo: [book.code, book.year_label, "Slip", row.number].join(" "),
      projectId: row.project_id,
    },
    key,
  );
  return { id };
}
export const postSlip = (deps, a, b, key) =>
  atomic(deps.db, () => {
    const id = saveSlip(deps, a, b);
    if (b.send === true) releaseSlip(deps, a, id, key + ":send");
    return { id };
  });
// Another slip may have been released since this one was made. Then its old
// words and rates are not the ones of the edition any more.
function unchanged(s, row, book) {
  const lines = linesOf(s, row.id),
    moved = "The edition changed after this slip was made. Send it back",
    input = lines
      .filter((l) => !l.by_heading)
      .map((l) => ({
        action: l.action,
        code: l.code,
        chapter: l.chapter_id,
        level: l.level,
        kind: l.rate_kind,
        text: l.item_text ?? l.full_description,
        unit: l.unit,
        rate: l.rate_paise,
        labour: l.rate_labour_paise,
        material: l.rate_material_paise,
        note: l.rate_note,
        regions: l.region_rates_json && JSON.parse(l.region_rates_json),
      }));
  let again;
  try {
    again = plan(s, book, row.effective_from, input);
  } catch (e) {
    // What the slip could do when it was made it cannot do now.
    check(!e.status, 409, moved);
    throw e;
  }
  const keys = Object.keys(again[0]),
    of = (list) =>
      list.map((l) => JSON.stringify(keys.map((k) => l[k]))).sort();
  check(same(of(lines), of(again)), 409, moved);
  return lines;
}
export const slipPaper = (deps) =>
  companyPaper(deps, {
    type: editionType,
    table,
    canView: (a) => rateGate(deps, a.companyId) && can(a, rateView),
    submitContext: () => ({ firstOfKind: false }),
    card(d) {
      const slip = store(deps, { companyId: d.company_id }).find(
        table,
        d.doc_id,
      );
      return { link: bookPath + "?id=" + slip.book_id + "&tab=slips" };
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        r = s.find(table, d.doc_id);
      return {
        slip: [r.number, r.slip_date, r.effective_from, r.file_id],
        lines: linesOf(s, r.id).map((l) => [
          l.action,
          l.code,
          l.old_description,
          l.old_rate_paise,
          l.full_description,
          l.rate_paise,
          l.region_rates_json,
        ]),
      };
    },
    onApproved(s, row) {
      const book = companyBook(s, row.book_id);
      for (const l of unchanged(s, row, book))
        if (l.action === "ADD") {
          s.save(
            linesTable,
            {
              item_id: s.save("ra_sor_items", {
                ...values(l),
                sort_key: sortKey(l.code),
                project_id: row.project_id,
                book_id: row.book_id,
                correction_id: row.id,
              }),
            },
            l,
          );
        }
    },
  });
