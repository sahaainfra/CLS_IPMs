import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadConfig } from "../src/server/platform/config/index.js";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";

// Compare a read-only snapshot against all checked-in migrations.
const db = new DatabaseSync(loadConfig().path, { readOnly: true });
const reference = openDatabase(":memory:");
try {
  migrateUp(reference);
  db.exec("BEGIN");
  assert.equal(
    db.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  const versions = "SELECT id,checksum FROM core_migrations ORDER BY id";
  const schema =
    "SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name";
  for (const query of [versions, schema]) {
    assert.deepEqual(
      db.prepare(query).all(),
      reference.prepare(query).all(),
      query === versions
        ? "Migration history mismatch"
        : "Schema differs from clean migrations",
    );
  }
  const companies = db
    .prepare("SELECT DISTINCT company_id FROM core_audit")
    .all();
  for (const { company_id } of companies)
    assert.ok(
      verifyAudit(db, company_id),
      "Broken audit chain for " + company_id,
    );
  console.log(
    "Integrity, foreign keys, schema and",
    db.prepare(versions).all().length,
    "migration checksums verified.",
    companies.length,
    "company audit chains verified.",
  );
} finally {
  db.close();
  reference.close();
}
