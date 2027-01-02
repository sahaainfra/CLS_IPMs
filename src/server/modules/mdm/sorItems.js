import { rateKinds } from "../../../shared/rateSchedules.js";
import { inputKinds } from "../../../shared/sorImport.js";
import { check, valid } from "../eng/validators.js";
// The items of a schedule of the company: their facts, checked, and their words.
// The maker gives the words of the item alone; the server puts the words of its
// headings before them, so that a sub-item reads complete everywhere.
const paise = (v, least) =>
  Number.isSafeInteger(v) && v >= least && v <= 1000000000;
const part = (v) => v == null || paise(v, 0);
const words = (v, most) =>
  v == null || (typeof v === "string" && v.trim().length <= most);
export const codeOf = (v) => String(v).trim().toUpperCase();
// 5.22.6 stands after 5.3: every number counts as a number.
export const sortKey = (code) =>
  code.replace(/\d+/g, (n) => n.padStart(6, "0"));
function regions(v) {
  if (v == null) return null;
  const list =
    typeof v === "object" && !Array.isArray(v) ? Object.entries(v) : [];
  check(
    list.length > 0 &&
      list.length <= 200 &&
      list.every(
        ([name, n]) => valid(name) && name.length <= 60 && paise(n, 1),
      ),
    422,
    "Check the rates by region",
  );
  return JSON.stringify(
    Object.fromEntries(list.map(([name, n]) => [name.trim(), n])),
  );
}
// Where an imported item stands in its file, and the inputs of an analysis of a data book.
const fromFile = ({ source, inputs }) =>
  (source == null || (valid(source.sheet) && Number.isSafeInteger(source.row) && source.row > 0)) &&
  (inputs == null ||
    (Array.isArray(inputs) &&
      inputs.length <= 300 &&
      inputs.every((x) => Object.hasOwn(inputKinds, x?.kind ?? "") && words(x.words, 4000) && words(x.unit, 40) && Number.isSafeInteger(x.quantityMilli) && x.quantityMilli >= 0 && part(x.ratePaise))));
export function readItem(i) {
  const kind = i?.rateKind ?? "RATE",
    priced = kind === "RATE" && i?.deleted !== true;
  check(
    i &&
      valid(i.code) &&
      i.code.trim().length <= 40 &&
      Object.hasOwn(rateKinds, kind) &&
      (kind === "NOT_PRICED" ? words(i.unit, 40) : valid(i.unit)) &&
      (!i.chapter_id || valid(i.chapter_id)) &&
      Number.isInteger(i.level) &&
      i.level >= 0 &&
      i.level <= 20 &&
      words(i.text, 4000) &&
      words(i.full_description, 4000) &&
      !!(i.text ?? i.full_description)?.trim() &&
      paise(i.rate_paise ?? 0, priced ? 1 : 0) &&
      (kind !== "NOT_PRICED" || !i.rate_paise) &&
      part(i.rateLabour) &&
      part(i.rateMaterial) &&
      (!priced ||
        (i.rateLabour ?? 0) + (i.rateMaterial ?? 0) <= i.rate_paise) &&
      words(i.rateNote, 200) &&
      words(i.dataBookRef, 200) &&
      fromFile(i),
    422,
    "Check the item description, level, unit and rate",
  );
  return {
    code: codeOf(i.code),
    sort_key: sortKey(codeOf(i.code)),
    unit: i.unit?.trim() ?? "",
    chapter_id: i.chapter_id?.trim() || null,
    level: i.level,
    item_text: i.text?.trim() || null,
    full_description: i.full_description?.trim() || null,
    rate_kind: kind,
    rate_paise: i.rate_paise ?? 0,
    rate_labour_paise: i.rateLabour ?? null,
    rate_material_paise: i.rateMaterial ?? null,
    rate_note: i.rateNote?.trim() || null,
    region_rates_json: kind === "NOT_PRICED" ? null : regions(i.regionRates),
    data_book_ref: i.dataBookRef?.trim() || null,
    is_deleted_in_edition: Number(i.deleted === true),
    source_sheet: i.source?.sheet ?? null,
    source_row: i.source?.row ?? null,
    inputs_json: i.inputs?.length ? JSON.stringify(i.inputs) : null,
  };
}
// The heading of 5.1.3 is 5.1, or 5 where the book has no 5.1.
export function headingOf(rows, code) {
  let at = code.lastIndexOf(".");
  while (at > 0) {
    const row = rows.get(code.slice(0, at));
    if (row) return row;
    at = code.lastIndexOf(".", at - 1);
  }
  return null;
}
const join = (head, own) => head.replace(/[\s:;,.–-]+$/, "") + ", " + own;
// Gives every row its complete words. A row without words of its own keeps the
// complete words that it came with.
export function withWords(list) {
  const rows = new Map(list.map((r) => [r.code, r])),
    done = new Map();
  const full = (r) => {
    if (!done.has(r.code)) {
      const head = r.item_text && headingOf(rows, r.code);
      done.set(
        r.code,
        !r.item_text
          ? r.full_description
          : head
            ? join(full(head), r.item_text)
            : r.item_text,
      );
    }
    return done.get(r.code);
  };
  return list.map((r) => ({ ...r, full_description: full(r) }));
}
export function readItems(list) {
  check(
    Array.isArray(list) && list.length > 0 && list.length <= 20000,
    422,
    "Include 1 to 20000 items",
  );
  const rows = list.map(readItem);
  check(
    new Set(rows.map((r) => r.code)).size === rows.length,
    422,
    "Duplicate item code",
  );
  return withWords(rows);
}
export function readChapters(list) {
  if (list == null) return [];
  check(
    Array.isArray(list) &&
      list.length <= 500 &&
      list.every(
        (c) =>
          valid(c?.code) &&
          c.code.trim().length <= 40 &&
          valid(c.title) &&
          words(c.notes, 20000),
      ) &&
      new Set(list.map((c) => c.code.trim())).size === list.length,
    422,
    "Check the chapters of the book",
  );
  return list.map((c, position) => ({
    code: c.code.trim(),
    title: c.title.trim(),
    notes: c.notes?.trim() || null,
    position,
  }));
}
