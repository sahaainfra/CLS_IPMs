// The demo database, made once and copied by every test file that starts from it.
//
// Migrating and seeding takes about twenty seconds of one processor. Nearly every
// test file and browser spec starts from the same rows, so the first one makes them
// and keeps the bytes; the others read them in a fifth of a second. The kept copy
// belongs to the exact code: any change under src, seeds or migrations, another
// Node or another day makes a new one. It is never older than half an hour, because
// a few rows are due some days after the moment of the seed.
//
// The seed itself is still run in full by tests/foundation-start.test.js and by the
// first test of tests/demo-two-projects.test.js. CLS_FRESH_SEED=true runs it in
// full everywhere.
import {
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { migrateUp, openDatabase } from "../../src/server/platform/db/index.js";
import { hash } from "../../src/server/platform/auth/crypto.js";
import { shareTestKey } from "../../src/server/platform/auth/index.js";
import { todayIST } from "../../src/shared/today.js";
import { seedDemo } from "../../seeds/demo/index.js";
import { seedTwoProjects } from "../../seeds/demo/two-projects.js";

const root = fileURLToPath(new URL("../../", import.meta.url)),
  shelf = join(tmpdir(), "cls-test-seed-" + (process.getuid?.() ?? "")),
  halfHour = 30 * 60 * 1000,
  // The rows are made with this password and get the one of the caller afterwards.
  seedPassword = "Kept-copy-of-the-demo-1";
// demo: all rows. two-projects: the rows of the two projects alone.
const kinds = {
  demo: (db, mode, fileRoot) =>
    seedDemo(db, {
      mode,
      demo: true,
      password: seedPassword,
      origin: "https://cls.example",
      fileRoot,
    }),
  "two-projects": (db, mode, fileRoot) =>
    seedTwoProjects(
      db,
      { NODE_ENV: mode, ERP_DEMO_SEED: "true", DEMO_PASSWORD: seedPassword },
      fileRoot,
    ),
};
let code;
function codeOf() {
  if (code) return code;
  const sum = createHash("sha256").update(process.version + root);
  for (const name of ["package-lock.json", "docs/erp/PERMISSION_BASELINE.json"])
    sum.update(readFileSync(join(root, name)));
  for (const folder of [
    "src/server",
    "src/shared",
    "src/client",
    "seeds",
    "migrations",
  ])
    for (const name of readdirSync(join(root, folder), {
      recursive: true,
    }).sort())
      if (
        /\.(js|mjs|json|sql|png|gz)$/.test(name) &&
        !name.includes("__tests__")
      )
        sum
          .update(folder + "/" + name + "\0")
          .update(readFileSync(join(root, folder, name)));
  return (code = sum.digest("hex").slice(0, 24));
}
// Account numbers are sealed in the rows, so every reader of a copy has this key.
const keyOf = () =>
  createHash("sha256")
    .update("key " + codeOf())
    .digest("hex");
const fresh = (path) => {
  try {
    return Date.now() - statSync(path).mtimeMs < halfHour;
  } catch {
    return false;
  }
};
const pause = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function alive(lock) {
  try {
    process.kill(Number(readFileSync(join(lock, "pid"), "utf8")), 0);
    return true;
  } catch (e) {
    // The owner has made the folder and not yet written its number.
    return (
      e.code === "EPERM" ||
      (e.code === "ENOENT" &&
        Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? 0) <
          5000)
    );
  }
}
function make(target, kind, mode) {
  const own = target + "." + process.pid;
  rmSync(own, { recursive: true, force: true });
  mkdirSync(join(own, "files"), { recursive: true, mode: 0o700 });
  const db = openDatabase(":memory:");
  try {
    shareTestKey(keyOf());
    migrateUp(db);
    kinds[kind](db, mode, join(own, "files"));
    writeFileSync(join(own, "rows.sqlite"), db.serialize(), { mode: 0o600 });
  } finally {
    db.close();
  }
  rmSync(target, { recursive: true, force: true });
  renameSync(own, target);
}
// The folder of the kept copy: rows.sqlite and the files that its rows name.
function kept(kind, mode) {
  // The day is asked every time: a test process may live past midnight in India, and
  // rows that were due "tomorrow" in yesterday's copy are late in it.
  const target = join(shelf, [kind, mode, todayIST(), codeOf()].join("-")),
    lock = target + ".lock",
    rows = join(target, "rows.sqlite");
  mkdirSync(shelf, { recursive: true, mode: 0o700 });
  while (!fresh(rows)) {
    try {
      mkdirSync(lock);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (alive(lock)) pause(100);
      else rmSync(lock, { recursive: true, force: true });
      continue;
    }
    try {
      writeFileSync(join(lock, "pid"), String(process.pid));
      if (!fresh(rows)) {
        // Copies of older code that nobody reads any more.
        for (const name of readdirSync(shelf))
          if (
            Date.now() -
              (statSync(join(shelf, name), { throwIfNoEntry: false })
                ?.mtimeMs ?? Infinity) >
            2 * halfHour
          )
            rmSync(join(shelf, name), { recursive: true, force: true });
        make(target, kind, mode);
      }
    } finally {
      rmSync(lock, { recursive: true, force: true });
    }
  }
  return target;
}
function filesTo(folder, fileRoot = "data/files") {
  mkdirSync(fileRoot, { recursive: true, mode: 0o700 });
  for (const name of readdirSync(join(folder, "files"), { recursive: true })) {
    const from = join(folder, "files", name),
      to = join(fileRoot, name);
    if (statSync(from).isDirectory()) mkdirSync(to, { recursive: true });
    else if (!existsSync(to)) {
      // The file gets its name when it is whole: other test files read this folder too.
      const part = to + "." + process.pid;
      copyFileSync(from, part);
      try {
        linkSync(part, to);
      } catch (e) {
        // Another test file was a moment earlier.
        if (e.code !== "EEXIST") throw e;
      } finally {
        rmSync(part);
      }
    }
  }
}
/** A folder of its own for a test file that takes stored files of the demo away. */
export const demoFiles = (fileRoot, kind = "demo", mode = "test") =>
  filesTo(kept(kind, mode), fileRoot);
function giveCopy(kind, { mode, fileRoot }) {
  for (let left = 2; ; left--)
    try {
      const folder = kept(kind, mode);
      filesTo(folder, fileRoot);
      shareTestKey(keyOf());
      return readFileSync(join(folder, "rows.sqlite"));
    } catch (e) {
      // A copy that was replaced while it was read is read once more.
      if (e.code !== "ENOENT" || !left) throw e;
    }
}
function passwordTo(db, password) {
  db.prepare("UPDATE iam_users SET password_hash=?").run(hash(password));
  return db;
}
/** Gives an empty in-memory database the migrated and seeded rows. Stands for `migrateUp(db); seedDemo(db, config);` */
export function loadDemo(
  db,
  { password, mode = "test", fileRoot },
  kind = "demo",
) {
  if (process.env.CLS_FRESH_SEED === "true") {
    migrateUp(db);
    kinds[kind](db, mode, fileRoot);
  } else db.deserialize(giveCopy(kind, { mode, fileRoot }));
  return passwordTo(db, password);
}
/** The same for a database in a file, which must not be there yet. */
export function openDemo(
  path,
  { password, mode = "test", fileRoot },
  kind = "demo",
) {
  if (process.env.CLS_FRESH_SEED !== "true") {
    writeFileSync(path, giveCopy(kind, { mode, fileRoot }), {
      flag: "wx",
      mode: 0o600,
    });
    return passwordTo(openDatabase(path), password);
  }
  return loadDemo(openDatabase(path), { password, mode, fileRoot }, kind);
}
