// Understands the sheets of a schedule of rates: where the heading is, what each column
// is, and what each row is (a chapter, a heading, an item, more words of the row above,
// an input of an analysis). It knows nothing of the database.
import { onlyOnce, unitFor } from "../../../shared/sorImport.js";
import { codeOf, withWords } from "./sorItems.js";
export const labelKey = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const words = (cell) => (cell?.t ?? "").replace(/\s+/g, " ").trim();
const meanings = [
  ["DESCRIPTION", /\b(descriptions?|particulars|specifications?|items? of work|name of (the )?(work|item)|nomenclature)\b/],
  ["UNIT", /^(units?|uom|per)\b/],
  ["QUANTITY", /^(qty|quantity|quantities)\b/],
  ["IGNORE", /\bamount\b/],
  ["LABOUR", /\blabou?r\b/],
  ["MATERIAL", /\bmaterials?\b/],
  ["REMARKS", /\b(remarks?|notes?|reference to|ref to)\b/],
  ["CHAPTER", /\b(chapter|section|sub ?head)\b/],
  ["RATE", /\b(rates?|price)\b/],
  ["CODE", /^(item )?(code|no|number)$|^item$|\b(item|code|dsr|ssr|sor|ref)( ref)? (no|code|number)\b/],
  ["CODE", /^(s|sl|sr|sn|serial) ?(no|number)?$/],
];
const meaning = (label) => meanings.find(([, test]) => test.test(labelKey(label)))?.[0] ?? null;
// ---------- the heading ----------
/** The row of the heading, the last row it reaches to, and the label of each column. */
export function headingOf(sheet, chosen = null) {
  const rows = sheet.rows.slice(0, 60);
  let best = null;
  for (const r of rows) {
    const found = new Set(r.cells.filter((c) => c && c.n === null && c.t.length <= 60).map((c) => meaning(c.t))),
      score = ["DESCRIPTION", "CODE", "UNIT", "RATE", "LABOUR", "MATERIAL", "QUANTITY"].filter((k) => found.has(k)).length;
    if (chosen ? r.n === chosen : found.has("DESCRIPTION") && score >= 2 && score > (best?.score ?? 0)) best = { score, r };
  }
  if (!best) return null;
  const top = best.r.n,
    across = sheet.merges.filter((m) => m.top === top && m.right > m.left),
    last = Math.max(top, ...sheet.merges.filter((m) => m.top === top && m.bottom < top + 4).map((m) => m.bottom), across.length ? top + 1 : 0),
    lines = sheet.rows.filter((r) => r.n >= top && r.n <= last),
    width = Math.max(0, ...sheet.rows.slice(0, 400).map((r) => r.cells.length));
  const columns = Array.from({ length: width }, (_, at) => {
    const label = [];
    for (const r of lines) {
      const over = sheet.merges.find((m) => m.top === r.n && m.left <= at && m.right >= at),
        w = words(r.cells[over ? over.left : at]);
      if (w && !label.includes(w)) label.push(w);
    }
    return { at, label: label.join(" · ") };
  });
  return { row: top, last, columns };
}
// ---------- the columns ----------
const numeric = (sheet, last, at) => {
  const cells = sheet.rows.filter((r) => r.n > last).slice(0, 300).flatMap((r) => (r.cells[at] ? [r.cells[at]] : []));
  return cells.length > 0 && cells.filter((c) => rateOf(c).paise != null || rateOf(c).none).length >= cells.length * 0.6;
};
const regionName = (label) => {
  const own = label.split(" · ").at(-1);
  return own.replace(/\b(rates?|in|rs|inr|for|of|circle rate)\b\.?|[₹()]/gi, " ").replace(/\s+/g, " ").trim() || own;
};
/** What each column is: as it was for this book before, or as its heading says. */
export function columnsOf(sheet, heading, learned = {}) {
  const taken = new Set(),
    list = heading.columns.map((c) => {
      const before = Object.hasOwn(learned, labelKey(c.label)) ? learned[labelKey(c.label)] : null;
      return { ...c, as: before?.as ?? (c.label ? meaning(c.label) : null), region: before?.region ?? null, before: !!before };
    });
  // "Item No" stands for the code where the sheet also has "S.No".
  const codes = list.filter((c) => c.as === "CODE" && !c.before);
  if (codes.length > 1) {
    const main = codes.find((c) => !/^(s|sl|sr|sn|serial)\b/.test(labelKey(c.label))) ?? codes[0];
    for (const c of codes) if (c !== main) c.as = "IGNORE";
  }
  const rates = list.filter((c) => c.as === "RATE" && !c.before);
  if (rates.length > 1) for (const c of rates) Object.assign(c, { as: "REGION", region: regionName(c.label) });
  for (const c of list)
    if (!c.as && /^[\p{L}][\p{L}\p{M}\d\s.&-]{2,50}$/u.test(c.label) && numeric(sheet, heading.last, c.at)) Object.assign(c, { as: "REGION", region: regionName(c.label) });
  if (!list.some((c) => ["RATE", "REGION"].includes(c.as))) {
    const amount = list.find((c) => /\bamount\b/.test(labelKey(c.label)) && !c.before);
    if (amount) amount.as = "RATE";
  }
  return list.map(({ at, label, as, region }) => {
    const kind = !as || (onlyOnce.includes(as) && taken.has(as)) ? "IGNORE" : as;
    taken.add(kind);
    return { at, label, as: kind, region: kind === "REGION" ? region || label : null };
  });
}
/** The map that the next year of the same book starts with: by the words of the heading. */
export const learn = (sheets) =>
  Object.fromEntries(sheets.filter((s) => s.use).flatMap((s) => s.columns.filter((c) => c.label).map((c) => [labelKey(c.label), { as: c.as, region: c.region }])));
// ---------- a cell with money ----------
const notes = /actual|analys|as per|quot|separate|market|invoice|see |refer|nil\b|n\.?\s?a\.?$|not applicable|included/i;
/** { paise }, { none } for a dash, { gone } for "Deleted", { note } for words, or { bad }. */
export function rateOf(cell) {
  if (!cell) return {};
  if (cell.n !== null) return cell.n < 0 ? { bad: true } : { paise: Math.round(Number((cell.n * 100).toPrecision(15))) };
  const t = cell.t.trim();
  if (/^[-–—.\s]+$/.test(t)) return { none: true };
  if (/^(deleted|omitted|withdrawn)\b/i.test(t)) return { gone: true };
  const m = /^(?:(?:rs|inr|re)\b\.?|₹)?\s*(\d[\d,]*)(?:\.(\d+))?\s*(?:\/-|\/=|only)?\s*(\*+|[([].*|(?:per|plus|excl|incl|as|see)\b.*)?$/i.exec(t);
  if (m) {
    const part = (m[2] ?? "").padEnd(3, "0"),
      paise = Number(m[1].replaceAll(",", "")) * 100 + Number(part.slice(0, 2)) + (Number(part[2]) >= 5 ? 1 : 0);
    return { paise, note: m[3]?.replace(/^[([]|[)\]]$/g, "").trim() || null };
  }
  return /\d/.test(t) || !notes.test(t) ? { bad: true } : { note: t };
}
// ---------- the rows ----------
const chapterRow = /^(?:chapter|section|part|sub[\s-]?head)\b\s*[-–:.]?\s*(?:no\.?\s*)?(\d+(?:\.\d+)?|[ivxlc]+|[a-z])\b\s*[-–:.]*\s*(.*)$/i;
const tabName = (name) => {
  const m = chapterRow.exec(name) ?? /^(\d+)\s*[-–:.]?\s+(.+)$/.exec(name);
  return m ? { code: m[1].toUpperCase(), title: m[2].trim() } : null;
};
const groups = [
  ["LABOUR", /\blabou?r\b/i],
  ["MATERIAL", /\bmaterials?\b/i],
  ["MACHINERY", /\b(machinery|machines?|plant|equipment)\b/i],
];
const perRow = /^(?:rate|cost)\s+(?:per|for)\b/i,
  sumRow = /^(total|sub[\s-]?total|overheads?|contractor'?s? profit|say|add|cost)\b/i;
const depth = (code) => Math.min(20, code.split(".").length - 1);
/**
 * Reads the ticked sheets. `units` are the units that a person gave to unknown words.
 * Answers items as the edition will hold them, chapters, errors, warnings and counts.
 */
export function readSheets(book, sheets, units = {}) {
  const items = [],
    chapters = new Map(),
    errors = [],
    warnings = [],
    changed = new Map(),
    seen = new Map();
  let joined = 0,
    skipped = 0;
  const addChapter = (code, title) => {
    const c = chapters.get(code) ?? { code, title: "", notes: "" };
    if (!c.title) c.title = title;
    chapters.set(code, c);
    return c;
  };
  for (const plan of sheets.filter((x) => x.use)) {
    const sheet = book.find((x) => x.name === plan.name);
    if (!sheet || !plan.header) continue;
    const at = Object.fromEntries(plan.columns.filter((c) => c.as !== "REGION").map((c) => [c.as, c.at])),
      regions = plan.columns.filter((c) => c.as === "REGION"),
      head = plan.columns.find((c) => c.as === "DESCRIPTION"),
      columnName = (kind) => plan.columns.find((c) => c.as === kind)?.label || kind,
      own = tabName(sheet.name),
      analyses = at.QUANTITY !== undefined,
      rows = sheet.rows.filter((r) => r.n > plan.last);
    let chapter = null,
      last = null,
      main = null,
      group = "OTHER",
      untitled = null,
      before = plan.last;
    const fault = (list, row, kind, column, value = "") => list.push({ sheet: sheet.name, row, kind, column, value: String(value).slice(0, 80) });
    const unitIn = (cell, row) => {
      const word = words(cell);
      if (!word) return "";
      const unit = (Object.hasOwn(units, word) && units[word]) || unitFor(word);
      if (!unit) {
        fault(errors, row, "UNIT", columnName("UNIT"), word);
        return null;
      }
      if (unit !== word) changed.set(word + "\n" + unit, (changed.get(word + "\n" + unit) ?? 0) + 1);
      return unit;
    };
    for (const r of rows) {
      const cell = (kind) => (at[kind] === undefined ? undefined : r.cells[at[kind]]),
        text = words(cell("DESCRIPTION")),
        mark = words(cell("CODE")).replace(/[.\s]+$/, ""),
        unitWord = words(cell("UNIT")),
        general = rateOf(cell("RATE")),
        // The labour and the material of a rate are not a rate by themselves.
        priced = [cell("RATE"), ...regions.map((c) => r.cells[c.at])].some(Boolean),
        first = text || mark || words(r.cells.find(Boolean)),
        gap = r.n > before + 1;
      before = r.n;
      if (!unitWord && !priced && !/^\p{Ll}/u.test(first)) {
        const c = chapterRow.exec(first) ?? (mark && text ? chapterRow.exec(mark + " " + text) : null);
        if (c && !(analyses && last)) {
          chapter = c[1].toUpperCase();
          const title = c[2].trim() || (text !== first ? text : "");
          untitled = title ? null : chapter;
          addChapter(chapter, title);
          last = main = null;
          continue;
        }
      }
      if (untitled && !mark && !unitWord && !priced) {
        addChapter(untitled, first);
        untitled = null;
        continue;
      }
      untitled = null;
      // The heading of the sheet, printed again on the next page.
      if (text && head && labelKey(text) === labelKey(head.label.split(" · ")[0])) continue;
      if (analyses && main) {
        const qty = cell("QUANTITY"),
          kind = groups.find(([, test]) => test.test(text))?.[0];
        if (!qty && !unitWord && !priced && kind && text.length <= 60) {
          group = kind;
          continue;
        }
        if (qty && !/^\d+(\.\d+)+$/.test(mark)) {
          const unit = unitIn(cell("UNIT"), r.n),
            n = qty.n ?? Number(qty.t.replaceAll(",", ""));
          if (!text) fault(errors, r.n, "WORDS", columnName("DESCRIPTION"));
          if (!(n >= 0)) fault(errors, r.n, "QUANTITY", columnName("QUANTITY"), qty.t);
          if (general.bad) fault(errors, r.n, "RATE", columnName("RATE"), words(cell("RATE")));
          last = { kind: group, text, unit: unit ?? unitWord, quantityMilli: Math.round(n * 1000), ratePaise: general.paise ?? null, row: r.n };
          main.inputs.push(last);
          continue;
        }
        // "Rate per cum" closes an analysis, with its figure in the last column.
        const result = !mark && perRow.test(text) && r.cells.map((c) => rateOf(c).paise).findLast(Boolean);
        if (result) {
          Object.assign(main, { rate: result, kind: "RATE", item: true, unit: main.unit || unitFor(text.replace(perRow, "").trim().split(/\s*[=(]/)[0]) || "" });
          continue;
        }
        if (!mark && (sumRow.test(text) || !text)) {
          skipped++;
          continue;
        }
      }
      if (!mark && !unitWord && !priced) {
        if (!text) continue;
        const c = chapter && chapters.get(chapter);
        if (last && !gap && !/^notes?\b/i.test(text)) {
          last.text = (last.text + " " + text).trim();
          joined++;
        } else if (c) {
          // The general notes of a chapter stand under its name, or below its items.
          c.notes = [c.notes, text].filter(Boolean).join("\n");
          last = null;
        } else {
          fault(warnings, r.n, "LEFT", columnName("DESCRIPTION"), text);
          last = null;
          skipped++;
        }
        continue;
      }
      // (a), (ii) under 5.1 is the code 5.1.A.
      const letter = /^\(?([a-z]{1,5})\)?$/i.exec(mark)?.[1],
        code = codeOf(letter && main ? main.code + "." + letter : mark);
      const faults = errors.length;
      if (!code) fault(errors, r.n, "CODE", columnName("CODE"), text);
      else if (code.length > 40) fault(errors, r.n, "LONG_CODE", columnName("CODE"), code);
      if (!text) fault(errors, r.n, "WORDS", columnName("DESCRIPTION"), code);
      const unit = unitIn(cell("UNIT"), r.n),
        byRegion = regions.flatMap((c) => {
          const x = rateOf(r.cells[c.at]);
          if (x.bad) fault(errors, r.n, "RATE", c.label, words(r.cells[c.at]));
          return x.paise ? [[c.region, x.paise]] : x.paise === 0 ? [[c.region, 0]] : [];
        }),
        marks = [general, ...regions.map((c) => rateOf(r.cells[c.at]))],
        part = (kind) => {
          const x = rateOf(cell(kind));
          if (x.bad) fault(errors, r.n, "RATE", columnName(kind), words(cell(kind)));
          return x.paise || null;
        },
        labour = part("LABOUR"),
        material = part("MATERIAL"),
        remark = words(cell("REMARKS"));
      if (general.bad || general.paise > 1e9) fault(errors, r.n, "RATE", columnName("RATE"), words(cell("RATE")));
      // Without a column of its own the rate is that of the first region, or labour and material together.
      const rate = general.paise ?? byRegion[0]?.[1] ?? (at.RATE === undefined && !regions.length && (labour || material) ? (labour ?? 0) + (material ?? 0) : null),
        gone = marks.some((x) => x.gone) || /^(deleted|omitted|withdrawn)\b/i.test(remark),
        note = [marks.find((x) => x.note)?.note, rate === 0 || !marks.some((x) => x.note) ? remark : ""].filter(Boolean).join(" · ").slice(0, 200);
      if (rate > 0 && (labour ?? 0) + (material ?? 0) > rate) fault(errors, r.n, "PARTS", columnName("RATE"), words(cell("RATE")));
      const named = words(cell("CHAPTER")),
        col = named && (tabName(named) ?? { code: named.toUpperCase().slice(0, 40), title: "" });
      if (col) addChapter(col.code, col.title);
      const item = {
        code,
        text,
        unit: unit ?? "",
        rate: rate ?? 0,
        kind: rate > 0 || gone ? "RATE" : rate === 0 || marks.some((x) => x.note) ? "AS_PER_ANALYSIS" : "NOT_PRICED",
        gone,
        // A unit or a dash says that the row is an item, not a heading.
        item: !!unitWord || priced,
        labour,
        material,
        regions: byRegion.filter(([, n]) => n > 0),
        note,
        inputs: [],
        chapter: col ? col.code : (chapter ?? own?.code ?? code.split(".")[0]),
        sheet: sheet.name,
        row: r.n,
        faulty: false,
      };
      if (own && !chapter && !col) addChapter(own.code, own.title);
      if (seen.has(code) && code) fault(errors, r.n, "DOUBLE", columnName("CODE"), code + " · " + seen.get(code));
      item.faulty = errors.length > faults;
      if (code && !seen.has(code)) seen.set(code, sheet.name + " " + r.n);
      items.push(item);
      last = item;
      if (!letter) main = item;
      group = "OTHER";
    }
  }
  // ---------- what only the whole book can say ----------
  const byCode = new Map(items.filter((i) => i.code).map((i) => [i.code, i])),
    over = (code) => {
      for (let n = code.lastIndexOf("."); n > 0; n = code.lastIndexOf(".", n - 1)) {
        const x = byCode.get(code.slice(0, n));
        if (x) return x;
      }
      return null;
    },
    parents = new Set(items.map((i) => over(i.code)).filter(Boolean));
  for (const i of items) {
    const say = (list, kind, column, value = "") => list.push({ sheet: i.sheet, row: i.row, kind, column, value: String(value).slice(0, 80) });
    if (i.text.length > 4000) {
      say(errors, "LONG", "Description", i.code);
      i.faulty = true;
    }
    // A deleted item may have lost its unit.
    if (i.gone && !i.unit) i.kind = "NOT_PRICED";
    // The unit may stand with the heading and the rates with its sub-items.
    if (!i.unit && !i.faulty && i.kind !== "NOT_PRICED") {
      for (let p = over(i.code); p && !i.unit; p = over(p.code)) i.unit = p.unit;
      if (!i.unit) {
        say(errors, "NO_UNIT", "Unit", i.code);
        i.faulty = true;
      }
    }
    if (i.kind === "NOT_PRICED" && parents.has(i) && !i.gone) i.item = false;
    if (i.item && !i.gone && !i.faulty) {
      if (i.kind === "AS_PER_ANALYSIS" && i.rate === 0) say(warnings, "ZERO", "Rate", [i.code, i.note].filter(Boolean).join(" · "));
      if (i.kind === "NOT_PRICED") say(warnings, "NO_RATE", "Rate", i.code);
    }
    if (i.text && i.text.length < 10 && !i.faulty && !over(i.code)) say(warnings, "SHORT", "Description", i.code + " · " + i.text);
    if (i.chapter && !chapters.has(i.chapter)) chapters.set(i.chapter, { code: i.chapter, title: byCode.get(i.chapter)?.text ?? "", notes: "" });
  }
  const good = items.filter((i) => !i.faulty && i.code),
    full = new Map(withWords(good.map((i) => ({ code: i.code, item_text: i.text, full_description: null }))).map((r) => [r.code, r.full_description])),
    order = (list) => list.sort((a, b) => sheets.findIndex((s) => s.name === a.sheet) - sheets.findIndex((s) => s.name === b.sheet) || a.row - b.row);
  for (const i of good) {
    i.words = full.get(i.code);
    i.level = depth(i.code);
  }
  const live = items.filter((i) => i.item);
  return {
    items: good,
    chapters: [...chapters.values()].map((c) => ({ code: c.code, title: (c.title || "Chapter " + c.code).slice(0, 200), notes: c.notes || null })),
    errors: order(errors),
    warnings: order(warnings),
    units: [...changed].map(([k, n]) => ({ from: k.split("\n")[0], to: k.split("\n")[1], n })).sort((a, b) => b.n - a.n),
    counts: {
      chapters: chapters.size,
      heads: items.length - live.length,
      items: live.length,
      subItems: live.filter((i) => depth(i.code) > 1).length,
      priced: live.filter((i) => i.kind === "RATE" && !i.gone).length,
      notPriced: live.filter((i) => i.kind !== "RATE").length,
      deleted: live.filter((i) => i.gone).length,
      inputs: items.reduce((n, i) => n + i.inputs.length, 0),
      joined,
      skipped,
    },
  };
}
