import { bad, numberCell, wordCell } from "./workbook.js";
// The older .xls file: a small disk of sectors that holds one stream of records (BIFF8).
// Only the records with values are read.
const free = 0xfffffffa;
function stream(data) {
  const size = 1 << data.readUInt16LE(30),
    small = 1 << data.readUInt16LE(32),
    at = (n) => 512 + n * size + (size > 512 ? size - 512 : 0),
    table = [];
  for (let i = 0; i < 109; i++) table.push(data.readUInt32LE(76 + i * 4));
  for (let next = data.readUInt32LE(68), turns = 0; next < free && turns < 1000; turns++) {
    for (let i = 0; i < size / 4 - 1; i++) table.push(data.readUInt32LE(at(next) + i * 4));
    next = data.readUInt32LE(at(next) + size - 4);
  }
  const links = (list, where, width) => list.flatMap((n) => Array.from({ length: width / 4 }, (_, i) => data.readUInt32LE(where(n) + i * 4))),
    fat = links(table.filter((n) => n < free && at(n) + size <= data.length), at, size),
    chain = (first, next) => {
      const out = [];
      for (let n = first; n < free && out.length <= next.length; n = next[n] ?? free) out.push(n);
      return out;
    },
    whole = (first) => Buffer.concat(chain(first, fat).map((n) => data.subarray(at(n), at(n) + size))),
    folder = whole(data.readUInt32LE(48)),
    files = [];
  for (let p = 0; p + 128 <= folder.length; p += 128) {
    const long = folder.readUInt16LE(p + 64);
    if (long >= 2 && long <= 64)
      files.push({ name: folder.toString("utf16le", p, p + long - 2), type: folder[p + 66], first: folder.readUInt32LE(p + 116), size: folder.readUInt32LE(p + 120) });
  }
  const book = files.find((f) => f.name === "Workbook"),
    root = files.find((f) => f.type === 5);
  if (!book) bad(files.some((f) => f.name === "Book" || f.name === "EncryptedPackage") ? "Save the file as .xlsx without a password and choose it again" : undefined);
  if (book.size >= data.readUInt32LE(56)) return whole(book.first).subarray(0, book.size);
  const inside = whole(root.first),
    next = links(chain(data.readUInt32LE(60), fat), at, size);
  return Buffer.concat(chain(book.first, next).map((n) => inside.subarray(n * small, (n + 1) * small))).subarray(0, book.size);
}
// Words that may go on in the next record, where their width is said again.
function reader(parts) {
  let k = 0,
    p = 0;
  const turn = () => {
      while (k < parts.length && p >= parts[k].length) {
        k++;
        p = 0;
      }
      if (k >= parts.length) bad();
    },
    byte = () => {
      turn();
      return parts[k][p++];
    },
    two = () => byte() | (byte() << 8),
    skip = (n) => {
      for (; n > 0; ) {
        turn();
        const take = Math.min(n, parts[k].length - p);
        p += take;
        n -= take;
      }
    };
  return {
    words(long = two()) {
      const flags = byte(),
        runs = flags & 8 ? two() : 0,
        extra = flags & 4 ? two() + two() * 65536 : 0;
      let wide = flags & 1,
        out = "";
      while (long > 0) {
        if (p >= parts[k].length) {
          turn();
          wide = byte() & 1;
        }
        const take = Math.min(long, Math.floor((parts[k].length - p) / (wide ? 2 : 1)));
        if (!take) bad();
        out += parts[k].toString(wide ? "utf16le" : "latin1", p, p + take * (wide ? 2 : 1));
        p += take * (wide ? 2 : 1);
        long -= take;
      }
      skip(runs * 4 + extra);
      return out;
    },
  };
}
const short = (v) => {
  const b = Buffer.alloc(8);
  if (v & 2) return (v >> 2) / (v & 1 ? 100 : 1);
  b.writeUInt32LE((v & 0xfffffffc) >>> 0, 4);
  return b.readDoubleLE(0) / (v & 1 ? 100 : 1);
};
export function readXls(data) {
  const all = stream(data),
    records = function* (from) {
      for (let p = from; p + 4 <= all.length; ) {
        const id = all.readUInt16LE(p),
          size = all.readUInt16LE(p + 2);
        yield [id, all.subarray(p + 4, p + 4 + size)];
        p += 4 + size;
        if (id === 0x0a) return;
      }
    };
  const sheets = [],
    formats = new Map([[2, "0.00"]]),
    shown = [],
    shared = [];
  let list = null;
  for (const [id, d] of records(0)) {
    if (id === 0x2f) bad("Save the file as .xlsx without a password and choose it again");
    if (id === 0x809 && d.readUInt16LE(0) !== 0x600) bad("Save the file as .xlsx without a password and choose it again");
    if (id === 0x3c && list) list.push(d);
    else if (id !== 0xfc) list = null;
    if (id === 0xfc) {
      list = [d.subarray(8)];
      shared.push({ count: d.readUInt32LE(4), list });
    }
    if (id === 0x85 && d[5] === 0) sheets.push({ at: d.readUInt32LE(0), hidden: (d[4] & 3) > 0, name: reader([d.subarray(7)]).words(d[6]) });
    if (id === 0x41e) formats.set(d.readUInt16LE(0), reader([d.subarray(2)]).words());
    if (id === 0xe0) shown.push(d.readUInt16LE(2));
  }
  const strings = shared.flatMap(({ count, list }) => {
    const r = reader(list);
    return Array.from({ length: count }, () => r.words());
  });
  let total = 0;
  return sheets.map(({ at, name, hidden }) => {
    const rows = new Map(),
      merges = [];
    let asked = null;
    const put = (d, cell, column = d.readUInt16LE(2)) => {
        const n = d.readUInt16LE(0) + 1;
        if (!cell || column >= 120) return;
        if (!rows.has(n)) {
          rows.set(n, { n, cells: [] });
          if (++total > 60000) bad("The file has too many rows");
        }
        rows.get(n).cells[column] = cell;
      },
      number = (v, style) => numberCell(v, formats.get(shown[style]) ?? "");
    for (const [id, d] of records(at)) {
      if (id === 0xfd) put(d, wordCell(strings[d.readUInt32LE(6)] ?? ""));
      if (id === 0x204 || id === 0xd6) put(d, wordCell(reader([d.subarray(6)]).words()));
      if (id === 0x203) put(d, number(d.readDoubleLE(6), d.readUInt16LE(4)));
      if (id === 0x27e) put(d, number(short(d.readInt32LE(6)), d.readUInt16LE(4)));
      if (id === 0xbd) for (let p = 4, c = d.readUInt16LE(2); p + 6 <= d.length - 2; p += 6, c++) put(d, number(short(d.readInt32LE(p + 2)), d.readUInt16LE(p)), c);
      if (id === 0x06) {
        // The value that Excel kept for a formula. Words stand in the record after it.
        if (d.readUInt16LE(12) !== 0xffff) put(d, number(d.readDoubleLE(6), d.readUInt16LE(4)));
        else if (d[6] === 0) asked = d;
      }
      if (id === 0x207 && asked) {
        put(asked, wordCell(reader([d]).words()));
        asked = null;
      }
      if (id === 0xe5)
        for (let i = 0, p = 2; i < d.readUInt16LE(0); i++, p += 8)
          merges.push({ top: d.readUInt16LE(p) + 1, bottom: d.readUInt16LE(p + 2) + 1, left: d.readUInt16LE(p + 4), right: d.readUInt16LE(p + 6) });
    }
    return { name, hidden, merges, rows: [...rows.values()].sort((a, b) => a.n - b.n) };
  });
}
