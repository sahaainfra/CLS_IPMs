import { inflateRawSync } from "node:zlib";
import { check } from "../../modules/eng/validators.js";
import { readXls } from "./workbookXls.js";
// Reads the values of an Excel or CSV file on the server. Formulas are never worked
// out (the value that Excel kept is read), links are never followed and nothing is
// written to the disk. A cell is { t, n }: its words as the sheet shows them, and its
// number when it is one.
const most = { rows: 60000, columns: 120, sheets: 200, bytes: 160 * 1024 * 1024 };
export const bad = (words = "The file cannot be read. Save it again in Excel") => check(false, 422, words);
const entity = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, k) => {
    if (k[0] !== "#") return entity[k] ?? all;
    const n = k[1].toLowerCase() === "x" ? parseInt(k.slice(2), 16) : Number(k.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
export const tidy = (s) => s.replace(/\u00a0/g, " ").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").trim();
// 5.1 in a cell that shows two decimals is the code 5.10.
export const numberCell = (v, format = "") => {
  const n = Number(Number(v).toPrecision(15));
  if (!Number.isFinite(n)) return null;
  const places = /^0\.(0{1,6})$/.exec(format)?.[1].length;
  return { t: places ? n.toFixed(places) : String(n), n };
};
export const wordCell = (v) => {
  // A quote before = + - @ keeps a sheet from reading the words as a formula.
  const t = tidy(v).replace(/^'(?=[=+@-])/, "");
  return t ? { t, n: null } : null;
};
// ---------- the parts of an .xlsx file ----------
function unzip(data) {
  const entries = new Map();
  let end = data.length - 22,
    room = most.bytes;
  while (end >= 0 && data.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) bad();
  let p = data.readUInt32LE(end + 16);
  for (let i = data.readUInt16LE(end + 10); i > 0; i--) {
    if (data.readUInt32LE(p) !== 0x02014b50) bad();
    const long = data.readUInt16LE(p + 28);
    entries.set(data.toString("utf8", p + 46, p + 46 + long).replace(/^\//, ""), {
      method: data.readUInt16LE(p + 10),
      size: data.readUInt32LE(p + 20),
      at: data.readUInt32LE(p + 42),
    });
    p += 46 + long + data.readUInt16LE(p + 30) + data.readUInt16LE(p + 32);
  }
  return (name) => {
    const e = entries.get(name);
    if (!e) return "";
    const from = e.at + 30 + data.readUInt16LE(e.at + 26) + data.readUInt16LE(e.at + 28),
      packed = data.subarray(from, from + e.size);
    if (![0, 8].includes(e.method) || room <= 0) bad();
    const out = e.method ? inflateRawSync(packed, { maxOutputLength: room }) : packed;
    room -= out.length;
    const text = out.toString("utf8");
    if (/<!DOCTYPE/i.test(text)) bad();
    return text;
  };
}
const attr = (tag, name) => plain(new RegExp("(?:^|\\s)" + name + '\\s*=\\s*"([^"]*)"').exec(tag)?.[1] ?? "");
// The pieces of a tag, whatever prefix the writer of the file gave it.
const pieces = (xml, tag) => xml.matchAll(new RegExp("<(?:\\w+:)?" + tag + "(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?" + tag + ">)", "g"));
const words = (xml) => {
  let out = "";
  for (const [, , t] of pieces(xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t")) out += plain(t ?? "");
  return out;
};
const columnOf = (ref) => {
  let n = 0;
  for (const c of ref) n = n * 26 + c.charCodeAt(0) - 64;
  return n - 1;
};
const place = (ref) => {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref);
  return m && { column: columnOf(m[1]), row: Number(m[2]) };
};
function readXlsx(data) {
  const part = unzip(data),
    book = part("xl/workbook.xml"),
    targets = new Map([...pieces(part("xl/_rels/workbook.xml.rels"), "Relationship")].map(([, a]) => [attr(a, "Id"), attr(a, "Target")])),
    strings = [...pieces(part("xl/sharedStrings.xml"), "si")].map(([, , s]) => words(s ?? "")),
    styles = part("xl/styles.xml"),
    formats = new Map([["2", "0.00"], ...[...pieces(styles, "numFmt")].map(([, a]) => [attr(a, "numFmtId"), attr(a, "formatCode")])]),
    shown = [...pieces(/<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(styles)?.[0] ?? "", "xf")].map(([, a]) => formats.get(attr(a ?? "", "numFmtId")) ?? "");
  const tabs = [...pieces(book, "sheet")].map(([, a]) => a);
  if (!tabs.length || tabs.length > most.sheets) bad();
  let count = 0;
  return tabs.map((a) => {
    const target = targets.get(attr(a, "\\w+:id")) ?? "",
      xml = part(target.startsWith("/") ? target.slice(1) : "xl/" + target),
      rows = [];
    let at = 0;
    for (const [, ra, inside] of pieces(/<(?:\w+:)?sheetData[\s\S]*?<\/(?:\w+:)?sheetData>/.exec(xml)?.[0] ?? "", "row")) {
      at = Number(attr(ra ?? "", "r")) || at + 1;
      if (!inside) continue;
      const cells = [];
      let column = -1;
      for (const [, ca, body] of pieces(inside, "c")) {
        const ref = place(attr(ca ?? "", "r"));
        column = ref ? ref.column : column + 1;
        if (column >= most.columns || !body) continue;
        const type = attr(ca ?? "", "t"),
          v = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1];
        const cell =
          type === "inlineStr" ? wordCell(words(body)) : v === undefined ? null : type === "s" ? wordCell(strings[Number(v)] ?? "") : ["str", "e", "b"].includes(type) ? wordCell(plain(v)) : numberCell(v, shown[Number(attr(ca ?? "", "s"))]);
        if (cell) cells[column] = cell;
      }
      if (cells.length) rows.push({ n: at, cells });
      if (++count > most.rows) bad("The file has too many rows");
    }
    return {
      name: attr(a, "name"),
      hidden: /hidden/i.test(attr(a, "state")),
      rows,
      merges: [...pieces(xml, "mergeCell")].flatMap(([, m]) => {
        const [from, to] = attr(m ?? "", "ref").split(":").map(place);
        return from && to ? [{ top: from.row, bottom: to.row, left: from.column, right: to.column }] : [];
      }),
    };
  });
}
// ---------- .csv ----------
function readCsv(data) {
  let text;
  if (data[0] === 0xff && data[1] === 0xfe) text = data.toString("utf16le");
  else
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
      text = data.toString("latin1");
    }
  text = text.replace(/^\ufeff/, "");
  if (text.includes("\u0000")) bad();
  const head = text.slice(0, 4000).replace(/"[^"]*"/g, ""),
    split = [",", ";", "\t"].map((c) => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0],
    rows = [];
  let cells = [],
    word = "",
    quoted = false,
    n = 1,
    line = 1;
  const put = () => {
      const cell = /^-?\d+(\.\d+)?$/.test(word.trim()) ? { t: word.trim(), n: Number(word) } : wordCell(word);
      if (cell && cells.length < most.columns) cells[cells.length] = cell;
      else cells.length++;
      word = "";
    },
    finish = () => {
      put();
      if (cells.some(Boolean)) rows.push({ n, cells });
      if (rows.length > most.rows) bad("The file has too many rows");
      cells = [];
      n = line;
    };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\n") line++;
    if (quoted) {
      if (c !== '"') word += c;
      else if (text[i + 1] === '"') word += text[++i];
      else quoted = false;
    } else if (c === '"' && !word.trim()) {
      quoted = true;
      word = "";
    } else if (c === split) put();
    else if (c === "\n") finish();
    else if (c !== "\r") word += c;
  }
  finish();
  return [{ name: "CSV", hidden: false, rows, merges: [] }];
}
/** The kind of a file by what stands in it, not by its name. */
export function kindOf(data) {
  if (data.length > 30 && data.readUInt32LE(0) === 0x04034b50) return "xlsx";
  if (data.length > 1024 && data.toString("hex", 0, 8) === "d0cf11e0a1b11ae1") return "xls";
  if (data.toString("latin1", 0, 5) === "%PDF-") return "pdf";
  return data.subarray(0, 4000).includes(0) && data[0] !== 0xff ? "other" : "csv";
}
/** Every sheet with its rows: [{ name, hidden, rows: [{ n, cells }], merges }]. */
export function readWorkbook(data) {
  const kind = kindOf(data);
  if (!["xlsx", "xls", "csv"].includes(kind)) bad("Use an Excel file (.xlsx or .xls) or a .csv file");
  try {
    return { xlsx: readXlsx, xls: readXls, csv: readCsv }[kind](data);
  } catch (e) {
    if (e.status) throw e;
    return bad();
  }
}
