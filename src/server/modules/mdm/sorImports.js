// The import of a schedule of rates: the file is kept with its hash, read again on every
// step, checked, compared with the last edition, and saved as one draft edition. Nothing is
// used in a tender before its release through SOR_EDITION, like every edition.
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { rateDraft, rateEdit, rateView } from "../../../shared/rateSchedules.js";
import { alertOption, bookUnits, columnKinds, importFlag, importRight, mostBytes, onlyOnce } from "../../../shared/sorImport.js";
import { toWorkbook } from "../../../client/platform/print/toXlsx.js";
import { can } from "../../platform/authz/index.js";
import { storage } from "../../platform/files/storage.js";
import { kindOf, readWorkbook } from "../../platform/files/workbook.js";
import { filedUnder } from "../../platform/workflow/companyPapers.js";
import { bdOption } from "../bd/options.js";
import { files } from "../core/files/service.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, today } from "../updates/store.js";
import { draftEdition, editions, released, replaceBook, saveBook } from "./books.js";
import { authorities, disciplines, states } from "./masters.js";
import { urlOf } from "./partnerChanges.js";
import { readFacts } from "./schedules.js";
import { companyBook, editionItems, libraryRight } from "./sorLibrary.js";
import { columnsOf, headingOf, learn, readSheets } from "./sorReader.js";
const imports = "ra_sor_imports",
  maps = "ra_sor_import_maps",
  size = 100,
  // The first rows that the preview shows as they will be saved, and the faults of one answer.
  shown = 200;
export const excelTypes = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv",
};
export function importScope(deps, a) {
  const s = libraryRight(deps, a, importRight);
  check(isEnabled(deps.db, importFlag, deps.config.mode, a.companyId), 404, "Rate pages unavailable");
  return s;
}
const learnedFor = (s, authority, code) =>
  s.one(`SELECT * FROM ${maps} WHERE company_id=? AND authority_id=? AND code=? AND deleted_at IS NULL`, s.c, authority, code);
/** How the sheets of a file are read: as this book was read before, or as their headings say. */
function planOf(book, learned = {}) {
  const sheets = book.map((sheet) => {
    const heading = headingOf(sheet),
      columns = heading ? columnsOf(sheet, heading, learned) : [];
    return {
      name: sheet.name,
      use: !!heading && !sheet.hidden && columns.some((c) => c.as === "DESCRIPTION") && columns.some((c) => ["CODE", "UNIT", "RATE", "REGION"].includes(c.as)),
      header: heading?.row ?? null,
      last: heading?.last ?? null,
      columns,
    };
  });
  return sheets;
}
const bytesOf = (deps, r) => storage(deps.config.fileRoot).read(r.file_id, "original");
const sheetsOf = (r) => JSON.parse(r.sheets_json);
/** POST /mdm/sor/imports: the facts of the edition, and the file. */
export function postImport(deps, a, b, data, key) {
  const s = importScope(deps, a);
  check(Buffer.isBuffer(data) && data.length > 0, 422, "Choose the Excel file");
  check(data.length <= mostBytes, 413, "The file is larger than 25 MB");
  const kind = kindOf(data),
    name = String(b.fileName ?? "").trim();
  // A PDF is read into the same preview by a later prompt (ERP-373, `bd.rates.pdf_import`).
  check(kind !== "pdf", 422, "A PDF cannot be read yet. Choose the Excel file of the book");
  check(Object.hasOwn(excelTypes, kind), 422, "Use an Excel file (.xlsx or .xls) or a .csv file");
  check(valid(name) && !/[\\/\x00-\x1f]/.test(name), 422, "Invalid file name");
  for (const k of ["title", "source_note"]) check(!b[k] || valid(b[k]), 422, "Check the note");
  const facts = readFacts(s, b),
    others = editions(s, facts.code);
  check(
    others.every((x) => ["authority_id", "discipline", "book_kind"].every((k) => x[k] === facts[k])),
    422,
    "The code belongs to another book",
  );
  const taken = others.find((x) => x.year_label === facts.year_label);
  check(!taken || draftEdition(s, facts.code, facts.year_label), 409, "Edition already exists");
  const book = readWorkbook(data),
    before = learnedFor(s, facts.authority_id, facts.code),
    sheets = planOf(book, before && JSON.parse(before.columns_json));
  check(sheets.some((x) => x.use), 422, "No sheet has a heading with the description and the rate");
  const units = before ? JSON.parse(before.units_json) : {},
    { authority: _, ...fields } = facts,
    sha256 = createHash("sha256").update(data).digest("hex"),
    root = deps.config.fileRoot ?? "data/files",
    path = join(root, randomUUID() + ".import"),
    project_id = filedUnder(s);
  let back;
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(path, data, { flag: "wx", mode: 0o600 });
  try {
    return atomic(deps.db, () => {
      const kept = files(deps).adopt(a, { path, name, mime: excelTypes[kind], size: data.length, sha256, projectId: project_id }, key + "-file");
      back = kept.back;
      const id = s.save(imports, {
        ...fields,
        project_id,
        title: b.title?.trim() || others[0]?.title || null,
        source_note: b.source_note?.trim() || null,
        file_id: kept.file.id,
        sha256,
        sheets_json: JSON.stringify(sheets),
        units_json: JSON.stringify(units),
        counts_json: JSON.stringify(countsOf(readSheets(book, sheets, units))),
        mapped_from: before?.year_label ?? null,
      });
      files(deps).attach(a, { entityType: imports, entityId: id, kind: "schedule", fileId: kept.file.id }, key + "-link");
      return { id };
    });
  } catch (e) {
    back?.();
    throw e;
  } finally {
    rmSync(path, { force: true });
  }
}
const countsOf = (x) => ({ ...x.counts, errors: x.errors.length, warnings: x.warnings.length });
function importOf(s, id) {
  const r = valid(id) && s.find(imports, id);
  check(r, 404, "Import not found");
  return r;
}
const personOf = (s, id) => s.one("SELECT name FROM iam_users WHERE company_id=? AND id=?", s.c, id)?.name ?? "";
function head(s, r) {
  const book = r.book_id && s.find("ra_sor_books", r.book_id);
  return {
    id: r.id,
    version: r.version,
    state: r.state,
    code: r.code,
    title: r.title,
    year: r.year_label,
    authority: authorities(s).find((x) => x.id === r.authority_id)?.name ?? "",
    discipline: disciplines(s).find((x) => x.code === r.discipline)?.name ?? "",
    region: r.region_label,
    from: r.effective_from,
    by: personOf(s, r.created_by),
    at: r.created_at,
    savedAt: r.saved_at,
    counts: JSON.parse(r.counts_json),
    book: book && { id: book.id, state: book.state },
  };
}
/** GET /mdm/sor/imports: the log, and what the upload form offers. */
export function listImports(deps, a, q = {}) {
  const s = importScope(deps, a),
    page = Number(q.page ?? 1);
  check(Number.isSafeInteger(page) && page > 0, 422, "Check the page");
  const rows = s.all(`SELECT * FROM ${imports} WHERE company_id=? AND deleted_at IS NULL ORDER BY created_at DESC,id LIMIT 20 OFFSET ?`, s.c, (page - 1) * 20),
    books = new Map();
  for (const e of editions(s)) if (!books.has(e.code)) books.set(e.code, e);
  return {
    rows: rows.map((r) => ({ ...head(s, r), file: s.find("core_files", r.file_id)?.name ?? "" })),
    total: s.one(`SELECT count(*) n FROM ${imports} WHERE company_id=? AND deleted_at IS NULL`, s.c).n,
    page,
    size: 20,
    choices: {
      authorities: authorities(s).map((x) => ({ id: x.id, name: x.name })),
      disciplines: disciplines(s).map((x) => ({ code: x.code, name: x.name })),
      states: states(s),
      books: [...books.values()].map((e) => ({ code: e.code, title: e.title, authority: e.authority_id, discipline: e.discipline, kind: e.book_kind, region: e.region_label, state: e.state_code, year: e.year_label })),
    },
  };
}
/** GET /mdm/sor/imports/:id: the sheets, the first rows of each, and what each column is. */
export function readImport(deps, a, id) {
  const s = importScope(deps, a),
    r = importOf(s, id),
    file = s.find("core_files", r.file_id),
    book = readWorkbook(bytesOf(deps, r));
  return {
    ...head(s, r),
    file: { name: file.name, size: file.size_bytes, sha256: r.sha256, url: urlOf(deps, a, r.file_id) },
    mappedFrom: r.mapped_from,
    units: JSON.parse(r.units_json),
    knownUnits: Object.keys(bookUnits),
    canChange: r.state === "DRAFT" && r.created_by === a.userId,
    sheets: sheetsOf(r).map((plan) => {
      const sheet = book.find((x) => x.name === plan.name);
      return {
        ...plan,
        rows: sheet.rows.length,
        first: sheet.rows.filter((x) => x.n >= (plan.header ?? 1)).slice(0, 9).map((x) => ({ n: x.n, cells: Array.from({ length: plan.columns.length || Math.min(12, x.cells.length) }, (_, i) => x.cells[i]?.t.slice(0, 120) ?? "") })),
      };
    }),
  };
}
// The choices of a person over the sheets, checked against the file itself.
function planFrom(book, old, list) {
  check(Array.isArray(list) && list.length === old.length, 422, "Check the sheets");
  return old.map((was) => {
    const b = list.find((x) => x?.name === was.name),
      sheet = book.find((x) => x.name === was.name);
    check(b && typeof b.use === "boolean", 422, "Check the sheets");
    check(b.header == null || (Number.isSafeInteger(b.header) && b.header > 0), 422, "Choose the row of the heading");
    const heading = headingOf(sheet, b.header);
    if (!heading) {
      check(!b.use && b.header == null, 422, "Choose the row of the heading");
      return { ...was, use: false };
    }
    // Another row for the heading reads the columns anew.
    const moved = heading.row !== was.header || !Array.isArray(b.columns),
      columns = moved
        ? columnsOf(sheet, heading)
        : heading.columns.map(({ at, label }) => {
            const c = b.columns.find((x) => x?.at === at),
              as = c?.as ?? "IGNORE",
              region = typeof c?.region === "string" ? c.region.trim() : "";
            check(Object.hasOwn(columnKinds, as), 422, "Choose what the column is");
            check(as !== "REGION" || (region || label).length <= 60, 422, "The name of a region has at most 60 letters");
            return { at, label, as, region: as === "REGION" ? region || label : null };
          });
    if (b.use) {
      const kinds = columns.map((c) => c.as);
      check(onlyOnce.every((k) => kinds.filter((x) => x === k).length <= 1), 422, "Only one column of a sheet can be this");
      check(moved || (kinds.includes("DESCRIPTION") && kinds.includes("CODE")), 422, "Choose the columns of the code and the description");
      const regions = columns.filter((c) => c.as === "REGION").map((c) => c.region.toLowerCase());
      check(new Set(regions).size === regions.length, 422, "Two columns have the same region");
      check(!kinds.includes("REGION") || regions.every(Boolean), 422, "Name the region of the column");
    }
    return { name: was.name, use: b.use, header: heading.row, last: heading.last, columns };
  });
}
/** PUT /mdm/sor/imports/:id/map: the sheets, their columns, and the unit of an unknown word. */
export function putMap(deps, a, id, b) {
  const s = importScope(deps, a),
    r = importOf(s, id);
  check(r.created_by === a.userId, 403, "Only the maker can do this");
  check(r.state === "DRAFT", 409, "The edition of this file is saved already");
  check(b.version === r.version, 409, "Record changed");
  const units = b.units ?? JSON.parse(r.units_json);
  check(
    units && typeof units === "object" && !Array.isArray(units) && Object.keys(units).length <= 200 && Object.entries(units).every(([k, v]) => valid(k) && typeof v === "string" && Object.hasOwn(bookUnits, v)),
    422,
    "Choose a unit of the company",
  );
  const book = readWorkbook(bytesOf(deps, r)),
    sheets = b.sheets ? planFrom(book, sheetsOf(r), b.sheets) : sheetsOf(r);
  check(sheets.some((x) => x.use), 422, "Tick a sheet");
  s.save(imports, { sheets_json: JSON.stringify(sheets), units_json: JSON.stringify(units), counts_json: JSON.stringify(countsOf(readSheets(book, sheets, units))) }, r);
  return { id: r.id, version: r.version + 1 };
}
const read = (deps, r) => readSheets(readWorkbook(bytesOf(deps, r)), sheetsOf(r), JSON.parse(r.units_json));
/** GET /mdm/sor/imports/:id/preview */
export function previewImport(deps, a, id) {
  const s = importScope(deps, a),
    r = importOf(s, id),
    x = read(deps, r);
  return {
    ...head(s, r),
    counts: countsOf(x),
    chapters: x.chapters,
    errors: x.errors.slice(0, shown),
    warnings: x.warnings.slice(0, shown),
    unitsChanged: x.units,
    units: JSON.parse(r.units_json),
    knownUnits: Object.keys(bookUnits),
    canChange: r.state === "DRAFT" && r.created_by === a.userId,
    rows: x.items.slice(0, shown).map((i) => ({
      code: i.code,
      chapter: i.chapter,
      level: i.level,
      kind: i.kind,
      heading: !i.item,
      deleted: i.gone,
      words: i.words,
      unit: i.unit,
      rate: i.rate,
      labour: i.labour,
      material: i.material,
      note: i.note,
      regions: i.regions.length ? Object.fromEntries(i.regions) : null,
      inputs: i.inputs,
      sheet: i.sheet,
      row: i.row,
    })),
    more: Math.max(0, x.items.length - shown),
  };
}
const percent = (from, to) => Math.round(((to - from) * 10000) / from) / 100;
// The newest released edition of the book, other than the one that is being made.
const lastOf = (s, r) => editions(s, r.code).find((e) => released.includes(e.state) && e.id !== r.book_id && e.year_label !== r.year_label) ?? null;
/** What the file changes against the last edition, as that stands today with its slips. */
export function changes(deps, s, r, items) {
  const last = lastOf(s, r),
    alert = bdOption(s, alertOption);
  if (!last) return { last: null, alert, rows: [] };
  const old = new Map(editionItems(s, last, today(deps)).filter((i) => i.rate_kind !== "NOT_PRICED" && !i.deleted).map((i) => [i.code, i])),
    rows = [];
  const line = (i, o) => ({
    code: i?.code ?? o.code,
    words: i?.words ?? o.full_description,
    oldWords: i && o && i.words !== o.full_description ? o.full_description : null,
    unit: i?.unit ?? o.unit,
    oldUnit: o?.unit ?? null,
    rate: i && !i.gone ? i.rate : null,
    oldRate: o?.rate_paise ?? null,
    percent: i && o && !i.gone && o.rate_paise > 0 && i.rate > 0 && i.unit === o.unit ? percent(o.rate_paise, i.rate) : null,
  });
  for (const i of items.filter((x) => x.item)) {
    const o = old.get(i.code),
      x = line(i, o);
    if (o) old.delete(i.code);
    if (i.gone && !o) continue;
    const kind = i.gone ? "DELETED" : !o ? "NEW" : i.rate !== o.rate_paise || i.unit !== o.unit || x.oldWords ? "CHANGED" : "SAME";
    rows.push({ kind, ...x, alert: x.percent !== null && Math.abs(x.percent) > alert });
  }
  for (const o of old.values()) rows.push({ kind: "DELETED", ...line(null, o), alert: false });
  return { last: { id: last.id, year: last.year_label, from: last.effective_from }, alert, rows };
}
/** GET /mdm/sor/imports/:id/compare */
export function compareImport(deps, a, id, q = {}) {
  const s = importScope(deps, a),
    r = importOf(s, id),
    page = Number(q.page ?? 1),
    kind = q.kind ?? "CHANGED";
  check(Number.isSafeInteger(page) && page > 0, 422, "Check the page");
  check(["NEW", "CHANGED", "DELETED", "SAME"].includes(kind), 422, "Choose New, Changed, Deleted or Unchanged");
  const { last, alert, rows } = changes(deps, s, r, read(deps, r).items),
    of = (k) => rows.filter((x) => x.kind === k),
    list = of(kind);
  // What moved most stands first.
  if (kind === "CHANGED") list.sort((x, y) => Number(y.alert) - Number(x.alert) || Math.abs(y.percent ?? 0) - Math.abs(x.percent ?? 0));
  return {
    ...head(s, r),
    last,
    alertPercent: alert,
    kind,
    changes: { NEW: of("NEW").length, CHANGED: of("CHANGED").length, DELETED: of("DELETED").length, SAME: of("SAME").length, alerts: rows.filter((x) => x.alert).length },
    rows: list.slice((page - 1) * size, page * size),
    total: list.length,
    page,
    size,
  };
}
/** POST /mdm/sor/imports/:id/apply: one draft edition of one file, however often it is asked. */
export function applyImport(deps, a, id) {
  const s = importScope(deps, a),
    r = importOf(s, id);
  check(can(a, rateEdit), 403, "Rate access denied");
  if (r.state === "SAVED") return { id: r.book_id };
  check(r.created_by === a.userId, 403, "Only the maker can do this");
  const x = read(deps, r);
  check(!x.errors.length, 422, "Correct the errors of the file first");
  check(x.items.some((i) => i.item), 422, "The file has no item");
  const body = {
    ...Object.fromEntries(["authority_id", "discipline", "book_kind", "code", "title", "state_code", "region_label", "year_label", "effective_from", "effective_to", "file_id"].map((k) => [k, r[k]])),
    source_note: r.source_note,
    chapters: x.chapters,
    items: x.items.map((i) => ({
      code: i.code,
      chapter_id: i.chapter,
      level: i.level,
      text: i.text,
      unit: i.unit,
      rateKind: i.kind,
      rate_paise: i.rate,
      rateLabour: i.labour ?? undefined,
      rateMaterial: i.material ?? undefined,
      rateNote: i.note || undefined,
      regionRates: i.regions.length ? Object.fromEntries(i.regions) : undefined,
      deleted: i.gone,
      inputs: i.inputs.map(({ kind, text, unit, quantityMilli, ratePaise }) => ({ kind, words: text, unit, quantityMilli, ratePaise })),
      source: { sheet: i.sheet, row: i.row },
    })),
  };
  return atomic(deps.db, () => {
    const draft = draftEdition(s, r.code, r.year_label),
      book = draft ? replaceBook(deps, a, draft.id, body) : saveBook(deps, a, body),
      kept = learnedFor(s, r.authority_id, r.code);
    s.save(imports, { state: "SAVED", book_id: book.id, saved_at: instant(deps), counts_json: JSON.stringify(countsOf(x)) }, r);
    s.save(maps, { authority_id: r.authority_id, code: r.code, year_label: r.year_label, columns_json: JSON.stringify(learn(sheetsOf(r))), units_json: r.units_json }, kept);
    return { id: book.id };
  });
}
/** Who may open the file of an import: the people who see the library. */
export const importFiles = (deps) => ({
  [imports]: (a, id) => {
    const s = libraryFor(deps, a),
      r = s?.find(imports, id);
    if (!r) return null;
    return { projectId: r.project_id, canView: can(a, rateView), canAttach: r.created_by === a.userId && r.state === "DRAFT" && can(a, importRight), canRemove: false };
  },
});
const libraryFor = (deps, a) => {
  try {
    return libraryRight(deps, a);
  } catch (e) {
    if ([403, 404].includes(e.status)) return null;
    throw e;
  }
};
/** The file behind an edition, for the page of the book. */
export const sourceOf = (deps, a, s, book) => {
  const r = s.one(`SELECT * FROM ${imports} WHERE company_id=? AND book_id=? AND state='SAVED' AND deleted_at IS NULL ORDER BY saved_at DESC LIMIT 1`, s.c, book.id),
    file = r && s.find("core_files", r.file_id);
  return file ? { name: file.name, sha256: r.sha256, by: personOf(s, r.created_by), at: r.saved_at, url: urlOf(deps, a, file.id) } : null;
};
/** GET /mdm/sor/books/:id/export.xlsx: the book in the columns that the import reads. */
export function exportBook(deps, a, id) {
  const s = importScope(deps, a),
    book = companyBook(s, id),
    rows = editionItems(s, book, today(deps)),
    chapters = new Map(s.all("SELECT * FROM ra_sor_chapters WHERE company_id=? AND book_id=? AND deleted_at IS NULL ORDER BY position", s.c, id).map((c) => [c.code, c])),
    regions = [...new Set(rows.flatMap((r) => (r.region_rates_json ? Object.keys(JSON.parse(r.region_rates_json)) : [])))],
    labels = ["Item No", "Description", "Unit", "Rate", "Labour", "Material", ...regions, "Chapter", "Remarks"],
    money = (v) => (v == null ? "" : v / 100);
  check(rows.length, 404, "No matching items");
  return {
    fileName: [book.code, book.year_label].join("-").replace(/[^\w.-]+/g, "_") + ".xlsx",
    bytes: Buffer.concat(
      toWorkbook([
        {
          name: book.year_label.replace(/[\\/?*[\]:]/g, "-").slice(0, 31),
          columns: labels.map((label) => ({ label, type: ["Rate", "Labour", "Material", ...regions].includes(label) ? "money" : "" })),
          rows: rows.map((r) => {
            const by = r.region_rates_json ? JSON.parse(r.region_rates_json) : {},
              c = chapters.get(r.chapter_id);
            return [
              r.code,
              // A heading is printed once, over its items: the import joins the words again.
              r.item_text ?? r.full_description,
              r.unit,
              r.deleted ? "Deleted" : r.rate_kind === "NOT_PRICED" ? (r.unit ? "-" : "") : r.rate_paise ? money(r.rate_paise) : 0,
              money(r.rate_labour_paise),
              money(r.rate_material_paise),
              ...regions.map((k) => money(by[k])),
              c ? "Chapter " + c.code + " " + c.title : (r.chapter_id ?? ""),
              r.rate_note ?? "",
            ];
          }),
        },
      ]).map((x) => Buffer.from(x)),
    ),
  };
}
