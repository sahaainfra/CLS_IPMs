// A sheet of basic rates: the new rates of one place, made together and released by one
// paper, OWN_RATE. What is released is never changed; a new rate is a line of a new
// sheet and counts from its own day.
import {
  rateBases,
  rateLevels,
  rateLibraryPath,
  resourceKinds,
  surveyQuotes,
} from "../../../shared/basicRates.js";
import { ownRateType, rateDraft, rateView, sameUnit } from "../../../shared/rateSchedules.js";
import { can } from "../../platform/authz/index.js";
import { companyPaper, filedUnder } from "../../platform/workflow/companyPapers.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, store, today } from "../updates/store.js";
import { basicImpact } from "./basicImpact.js";
import { basicItemOf, basicRight, ownRatesOf, placeName, placeOf, rateAt, rateShown } from "./basicRates.js";
import { sendForRelease } from "./books.js";
import { draftOf, isDraft, optional } from "./circulars.js";
import { rateGate } from "./rates.js";
const table = "ra_rate_sheets",
  rates = "ra_resource_rates",
  missing = "Rate sheet unavailable",
  text = (v, most) => valid(v) && v.trim().length <= most;
export const nextReference = (s, name, letters) =>
  letters + "-" + String(s.one(`SELECT count(*) n FROM ${name} WHERE company_id=?`, s.c).n + 1).padStart(4, "0");
export const linesOf = (s, id) =>
  s.all(`SELECT * FROM ${rates} WHERE company_id=? AND sheet_id=? AND deleted_at IS NULL ORDER BY position`, s.c, id);
const placeIn = (h) => ({ level: h.level, state: h.state_code, city: h.city });
// Three quotations of one resource; the chosen one gives the rate.
function readSurvey(l, day) {
  const quotes = l.quotes;
  check(
    Array.isArray(quotes) &&
      quotes.length === surveyQuotes &&
      quotes.every(
        (x) => text(x?.supplier, 120) && Number.isSafeInteger(x.paise) && x.paise > 0 && date(x.date) && x.date <= day,
      ) &&
      new Set(quotes.map((x) => x.supplier.trim().toLowerCase())).size === surveyQuotes,
    422,
    "A market survey has three quotations of three suppliers",
  );
  check(Number.isInteger(l.chosen) && quotes[l.chosen], 422, "Choose one of the quotations");
  return {
    rate_paise: quotes[l.chosen].paise,
    quotes_json: JSON.stringify(
      quotes.map((x, i) => ({ supplier: x.supplier.trim(), paise: x.paise, date: x.date, ...(i === l.chosen && { chosen: true }) })),
    ),
  };
}
// One resource is one thing everywhere: its unit and kind do not change by place. What is
// on its way to a release counts too.
function oneThing(s, l, sheetId = "") {
  const known = s.one(
    `SELECT r.unit,r.kind FROM ${rates} r JOIN ${table} h ON h.id=r.sheet_id AND h.state IN ('SUBMITTED','RETURNED','APPROVED') AND h.deleted_at IS NULL WHERE r.company_id=? AND r.code=? AND h.id<>? AND r.deleted_at IS NULL LIMIT 1`,
    s.c,
    l.code,
    sheetId,
  );
  check(!known || (sameUnit(known.unit, l.unit) && known.kind === l.kind), 422, "This code stands for another unit or kind elsewhere");
}
function readLine(s, l, day, kept, sheetId) {
  check(
    typeof l?.code === "string" &&
      /^[A-Z0-9][A-Z0-9./-]{0,29}$/.test(l.code) &&
      text(l.name, 120) &&
      text(l.unit, 20) &&
      Object.hasOwn(resourceKinds, l.kind ?? "") &&
      date(l.effective),
    422,
    "Check the code, the name, the unit and the date",
  );
  // A line that came by a copy and was not touched keeps where it came from.
  const copied = l.basis === "COPIED" ? kept.find((x) => x.code === l.code && x.basis === "COPIED") : null;
  check(Object.hasOwn(rateBases, l.basis ?? "") && (l.basis !== "COPIED" || copied), 422, "Say where the rate comes from");
  check(
    !copied || (copied.rate_paise === l.ratePaise && sameUnit(copied.unit, l.unit)),
    422,
    "Say where the rate comes from",
  );
  const survey = l.basis === "MARKET_SURVEY" ? readSurvey(l, day) : null;
  check(survey || (Number.isSafeInteger(l.ratePaise) && l.ratePaise > 0 && l.ratePaise <= 1e11), 422, "Check the rate");
  oneThing(s, l, sheetId);
  check(!l.bookItemId || basicItemOf(s, l.bookItemId), 422, "Choose a basic rate of a released book");
  return {
    code: l.code,
    name: l.name.trim(),
    kind: l.kind,
    unit: l.unit.trim(),
    rate_paise: survey?.rate_paise ?? l.ratePaise,
    effective_from: l.effective,
    basis: l.basis,
    source_note: optional(l.source),
    at_source: l.kind === "MATERIAL" && l.atSource === true ? 1 : 0,
    quotes_json: survey?.quotes_json ?? null,
    book_item_id: l.bookItemId || null,
    copied_from_id: copied?.copied_from_id ?? null,
  };
}
// Two papers on their way for one resource of one place would undo each other.
function notWaiting(s, h, codes) {
  check(
    !s.one(
      `SELECT 1 FROM ${rates} r JOIN ${table} h ON h.id=r.sheet_id WHERE h.company_id=? AND h.level=? AND h.state_code IS ? AND h.city IS ? COLLATE NOCASE AND h.state IN ('SUBMITTED','RETURNED') AND h.deleted_at IS NULL AND r.deleted_at IS NULL AND h.id<>? AND r.code IN (SELECT value FROM json_each(?)) LIMIT 1`,
      s.c,
      h.level,
      h.state_code,
      h.city,
      h.id,
      JSON.stringify(codes),
    ),
    409,
    "A new rate of this resource is waiting for release already",
  );
}
// Writes a draft, its own lines whole. `state` is DRAFT but for the demo.
export function saveSheet(deps, a, b, state = "DRAFT") {
  const s = basicRight(deps, a, rateDraft),
    old = draftOf(s, table, b ?? {}, missing),
    p = old ? placeIn(old) : placeOf(s, b),
    before = old ? linesOf(s, old.id) : [];
  check(Array.isArray(b.lines) && b.lines.length > 0 && b.lines.length <= 500, 422, "Add a rate first");
  const lines = b.lines.map((l) => readLine(s, l, today(deps), before, old?.id));
  check(new Set(lines.map((l) => l.code)).size === lines.length, 422, "Each resource stands once");
  return atomic(deps.db, () => {
    const place = { level: p.level, state_code: p.state, city: p.city },
      id = s.save(
        table,
        {
          ...place,
          note: optional(b.note),
          ...(!old && { filed_under: filedUnder(s), reference: nextReference(s, table, "BR"), state }),
        },
        old,
      );
    notWaiting(s, { ...place, id }, lines.map((l) => l.code));
    for (const l of before)
      if (!lines.some((x) => x.code === l.code)) s.save(rates, { deleted_at: new Date((deps.clock ?? Date.now)()).toISOString() }, l);
    lines.forEach((l, position) => {
      const was = before.find((x) => x.code === l.code),
        row = { ...l, position };
      if (!was) s.save(rates, { ...row, sheet_id: id }, null);
      else if (Object.keys(row).some((k) => row[k] !== was[k])) s.save(rates, row, was);
    });
    return { id };
  });
}
export function releaseSheet(deps, a, id, key) {
  const s = basicRight(deps, a, rateDraft),
    row = valid(id) && s.find(table, id);
  check(row, 404, missing);
  check(row.created_by === s.me, 403, "Only the maker can do this");
  const lines = linesOf(s, id);
  check(lines.length, 422, "Add a rate first");
  for (const l of lines) oneThing(s, l, id);
  notWaiting(s, row, lines.map((l) => l.code));
  sendForRelease(deps, a, row, { docNo: row.reference, projectId: row.filed_under, type: ownRateType }, key);
  return { id };
}
export function postSheet(deps, a, b, key) {
  return atomic(deps.db, () => {
    const { id } = saveSheet(deps, a, b);
    if (b.send === true) releaseSheet(deps, a, id, key + ":send");
    return { id };
  });
}
// The own rates of one city as a draft for another one, from today on. What differs is
// then changed; an untouched line says where it was copied from.
export function copyPlace(deps, a, b) {
  const s = basicRight(deps, a, rateDraft),
    day = today(deps),
    from = placeOf(s, { ...b?.from, level: "CITY" }),
    to = placeOf(s, { ...b?.to, level: "CITY" });
  check(from.state !== to.state || from.city.toLowerCase() !== to.city.toLowerCase(), 422, "Choose another city");
  const list = ownRatesOf(s, from, day);
  check(list.length, 422, "This city has no rates of its own");
  return atomic(deps.db, () => {
    const id = s.save(table, {
      level: "CITY",
      state_code: to.state,
      city: to.city,
      copied_from: from.city,
      filed_under: filedUnder(s),
      reference: nextReference(s, table, "BR"),
      state: "DRAFT",
    });
    notWaiting(s, { level: "CITY", state_code: to.state, city: to.city, id }, list.map((r) => r.code));
    list.forEach((r, position) =>
      s.save(rates, {
        sheet_id: id,
        position,
        code: r.code,
        name: r.name,
        kind: r.kind,
        unit: r.unit,
        rate_paise: r.rate_paise,
        effective_from: day,
        basis: "COPIED",
        at_source: r.at_source,
        book_item_id: r.book_item_id,
        copied_from_id: r.id,
      }),
    );
    return { id, lines: list.length };
  });
}
// GET mdm/resource-rates/sheets/:id : the lines with the rate that holds now, and what
// the whole sheet would move.
export function readSheet(deps, a, id) {
  const s = basicRight(deps, a),
    h = valid(id) && s.find(table, id);
  check(h, 404, missing);
  const day = today(deps),
    place = placeIn(h),
    lines = linesOf(s, id);
  return {
    id: h.id,
    version: h.version,
    reference: h.reference,
    place: { ...place, name: placeName(s, place) },
    state: h.state,
    note: h.note,
    copiedFrom: h.copied_from,
    maker: s.person(h.created_by)?.name ?? s.one("SELECT name FROM iam_users WHERE id=?", h.created_by)?.name,
    project: h.filed_under,
    mine: h.created_by === s.me && isDraft(h) && can(a, rateDraft),
    lines: lines.map((l) => {
      const now = rateAt(s, place, l.code, day);
      return {
        ...rateShown(s, l),
        now: now && now.id !== l.id ? { paise: now.rate_paise, level: now.level, levelWord: rateLevels[now.level] } : null,
      };
    }),
    impact: basicImpact(deps, a, place, new Map(lines.map((l) => [l.code, l]))),
  };
}
export const sheetPaper = (deps) =>
  companyPaper(deps, {
    type: ownRateType,
    table,
    canView: (a) => rateGate(deps, a.companyId) && can(a, rateView),
    // As for an own rate: a central one needs the Commercial Manager, and so does one
    // that the Estimation Manager made.
    submitContext: (a, _project, id) => ({
      commercial: store(deps, a).find(table, id).level === "CENTRAL" || a.roles.some((r) => r.code === "ESTMGR"),
    }),
    card: (d) => ({ link: rateLibraryPath + "?id=" + d.doc_id + "&tab=sheet" }),
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        h = s.find(table, d.doc_id);
      return {
        place: [placeName(s, placeIn(h)), h.note],
        rates: linesOf(s, h.id).map((l) => [l.code, l.name, l.unit, l.rate_paise, l.effective_from, l.basis, l.source_note]),
      };
    },
  });
