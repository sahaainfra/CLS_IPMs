import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { check } from "../eng/validators.js";
import { scopeOf } from "./projectScope.js";
const q = (name) => '"' + name.replaceAll('"', '""') + '"';
const names = (db, schema = "main") =>
  db
    .prepare(
      "SELECT name FROM " +
        schema +
        ".sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((r) => r.name);
const info = (db, table) =>
  db.prepare("PRAGMA table_info(" + q(table) + ")").all();
export const tablesOf = (db) =>
  Object.fromEntries(names(db).map((t) => [t, info(db, t).map((c) => c.name)]));
export const unmapped = (tables) =>
  Object.entries(tables)
    .filter(([t, columns]) => !scopeOf(t, columns))
    .map(([t]) => t);
const ownColumn = (rule) => rule.column || "project_id";

// Copy one project out of a snapshot of the whole company.
export function buildDatabase(snapshot, path, code) {
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA foreign_keys=OFF; PRAGMA journal_mode=OFF;");
    db.prepare("ATTACH DATABASE ? AS src").run(snapshot);
    const objects = db
      .prepare(
        "SELECT type,name,sql FROM src.sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
      )
      .all();
    const create = (...types) => {
      for (const o of objects) if (types.includes(o.type)) db.exec(o.sql);
    };
    create("table");
    const tables = tablesOf(db),
      rules = Object.fromEntries(
        Object.entries(tables).map(([t, columns]) => [t, scopeOf(t, columns)]),
      ),
      pick = (kind) =>
        Object.keys(rules).filter((t) => rules[t]?.kind === kind);
    db.exec("BEGIN; CREATE TEMP TABLE seen(v TEXT PRIMARY KEY) WITHOUT ROWID;");
    const copy = (t, where, ...values) =>
      db
        .prepare(
          "INSERT OR IGNORE INTO main." +
            q(t) +
            " SELECT * FROM src." +
            q(t) +
            " s WHERE " +
            where,
        )
        .run(...values).changes;
    for (const t of pick("project"))
      copy(
        t,
        "s." +
          q(ownColumn(rules[t])) +
          "=?" +
          (rules[t].where ? " AND (" + rules[t].where + ")" : ""),
        code,
      );
    // Only references are remembered, never whole documents.
    const remember = (t) => {
      for (const { name, type } of info(db, t))
        if (
          type === "TEXT" &&
          !/^(id|company_id|project_id|request_key|created_at|updated_at)$/.test(
            name,
          )
        )
          db.exec(
            "INSERT OR IGNORE INTO seen SELECT DISTINCT " +
              q(name) +
              " FROM main." +
              q(t) +
              " WHERE length(" +
              q(name) +
              ") BETWEEN 1 AND 120",
          );
    };
    const children = () => {
      let added = 1;
      while (added) {
        added = 0;
        for (const t of pick("child"))
          added += copy(
            t,
            "s." +
              q(rules[t].on) +
              " IN (SELECT id FROM main." +
              q(rules[t].parent) +
              ")",
          );
      }
    };
    children();
    for (const t of [...pick("project"), ...pick("child")]) remember(t);
    // A file with no project follows the row that points to it.
    copy("core_files", "s.project_id IS NULL AND s.id IN (SELECT v FROM seen)");
    children();
    remember("core_files");
    for (const t of ["core_record_files", "core_file_meta"]) remember(t);
    let added = 1;
    while (added) {
      added = 0;
      for (const t of pick("shared")) {
        const r = rules[t],
          columns = r.columns;
        const where = r.all
          ? "1"
          : "(s.id IN (SELECT v FROM seen)" +
            (r.key ? " OR s." + q(r.key) + " IN (SELECT v FROM seen)" : "") +
            (r.own ? " OR s.project_id=?" : "") +
            ")";
        const values = r.own && !r.all ? [code] : [];
        let n;
        if (columns) {
          // Blank what is left out, keeping the schema.
          const all = info(db, t).filter(
            (c) =>
              columns.includes(c.name) || (c.notnull && c.dflt_value === null),
          );
          n = db
            .prepare(
              "INSERT OR IGNORE INTO main." +
                q(t) +
                "(" +
                all.map((c) => q(c.name)).join() +
                ") SELECT " +
                all
                  .map((c) =>
                    columns.includes(c.name)
                      ? "s." + q(c.name)
                      : c.name === "login"
                        ? "s.id"
                        : "''",
                  )
                  .join() +
                " FROM src." +
                q(t) +
                " s WHERE " +
                where,
            )
            .run(...values).changes;
        } else n = copy(t, where, ...values);
        if (n) remember(t);
        added += n;
      }
    }
    children();
    create("index", "view", "trigger");
    db.exec("COMMIT");
    // Links that lead outside the project are listed, not followed.
    const outside = {};
    for (const f of db.prepare("PRAGMA foreign_key_check").all()) {
      const key = f.table + " → " + f.parent;
      outside[key] = (outside[key] || 0) + 1;
    }
    const files = db
      .prepare(
        "SELECT id,name,size_bytes,deleted_at FROM core_files ORDER BY id",
      )
      .all();
    db.exec("DETACH DATABASE src");
    return { unmapped: unmapped(tables), outside, files };
  } finally {
    db.close();
  }
}
// The stored parts of each file in the pack.
export function packFiles(root, files) {
  const entries = [],
    missing = [];
  for (const f of files) {
    check(/^[\w-]+$/.test(f.id), 409, "Unsafe file store entry");
    for (const part of ["original", "preview", "thumb"]) {
      const path = join(root, f.id + "." + part);
      if (existsSync(path))
        entries.push({ name: "files/" + f.id + "." + part, path });
      else if (part === "original" && !f.deleted_at) missing.push(f.name);
    }
  }
  return { entries, missing };
}
// Nothing of another project and nothing secret may be in a pack.
export function inspectDatabase(path, code) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    for (const [t, columns] of Object.entries(tablesOf(db))) {
      const rule = scopeOf(t, columns);
      const count = (where, ...v) =>
        db
          .prepare("SELECT count(*) n FROM " + q(t) + " WHERE " + where)
          .get(...v).n;
      if (!rule || ["secret", "company"].includes(rule.kind))
        check(!count("1"), 409, "Unexpected rows in " + t);
      else if (rule.kind === "project")
        check(
          !count(
            q(ownColumn(rule)) + (rule.linked ? "<>?" : " IS NOT ?"),
            code,
          ),
          409,
          "Row of another project in " + t,
        );
      if (t === "iam_users")
        check(!count("password_hash<>''"), 409, "Secret in " + t);
    }
  } finally {
    db.close();
  }
}
