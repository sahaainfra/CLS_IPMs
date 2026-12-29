import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import { join, resolve, sep, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { instant } from "../updates/store.js";
import { check } from "../eng/validators.js";
import { partsFolder } from "../bim/parts.js";

const digest = () => createHash("sha256");
function key({ config }) {
  const path = config.backupKeyFile;
  check(
    path &&
      isAbsolute(path) &&
      fs.lstatSync(path).isFile() &&
      !(fs.statSync(path).mode & 0o077),
    503,
    "Sealed company key required",
  );
  const bytes = fs.readFileSync(path);
  check(bytes.length === 32, 503, "Invalid company key");
  return bytes;
}
function under(root, path) {
  return path === root || path.startsWith(root + sep);
}
export const localRoot = (config) =>
  resolve(config.backupRoot || "data/backups");
// A project's packs have their own folder below both locations.
const folderOf = (project) =>
  project === undefined
    ? []
    : ["projects", encodeURIComponent(project).replace(/^\.+$/, "_")];
export function locations({ config, db }, target, id, project) {
  const local = localRoot(config),
    remote = config.backupTargets?.[target];
  check(
    typeof remote === "string" &&
      isAbsolute(remote) &&
      fs.statSync(remote).isDirectory(),
    503,
    "Separate storage required",
  );
  fs.mkdirSync(local, { recursive: true, mode: 0o700 });
  const files = resolve(config.fileRoot || "data/files");
  fs.mkdirSync(files, { recursive: true, mode: 0o700 });
  const dbPath = db.prepare("PRAGMA database_list").get().file;
  const dev = fs.statSync(remote).dev;
  check(
    [local, files, dbPath]
      .filter(Boolean)
      .every((path) => fs.statSync(path).dev !== dev),
    503,
    "Use a separate volume",
  );
  const source = fs.realpathSync(files);
  for (const d of [local, remote]) {
    const folder = fs.realpathSync(d);
    check(
      !under(source, folder) && !under(folder, source),
      503,
      "Keep archives outside file store",
    );
    if (config.backupKeyFile)
      check(
        !under(source, fs.realpathSync(config.backupKeyFile)) &&
          !under(folder, fs.realpathSync(config.backupKeyFile)),
        503,
        "Store key separately",
      );
  }
  check(/^[a-f0-9-]{36}$/.test(id));
  return [local, remote].map((dir) => {
    const folder = join(dir, ...folderOf(project));
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    return join(folder, id + ".cls");
  });
}
function chunks(path, fn, start = 0, end = fs.statSync(path).size) {
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW),
    buf = Buffer.alloc(256 * 1024);
  try {
    while (start < end) {
      const n = fs.readSync(
        fd,
        buf,
        0,
        Math.min(buf.length, end - start),
        start,
      );
      check(n > 0, 409, "Truncated archive");
      fn(buf.subarray(0, n));
      start += n;
    }
  } finally {
    fs.closeSync(fd);
  }
}
function sha(path) {
  const h = digest();
  chunks(path, (v) => h.update(v));
  return h.digest("hex");
}
function output(path, fn) {
  const fd = fs.openSync(path, "wx", 0o600);
  try {
    fn((b) => {
      let n = 0;
      while (n < b.length) n += fs.writeSync(fd, b, n, b.length - n);
    });
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
function counts(path) {
  const scratch = new DatabaseSync(path, { readOnly: true });
  try {
    check(
      scratch.prepare("PRAGMA integrity_check").get().integrity_check === "ok",
      409,
      "Integrity check failed",
    );
    const rows = {};
    for (const { name } of scratch
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
      )
      .all()) {
      check(/^\w+$/.test(name));
      rows[name] = scratch
        .prepare('SELECT count(*) n FROM "' + name + '"')
        .get().n;
    }
    return {
      rows,
      migration: scratch.prepare("SELECT max(id) id FROM core_migrations").get()
        .id,
    };
  } finally {
    scratch.close();
  }
}
function files(root, dir = "") {
  return fs
    .readdirSync(join(root, dir), { withFileTypes: true })
    .flatMap((e) => {
      const name = join(dir, e.name);
      // An upload of a model file that has not ended is no record yet.
      if (name === partsFolder) return [];
      if (e.isDirectory()) return files(root, name);
      check(e.isFile(), 409, "Unsafe file store entry");
      return [{ name: "files/" + name, path: join(root, name) }];
    });
}
// Where a scheduled run leaves its snapshot for the project packs.
export const snapshotIn = (folder) => (cadence) =>
  join(folder, "company-" + cadence + ".sqlite");
export function snapshot({ db }, path) {
  check(
    !db.isTransaction &&
      db.prepare("SELECT count(*) n FROM core_companies").get().n === 1,
    409,
    "Dedicated database required",
  );
  try {
    db.prepare("VACUUM INTO ?").run(path);
  } catch (error) {
    fs.rmSync(path, { force: true });
    throw error;
  }
}
// Encrypt the parts behind their manifest and write both copies.
export function seal(deps, head, entries, paths) {
  const secret = key(deps),
    parts = entries.map(({ name, path }) => ({
      name,
      size: fs.statSync(path).size,
      sha256: sha(path),
    }));
  const manifest = {
    ...head,
    fileCount: parts.length - 1,
    size: parts.reduce((n, p) => n + p.size, 0),
    ...counts(entries[0].path),
    parts,
  };
  const json = Buffer.from(JSON.stringify(manifest)),
    len = Buffer.alloc(4);
  len.writeUInt32BE(json.length);
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", secret, iv);
  output(paths[0], (write) => {
    write(iv);
    write(cipher.update(len));
    write(cipher.update(json));
    for (const e of entries) chunks(e.path, (b) => write(cipher.update(b)));
    write(cipher.final());
    write(cipher.getAuthTag());
  });
  output(paths[1], (write) => chunks(paths[0], write));
  return { bytes: fs.statSync(paths[0]).size, digest: sha(paths[0]) };
}
// `path` keeps the snapshot for the project packs of the same run.
export function createArchive(deps, r, path) {
  const { config } = deps,
    paths = locations(deps, r.target, r.id);
  key(deps);
  using scratch = path
    ? null
    : fs.mkdtempDisposableSync(join(tmpdir(), "cls-snapshot-"));
  path ||= join(scratch.path, "database.sqlite");
  snapshot(deps, path);
  return seal(
    deps,
    { id: r.id, company: r.company_id, time: instant(deps) },
    [
      { name: "database.sqlite", path },
      ...files(config.fileRoot || "data/files"),
    ],
    paths,
  );
}
// Authenticate the complete stream before interpreting any manifest fields.
// `inspect` sees the opened parts before they are removed.
export function unpack(deps, r, path, inspect) {
  using scratch = fs.mkdtempDisposableSync(join(tmpdir(), "cls-restore-"));
  const file = join(scratch.path, "payload"),
    size = fs.statSync(path).size;
  check(size === r.bytes && sha(path) === r.digest, 409, "Copy changed");
  const read = (p, at, n) => {
    const b = Buffer.alloc(n);
    let i = 0;
    chunks(
      p,
      (x) => {
        x.copy(b, i);
        i += x.length;
      },
      at,
      at + n,
    );
    return b;
  };
  const cipher = createDecipheriv("aes-256-gcm", key(deps), read(path, 0, 12));
  cipher.setAuthTag(read(path, size - 16, 16));
  output(file, (write) => {
    chunks(path, (b) => write(cipher.update(b)), 12, size - 16);
    write(cipher.final());
  });
  const n = read(file, 0, 4).readUInt32BE();
  check(n <= size - 32);
  const m = JSON.parse(read(file, 4, n).toString());
  check(
    m.id === r.id &&
      m.company === r.company_id &&
      m.parts.length === m.fileCount + 1 &&
      m.parts[0].name === "database.sqlite",
  );
  let pos = 4 + n;
  for (const part of m.parts) {
    const dest = resolve(scratch.path, part.name);
    check(
      under(scratch.path, dest) &&
        Number.isSafeInteger(part.size) &&
        part.size >= 0,
    );
    fs.mkdirSync(resolve(dest, ".."), { recursive: true, mode: 0o700 });
    output(dest, (write) => chunks(file, write, pos, pos + part.size));
    check(sha(dest) === part.sha256, 409, "Part changed");
    pos += part.size;
  }
  check(pos === 4 + n + m.size && pos === size - 28);
  const test = counts(join(scratch.path, "database.sqlite"));
  check(
    JSON.stringify(test.rows) === JSON.stringify(m.rows) &&
      test.migration === m.migration,
    409,
    "Row count mismatch",
  );
  inspect?.(scratch.path, m);
  return m;
}
export function verifyArchive(
  deps,
  r,
  paths = locations(deps, r.target, r.id),
  inspect,
) {
  unpack(deps, r, paths[0], inspect);
  return unpack(deps, r, paths[1], inspect);
}
export function purge(deps, r, project) {
  for (const path of locations(deps, r.target, r.id, project))
    fs.rmSync(path, { force: true });
}
