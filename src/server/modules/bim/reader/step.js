// The text format of a model file (ISO-10303-21): lines like #12=IFCWALL('…',#3,$);
// The file is read from the disk in pieces. Every line is kept as it stands and is
// taken apart only when somebody asks for it. What a designer wrote is data.
import { createHash } from "node:crypto";
import { closeSync, openSync, readSync } from "node:fs";
/** A fault of the file that a person can act on. Its words go to the page. */
export class FileFault extends Error {}
// The end of a text, of a line, or the start of a remark.
const marks = /['";]|\/\*/g;
/** Every line of the file without its remarks. seen: each piece, for the hash. */
export function* statements(path, seen = () => {}, pieceSize = 4 * 1024 * 1024) {
  const file = openSync(path, "r"),
    bytes = Buffer.allocUnsafe(pieceSize);
  // head: what stood before a remark in the same line. i: how far the text is read.
  let text = "",
    head = "",
    from = 0,
    i = 0,
    inside = "";
  try {
    for (let n; (n = readSync(file, bytes, 0, pieceSize, null)) > 0; ) {
      seen(bytes.subarray(0, n));
      text = text.slice(from) + bytes.toString("latin1", 0, n);
      i -= from;
      from = 0;
      while (i < text.length) {
        if (inside) {
          const end = text.indexOf(inside, i);
          if (end < 0) {
            if (inside === "*/") {
              // A long remark is dropped as it comes. Its end may be cut in two, and the
              // star that opened it is not a part of its end.
              text = text.slice(Math.max(i, text.length - 1));
              i = from = 0;
              break;
            }
            i = text.length;
            break;
          }
          i = end + inside.length;
          if (inside === "*/") from = i;
          inside = "";
          continue;
        }
        marks.lastIndex = i;
        const m = marks.exec(text);
        if (!m) {
          i = text.endsWith("/") ? text.length - 1 : text.length;
          break;
        }
        i = marks.lastIndex;
        if (m[0] === ";") {
          yield (head + text.slice(from, m.index)).trim();
          head = "";
          from = i;
        } else if (m[0] === "/*") {
          head += text.slice(from, m.index);
          from = i;
          inside = "*/";
        } else inside = m[0];
      }
    }
  } finally {
    closeSync(file);
  }
}
// Colours, drawing texts and owners: nothing of them is needed here.
const unused =
  /^IFC(STYLED|COLOUR|SURFACESTYLE|PRESENTATION|CURVESTYLE|FILLAREA|TEXT|DRAUGHTING|INDEXEDCOLOUR|IMAGETEXTURE|OWNERHISTORY|PERSON|POSTALADDRESS|TELECOMADDRESS|ACTORROLE|PLANARBOX)/;
const line = /^#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(/i;
// Letters outside ASCII are written as \X2\0C35\X0\, \X\E9 or \S\i in these files.
const decoded = (raw) => {
  const text = raw
    .replaceAll("''", "'")
    .replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi, (_, hex) => hex.replace(/.{4}/g, (h) => String.fromCharCode(parseInt(h, 16))))
    .replace(/\\X4\\((?:[0-9A-F]{8})+)\\X0\\/gi, (_, hex) =>
      hex.replace(/.{8}/g, (h) => {
        const code = parseInt(h, 16);
        return code <= 0x10ffff ? String.fromCodePoint(code) : "";
      }),
    )
    .replace(/\\X\\([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\S\\(.)/g, (_, c) => String.fromCharCode(c.charCodeAt(0) + 128))
    .replaceAll("\\\\", "\\");
  return text.replace(/\p{C}/gu, " ").trim();
};
/** The parameters of a line. A text is {text}, a reference {ref}, a value with a name of
 *  its own {type, value}, a word between points the word, $ and * are null. */
export function parameters(raw) {
  let i = 0;
  const end = raw.length;
  const space = () => {
    while (i < end && raw.charCodeAt(i) <= 32) i++;
  };
  function list() {
    const out = [];
    for (;;) {
      space();
      if (i >= end || raw[i] === ")") {
        i++;
        return out;
      }
      if (raw[i] === ",") {
        i++;
        continue;
      }
      out.push(one());
    }
  }
  function one() {
    const c = raw[i];
    if (c === "(") {
      i++;
      return list();
    }
    if (c === "'" || c === '"') {
      let to = i + 1;
      for (;;) {
        to = raw.indexOf(c, to);
        if (to < 0) to = end;
        if (raw[to + 1] !== c) break;
        to += 2;
      }
      const text = raw.slice(i + 1, to);
      i = to + 1;
      return { text };
    }
    if (c === "#") {
      const from = ++i;
      while (i < end && raw.charCodeAt(i) >= 48 && raw.charCodeAt(i) <= 57) i++;
      return { ref: Number(raw.slice(from, i)) };
    }
    if (c === ".") {
      const to = raw.indexOf(".", i + 1),
        word = raw.slice(i + 1, to < 0 ? end : to);
      i = to < 0 ? end : to + 1;
      return word;
    }
    if (c === "$" || c === "*") {
      i++;
      return null;
    }
    const from = i;
    while (i < end && !",() \n\r\t".includes(raw[i])) i++;
    const word = raw.slice(from, i);
    space();
    if (raw[i] === "(") {
      i++;
      return { type: word.toUpperCase(), value: list()[0] ?? null };
    }
    // A reader that meets something else goes on with the next parameter.
    if (from === i) i++;
    return Number(word);
  }
  return list();
}
/** A text or a value of any kind as words, null when nothing stands there. */
export const wordsOf = (x) => {
  if (x === null || x === undefined) return null;
  if (typeof x === "number") return Number.isFinite(x) ? String(x) : null;
  if (typeof x === "string") return { T: "Yes", F: "No", U: null }[x] === undefined ? x : { T: "Yes", F: "No", U: null }[x];
  if (x.type) return wordsOf(x.value);
  if (x.text !== undefined) return decoded(x.text).slice(0, 300) || null;
  return null;
};
export const numberOf = (x) => (typeof x === "number" ? x : x?.type ? numberOf(x.value) : null);
/** The whole file: `of(type)` gives the numbers of the lines of a type, `get` a line. */
export function openModel(path) {
  const hash = createHash("sha256"),
    lines = new Map(),
    types = new Map();
  let schema = null,
    ended = false,
    size = 0;
  for (const s of statements(path, (piece) => {
    hash.update(piece);
    size += piece.length;
  })) {
    if (s[0] !== "#") {
      if (!schema && /^FILE_SCHEMA/i.test(s)) schema = wordsOf(parameters(s.slice(s.indexOf("(") + 1))[0]?.[0])?.toUpperCase() ?? null;
      else if (/^END-ISO-10303-21/i.test(s)) ended = true;
      continue;
    }
    const m = line.exec(s);
    // A line of several types at once (units of old files) has no name before its bracket.
    if (!m) continue;
    const type = m[2].toUpperCase();
    if (unused.test(type)) continue;
    const id = Number(m[1]),
      numbers = types.get(type);
    lines.set(id, [type, s.slice(m[0].length)]);
    if (numbers) numbers.push(id);
    else types.set(type, [id]);
  }
  if (!ended) throw new FileFault("The model file ends too early. Ask the designer to send it again");
  const get = (ref) => {
    const id = typeof ref === "number" ? ref : ref?.ref,
      found = lines.get(id);
    return found ? { id, type: found[0], args: parameters(found[1]) } : null;
  };
  return {
    schema,
    size,
    hash: hash.digest("hex"),
    types: [...types.keys()],
    of: (type) => types.get(type) ?? [],
    /** Only the type of a line, without taking it apart. */
    typeOf: (ref) => lines.get(ref?.ref ?? ref)?.[0] ?? null,
    get,
  };
}
