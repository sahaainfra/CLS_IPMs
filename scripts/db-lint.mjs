import assert from "node:assert/strict";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
const db = openDatabase(":memory:");
migrateUp(db);
const tables = db
  .prepare(
    "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'",
  )
  .all();
for (const { name } of tables) {
  const columns = db
    .prepare("select name,type from pragma_table_info(?)")
    .all(name);
  assert.ok(
    columns.every((c) => c.type !== "REAL"),
    name,
  );
  if (!["core_migrations", "core_audit"].includes(name)) {
    for (const field of [
      "id",
      "company_id",
      "created_at",
      "updated_at",
      "created_by",
      "updated_by",
      "deleted_at",
      "version",
    ])
      assert.ok(
        columns.some((c) => c.name === field),
        name + "." + field,
      );
  }
  for (const fk of db
    .prepare("select * from pragma_foreign_key_list(?)")
    .all(name)) {
    assert.ok(
      db
        .prepare(
          "select 1 from pragma_index_list(?) i join pragma_index_info(i.name) c on c.seqno=0 where c.name=?",
        )
        .get(name, fk.from),
      name + "." + fk.from,
    );
  }
}
assert.deepEqual(db.prepare("pragma foreign_key_check").all(), []);
console.log(tables.length, "tables checked");
db.close();
