import { bookKinds, escalations } from "../../../shared/rateSchedules.js";
import { bdOption } from "../bd/options.js";
import { check, valid } from "../eng/validators.js";
import { scale } from "../est/analysis.js";
import { editions, released } from "./books.js";
import { authorities } from "./masters.js";
import {
  companyBook,
  dayOf,
  indexOn,
  itemOf,
  itemOn,
  libraryRight,
} from "./sorLibrary.js";
// The rate of a schedule item on a day and at a place, one step after another:
// the edition or its region, the slip in force, and the cost index. Every step
// says where it comes from. Nothing here is stored.
//
// The index of one edition of a book for a place on a day. The book's own index
// stands before the one for every book of the authority; the newest day counts.
export function indexOf(s, book, place, day) {
  const row = s.one(
    `SELECT * FROM ra_cost_indexes WHERE company_id=? AND authority_id=? AND year_label=? AND (book_code IS NULL OR book_code=?) AND place=? COLLATE NOCASE
     AND state='APPROVED' AND deleted_at IS NULL AND effective_from<=? ORDER BY book_code IS NULL,effective_from DESC LIMIT 1`,
    s.c,
    book.authority_id,
    book.year_label,
    book.code,
    place,
    day,
  );
  return row && (!row.effective_to || row.effective_to >= day) ? row : null;
}
const source = (x) => ({
  id: x.id,
  place: x.place,
  milli: x.index_milli,
  from: x.effective_from,
  circular: x.circular,
  note: x.source_note,
  allBooks: x.book_code === null,
});
const placeOf = (v) => {
  check(v === undefined || v === "" || valid(v), 422, "Check the place");
  return v?.trim() || "";
};
export function lookupIndex(deps, a, q = {}) {
  const s = libraryRight(deps, a),
    book = companyBook(s, q.bookId),
    day = dayOf(deps, q.date),
    place = placeOf(q.place);
  check(place, 422, "Choose the place");
  const row = indexOn(s) && indexOf(s, book, place, day);
  return { day, place, index: row ? source(row) : null };
}
const bookFacts = (s, b) => ({
  id: b.id,
  code: b.code,
  title: b.title,
  year: b.year_label,
  state: b.state,
  kind: bookKinds[b.book_kind],
  authority: authorities(s).find((x) => x.id === b.authority_id)?.name ?? "",
  note: b.source_note,
});
export function rateOf(s, id, { place, day, region = "", escalateTo = "" }) {
  const own = valid(id) && s.find("ra_sor_items", id);
  check(own, 404, "Schedule item unavailable");
  const book = companyBook(s, own.book_id);
  check(released.includes(book.state), 422, "The edition is not released yet");
  check(day >= book.effective_from, 422, "The edition starts after this date");
  const row = itemOn(s, id, day),
    item = itemOf(row);
  check(row.stands, 422, "A later slip adds this item");
  check(!item.deleted, 422, "This item is deleted on this date");
  check(item.kind !== "NOT_PRICED", 422, "A heading has no rate");
  const first = own.region_rates_json && JSON.parse(own.region_rates_json);
  check(
    !region || (item.regions && Object.hasOwn(item.regions, region)),
    422,
    "Choose a region of the book",
  );
  const pickRate = (regions, rate) =>
      region && regions && Object.hasOwn(regions, region)
        ? regions[region]
        : rate,
    slipStep = (slip, added, amount) => ({
      kind: "SLIP",
      number: slip.number,
      from: slip.from ?? slip.effective_from,
      added,
      region: region || null,
      paise: amount,
    }),
    base = pickRate(first, own.rate_paise),
    // A slip may have added the item, and a later one changed it.
    steps = [
      own.correction_id
        ? slipStep(s.find("ra_sor_corrections", own.correction_id), true, base)
        : {
            kind: region ? "REGION" : "EDITION",
            region: region || null,
            paise: base,
          },
    ];
  let paise = base;
  if (item.slip && item.slip.id !== own.correction_id) {
    paise = pickRate(item.regions, item.rate);
    steps.push(slipStep(item.slip, false, paise));
  }
  check(paise > 0, 422, "The rate of this item stands in its analysis");
  let level = null,
    missing = false;
  if (escalateTo) {
    check(
      bdOption(s, "bd.rates.escalate_old_year"),
      422,
      "Bringing an older year to today is switched off",
    );
    const target = editions(s, book.code).find((e) => e.id === escalateTo);
    check(
      target &&
        released.includes(target.state) &&
        target.effective_from > book.effective_from &&
        target.effective_from <= day,
      422,
      "Choose a newer released edition of this book",
    );
    check(place, 422, "Choose the place");
    const from = indexOf(s, book, place, day),
      to = indexOf(s, target, place, day);
    check(
      from && to,
      422,
      "Both editions need a cost index of this place on this date",
    );
    // Both indexes bring their own edition to the same day, so their ratio is
    // the step from the older edition to the newer one.
    paise = scale(paise, from.index_milli, to.index_milli);
    level = bookFacts(s, target);
    steps.push({
      kind: "ESCALATION",
      by: "COST_INDEX",
      from: source(from),
      to: source(to),
      year: target.year_label,
      paise,
    });
  } else if (place && indexOn(s)) {
    const index = indexOf(s, book, place, day);
    missing = !index;
    if (index) {
      paise = scale(paise, index.index_milli);
      steps.push({ kind: "INDEX", index: source(index), paise });
    }
  }
  return {
    item,
    book: bookFacts(s, book),
    day,
    place: place || null,
    region: region || null,
    steps,
    paise,
    // An escalated rate is no rate of a book. `level` is the edition it stands for.
    escalated: !!level,
    level,
    noIndex: missing,
  };
}
export function itemRate(deps, a, id, q = {}) {
  const s = libraryRight(deps, a);
  check(
    !q.escalateBy || Object.hasOwn(escalations, q.escalateBy),
    422,
    "Choose the index",
  );
  // The price indices of the company come with the price variation of Accounts.
  check(
    q.escalateBy !== "PRICE_INDEX",
    422,
    "No price index is in the ERP yet. Use the cost index of the authority",
  );
  check(
    [q.region, q.escalateTo].every(
      (v) => v === undefined || v === "" || valid(v),
    ),
    422,
    "Check the region and the edition",
  );
  return rateOf(s, id, {
    place: placeOf(q.place),
    day: dayOf(deps, q.date),
    region: q.region || "",
    escalateTo: q.escalateTo || "",
  });
}
