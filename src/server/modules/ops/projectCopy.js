import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { toWorkbook } from "../../../client/platform/print/toXlsx.js";
import { check } from "../eng/validators.js";
import { readable, scopeOf } from "./projectScope.js";
import { tablesOf } from "./projectPack.js";
const modules = {
  bill: "Billing",
  bim: "BIM models",
  bud: "Budget",
  core: "Company setup",
  ctr: "Contracts",
  est: "Estimates",
  fin: "Finance",
  hr: "Staff and attendance",
  hse: "Safety and environment",
  inv: "Stores",
  mdm: "Items and masters",
  msg: "Chat",
  ntf: "Approval notices",
  pay: "Pay totals",
  plan: "Planning",
  plant: "Machinery",
  proj: "Project",
  ra: "Rate analysis",
  rmc: "Concrete plant",
  wf: "Approvals",
};
const prefix = (table) => table.split("_")[0];
const short = /\b(wbs|boq|hsn|gst|eot|sor|loa|esg|dlp|ot|gl|ld)\b/gi;
const words = (name) => {
  const text = name
    .replaceAll("_", " ")
    .trim()
    .replace(short, (w) => w.toUpperCase());
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const moduleName = (table) => modules[prefix(table)] || words(prefix(table));
const snake = (key) => key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
export const lastFour = (value) => {
  const text = String(value).trim();
  // A short value would otherwise be shown in full.
  return "••••" + (text.length > 4 ? text.slice(-4) : "");
};
const included = (table) =>
  !readable.modulesOut.includes(prefix(table)) &&
  !readable.tablesOut.includes(table);
const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
export const plainDate = (value) =>
  value.slice(8, 10) +
  " " +
  months[+value.slice(5, 7) - 1] +
  " " +
  value.slice(0, 4);
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
function moment(value) {
  if (isDay(value)) return plainDate(value);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return value;
  // Stored times without a zone are already site time.
  const local = /Z$|[+-]\d{2}:\d{2}$/.test(value)
    ? new Date(Date.parse(value) + 19800000).toISOString()
    : value;
  return plainDate(local) + " " + local.slice(11, 16);
}
const rupees = (paise) =>
  "₹" +
  (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
// Units are stored in the column name.
function shape(table, name) {
  const base = name.replace(/_bp_milli$|_pct_milli$/, "");
  if (/(^|_)paise$/.test(name) || readable.money[table]?.includes(name))
    return {
      label: words(name.replace(/_?paise$/, "") || "amount") + " (₹)",
      money: true,
    };
  if (/_pct_milli$/.test(name))
    return { label: words(base) + " (%)", divide: 1000 };
  if (/_milli$/.test(name))
    return { label: words(name.slice(0, -6)), divide: 1000 };
  if (/_bp$/.test(name))
    return { label: words(name.slice(0, -3)) + " (%)", divide: 100 };
  if (/_micro$/.test(name))
    return { label: words(name.slice(0, -6)), divide: 1e6 };
  if (/_(id|by)$/.test(name))
    return {
      label:
        name === "created_by" ? "Entered by" : words(name.replace(/_id$/, "")),
    };
  return { label: name === "created_at" ? "Entered on" : words(name) };
}
function describe(value, key, label) {
  if (value === null || value === undefined || value === "") return "";
  const name = snake(key);
  if (readable.columnsOut.includes(name)) return "";
  if (readable.masked.test(name)) return lastFour(value);
  if (Array.isArray(value))
    return value
      .map((v) => describe(v, key, label))
      .filter(Boolean)
      .join(", ");
  if (typeof value === "object")
    return Object.entries(value)
      .map(([k, v]) => {
        const text = describe(v, k, label);
        return (
          text &&
          words(snake(k).replace(/_(paise|milli|bp|id)$/, "")) + ": " + text
        );
      })
      .filter(Boolean)
      .join("; ");
  if (typeof value === "number") {
    if (/paise$/.test(name)) return rupees(value);
    if (/milli$/.test(name)) return String(value / 1000);
    if (/_bp$/.test(name)) return value / 100 + "%";
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return moment(label(String(value)));
}
const labelColumns = [
  "doc_no",
  "number",
  "reference",
  "item_code",
  "name",
  "title",
  "label",
  "category",
  "code",
  "period_month",
];
const labelled = {
  iam_users: ["name"],
  hr_people: ["code", "name"],
  mdm_items: ["code", "name"],
  proj_wbs: ["code", "name"],
};
// One readable name for every record in the pack.
function labels(db, tables) {
  const names = new Map();
  for (const [t, columns] of Object.entries(tables)) {
    if (!columns.includes("id")) continue;
    const picked =
      labelled[t] ||
      labelColumns.filter((c) => columns.includes(c)).slice(0, 1);
    if (!picked.length) continue;
    for (const r of db
      .prepare(`SELECT id,${picked.map((c) => `"${c}"`).join()} FROM "${t}"`)
      .all()) {
      const text = picked
        .map((c) => r[c])
        .filter(Boolean)
        .join(" · ");
      if (text && !names.has(r.id)) names.set(r.id, String(text));
    }
  }
  return names;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function sheetNames() {
  const used = new Set();
  return (text) => {
    const base = text.replace(/[\\/?*[\]:]/g, " ").slice(0, 28);
    let name = base,
      n = 1;
    while (used.has(name.toLowerCase())) name = base + " " + ++n;
    used.add(name.toLowerCase());
    return name;
  };
}
const safe = (text) =>
  String(text)
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
    .replace(/^[. ]+|[. ]+$/g, "")
    .slice(0, 90) || "file";
export function registers(db) {
  const tables = tablesOf(db),
    named = labels(db, tables),
    companies = db
      .prepare("SELECT id FROM core_companies")
      .all()
      .map((c) => c.id + ":"),
    label = (v) =>
      named.get(v) ??
      (uuid.test(v) || companies.some((c) => v.startsWith(c))
        ? "Other record"
        : v);
  const workbooks = new Map();
  const add = (module, sheet) => {
    if (!workbooks.has(module))
      workbooks.set(module, { sheets: [], sheetName: sheetNames() });
    const book = workbooks.get(module);
    book.sheets.push({ ...sheet, name: book.sheetName(sheet.name) });
  };
  for (const [t, all] of Object.entries(tables)) {
    const rule = scopeOf(t, all);
    if (!included(t) || !["project", "child", "shared"].includes(rule?.kind))
      continue;
    const names = all.filter((c) => !readable.columnsOut.includes(c)),
      where = [
        all.includes("deleted_at") ? "deleted_at IS NULL" : "1",
        readable.rows[t] || "1",
      ];
    const rows = db
      .prepare(`SELECT * FROM "${t}" WHERE (${where.join(") AND (")})`)
      .all();
    if (!rows.length) continue;
    check(rows.length < 1048576, 409, "Too many rows for one sheet: " + t);
    const sql = db
      .prepare("SELECT sql FROM sqlite_master WHERE name=?")
      .get(t).sql;
    const columns = names.map((c) => {
      const { label, money, divide } = shape(t, c);
      const day = rows.every(
        (r) => r[c] === null || r[c] === "" || isDay(r[c]),
      );
      return {
        key: c,
        label,
        money,
        divide,
        yes: new RegExp("\\b" + c + " IN ?\\(0, ?1\\)").test(sql),
        type: money ? "money" : day ? "date" : "",
      };
    });
    add(moduleName(t), {
      name: words(t.slice(prefix(t).length + 1)),
      columns,
      rows: rows.map((r) =>
        columns.map(({ key, money, divide, yes, type }) => {
          const v = r[key];
          if (v === null || v === "") return "";
          if (readable.masked.test(key)) return lastFour(v);
          if (yes) return v ? "Yes" : "No";
          if (money && typeof v === "number") return v / 100;
          if (divide && typeof v === "number") return v / divide;
          if (typeof v === "number" || type === "date") return v;
          let text = v;
          if (/^[[{]/.test(v))
            try {
              text = describe(JSON.parse(v), key, label);
            } catch {
              // Ordinary text that starts with a bracket.
            }
          return moment(label(text)).slice(0, 32000);
        }),
      ),
    });
  }
  for (const [name, sql] of Object.entries(readable.totals)) {
    const rows = db.prepare(sql).all();
    if (!rows.length) continue;
    const keys = Object.keys(rows[0]);
    add(name, {
      name,
      columns: keys.map((k) => {
        const { label, money } = shape("", k);
        return { label, type: money ? "money" : "" };
      }),
      rows: rows.map((r) =>
        keys.map((k) => (/paise$/.test(k) ? r[k] / 100 : r[k])),
      ),
    });
  }
  return { workbooks, tables, named };
}
// Files that belong to a record left out of the copy are left out too.
function documents(db, tables, named) {
  const place = new Map(),
    out = new Set();
  const put = (id, table, record) => {
    if (included(table)) {
      if (!place.has(id)) place.set(id, { table, record });
    } else out.add(id);
  };
  const owners = new Map();
  for (const [t, columns] of Object.entries(tables)) {
    if (["core_record_files", "core_file_meta", "core_files"].includes(t))
      continue;
    if (columns.includes("id"))
      for (const { id } of db.prepare(`SELECT id FROM "${t}"`).all())
        if (!owners.has(id)) owners.set(id, t);
    const hidden = readable.rows[t];
    for (const f of db.prepare(`PRAGMA foreign_key_list("${t}")`).all())
      if (f.table === "core_files")
        for (const r of db
          .prepare(
            `SELECT id,"${f.from}" file,${hidden ? "(" + hidden + ")" : "1"} ok FROM "${t}" WHERE "${f.from}" IS NOT NULL`,
          )
          .all())
          if (r.ok) put(r.file, t, r.id);
          else out.add(r.file);
  }
  for (const r of db
    .prepare(
      "SELECT file_id,entity_type,entity_id FROM core_record_files WHERE deleted_at IS NULL",
    )
    .all())
    put(r.file_id, owners.get(r.entity_id) || r.entity_type, r.entity_id);
  for (const r of db
    .prepare(
      "SELECT file_id,entity_type,entity_id FROM core_file_meta WHERE entity_type IS NOT NULL",
    )
    .all())
    put(r.file_id, owners.get(r.entity_id) || r.entity_type, r.entity_id);
  const used = new Set();
  return db
    .prepare(
      "SELECT id,name FROM core_files WHERE deleted_at IS NULL ORDER BY received_at,id",
    )
    .all()
    .filter((f) => !out.has(f.id))
    .map((f) => {
      const p = place.get(f.id),
        record = p && named.get(p.record),
        folder = p ? moduleName(p.table) : "Other",
        title = safe((record ? record + " - " : "") + f.name),
        dot = title.lastIndexOf(".");
      let name = title,
        n = 1;
      while (used.has((folder + "/" + name).toLowerCase()))
        name =
          dot > 0
            ? title.slice(0, dot) + " " + ++n + title.slice(dot)
            : title + " " + ++n;
      used.add((folder + "/" + name).toLowerCase());
      return { id: f.id, folder, name: "files/" + safe(folder) + "/" + name };
    });
}
// Stored entries keep large photos out of memory.
export function writeZip(path, entries) {
  const fd = fs.openSync(path, "wx", 0o600),
    central = [];
  let offset = 0;
  const write = (b) => {
    let n = 0;
    while (n < b.length) n += fs.writeSync(fd, b, n, b.length - n);
    offset += b.length;
  };
  try {
    check(entries.length < 65535, 409, "Too many files for one readable copy");
    for (const e of entries) {
      const name = Buffer.from(e.name),
        header = Buffer.alloc(26);
      let body, crc, size, packed;
      if (e.data) {
        crc = crc32(e.data);
        size = e.data.length;
        body = deflateRawSync(e.data);
        packed = body.length;
      } else {
        crc = 0;
        size = packed = 0;
        const source = fs.openSync(
            e.path,
            fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW,
          ),
          buffer = Buffer.alloc(256 * 1024);
        try {
          for (let n; (n = fs.readSync(source, buffer)); size = packed += n)
            crc = crc32(buffer.subarray(0, n), crc);
        } finally {
          fs.closeSync(source);
        }
      }
      check(
        offset + packed < 0xfffffff0,
        409,
        "The readable copy is larger than 4 GB. Use the sealed file",
      );
      header.writeUInt16LE(20, 0);
      header.writeUInt16LE(0x0800, 2);
      header.writeUInt16LE(e.data ? 8 : 0, 4);
      header.writeUInt16LE(33, 8);
      header.writeUInt32LE(crc >>> 0, 10);
      header.writeUInt32LE(packed, 14);
      header.writeUInt32LE(size, 18);
      header.writeUInt16LE(name.length, 22);
      const at = Buffer.alloc(14);
      at.writeUInt32LE(offset, 10);
      central.push(Buffer.from([80, 75, 1, 2, 20, 0]), header, at, name);
      write(Buffer.concat([Buffer.from([80, 75, 3, 4]), header, name]));
      if (body) write(body);
      else {
        const source = fs.openSync(
            e.path,
            fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW,
          ),
          buffer = Buffer.alloc(256 * 1024);
        try {
          for (let n; (n = fs.readSync(source, buffer));)
            write(buffer.subarray(0, n));
        } finally {
          fs.closeSync(source);
        }
      }
    }
    const directory = Buffer.concat(central),
      end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    write(directory);
    write(end);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
const html = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const href = (name) => name.split("/").map(encodeURIComponent).join("/");
export function readableCopy(folder, manifest, out) {
  const db = new DatabaseSync(join(folder, "database.sqlite"), {
    readOnly: true,
  });
  let books, files;
  try {
    const { workbooks, tables, named } = registers(db);
    books = workbooks;
    files = documents(db, tables, named).map((f) => ({
      ...f,
      path: join(folder, "files", f.id + ".original"),
    }));
  } finally {
    db.close();
  }
  files = files.filter((f) => fs.existsSync(f.path));
  const entries = [],
    sections = [];
  for (const [name, { sheets }] of [...books].sort()) {
    const path = "excel/" + safe(name) + ".xlsx";
    entries.push({
      name: path,
      data: Buffer.concat(toWorkbook(sheets)),
    });
    sections.push(
      `<li><a href="${href(path)}">${html(name)}</a><small>${html(
        sheets.map((s) => s.name + " (" + s.rows.length + ")").join(", "),
      )}</small></li>`,
    );
  }
  const folders = Object.groupBy(files, (f) => f.folder);
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(
    manifest.project,
  )} · Project data</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:60rem;margin:0 auto;padding:1rem;color:#1b2733}h1{font-size:1.35rem;margin:0}h2{font-size:1.05rem;margin:1.25rem 0 .25rem}ul{list-style:none;margin:0;padding:0}li{padding:.4rem 0;border-bottom:1px solid #dde3ea}small{display:block;color:#51606f}a{color:#0b57a4;overflow-wrap:anywhere}.note{background:#fff4d6;padding:.5rem .75rem;border-radius:.5rem}</style></head><body>
<h1>${html(manifest.projectName)} · ${html(manifest.project)}</h1>
<p>Data as on ${html(moment(manifest.time))}</p>
<p class="note">This copy is not locked. Keep it in a safe place.</p>
<p>Identity and bank numbers show only the last four characters. Pay per person, health and discipline records are left out.</p>
<h2>Registers</h2><ul>${sections.join("") || "<li>No records</li>"}</ul>
<h2>Drawings, photos and documents</h2>${
    Object.entries(folders)
      .sort()
      .map(
        ([name, items]) =>
          `<h2>${html(name)} · ${items.length}</h2><ul>${items
            .map(
              (f) =>
                `<li><a href="${href(f.name)}">${html(f.name.split("/").at(-1))}</a></li>`,
            )
            .join("")}</ul>`,
      )
      .join("") || "<p>No files</p>"
  }</body></html>`;
  writeZip(out, [
    { name: "index.html", data: Buffer.from(page) },
    ...entries,
    ...files.map(({ name, path }) => ({ name, path })),
  ]);
  return { size: fs.statSync(out).size };
}
