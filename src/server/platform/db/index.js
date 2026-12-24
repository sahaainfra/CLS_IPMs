import { chainExistingAudit } from "../audit/index.js";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname } from "node:path";
import { createHash } from "node:crypto";
const dir = new URL("../../../../migrations/", import.meta.url);
export function openDatabase(path) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  // Readers and one writer work side by side in a file database. A commit still
  // reaches the disk before it is answered.
  if (path !== ":memory:")
    db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
  return reuseStatements(db);
}
// Preparing a statement costs more than running most of them. Keep the recent
// ones of this connection. Each call runs to its end before the next begins.
function reuseStatements(db) {
  const kept = new Map(),
    prepare = db.prepare.bind(db);
  db.prepare = (sql) => {
    let statement = kept.get(sql);
    if (statement) kept.delete(sql);
    else {
      statement = prepare(sql);
      if (kept.size >= 1000) kept.delete(kept.keys().next().value);
    }
    kept.set(sql, statement);
    return statement;
  };
  return db;
}
export function transaction(db, run) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function migrationCount(db) {
  return db.prepare("SELECT count(*) AS n FROM core_migrations").get().n;
}
const sql = (name, direction) =>
  readFileSync(new URL(name + "." + direction + ".sql", dir), "utf8");
function migrate(db, down) {
  return transaction(db, () => {
    db.exec(
      "CREATE TABLE IF NOT EXISTS core_migrations (id TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)",
    );
    const applied = db
      .prepare("SELECT id,checksum FROM core_migrations ORDER BY id")
      .all();
    const names = readdirSync(dir)
      .filter((f) => f.endsWith(".up.sql"))
      .sort()
      .map((f) => f.slice(0, -7));
    const hash = (name) =>
      createHash("sha256").update(sql(name, "up")).digest("hex");
    applied.forEach(({ id, checksum }, i) => {
      if (names[i] !== id || checksum !== hash(id))
        throw Error("Migration history mismatch: " + id);
    });
    if (down) {
      const id = applied.at(-1)?.id;
      if (!id) return [];
      db.exec(sql(id, "down"));
      db.prepare("DELETE FROM core_migrations WHERE id=?").run(id);
      return [id];
    }
    const pending = names.slice(applied.length);
    for (const id of pending) {
      sql(id, "down");
      let script = sql(id,"up")
      // SQLite has no ADD COLUMN IF NOT EXISTS. Pricing rollback preserves financial history.
      if(["20261224120000_planning_field","20261223140000_budget_control","20261223130000_budget_approval_cash","20261223120000_budget_workbench","20261222060000_est_pricing","20261222153300_proj_commercial"].includes(id)){
        script=script.replace(/^ALTER TABLE (\w+) ADD COLUMN (\w+) .*;$/gm,(statement,table,column)=>
          db.prepare("SELECT 1 FROM pragma_table_info(?) WHERE name=?").get(table,column)?"":statement)
      }
      db.exec(script);
      if (id === "20261218180000_core_file_meta") chainExistingAudit(db);
      db.prepare("INSERT INTO core_migrations VALUES(?,?,?)").run(
        id,
        hash(id),
        new Date().toISOString(),
      );
    }
    return pending;
  });
}
export const migrateUp = (db) => migrate(db, false);
export const migrateDown = (db) => migrate(db, true);
