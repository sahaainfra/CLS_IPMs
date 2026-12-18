import { randomUUID } from "node:crypto";
export function writeAudit(
  db,
  company,
  table,
  id,
  before,
  after,
  actor = "seed",
) {
  db.prepare(
    "INSERT INTO core_audit(id,company_id,entity,record_id,before_json,after_json,created_at,created_by) VALUES(?,?,?,?,?,?,?,?)",
  ).run(
    randomUUID(),
    company,
    table,
    id,
    JSON.stringify(before),
    JSON.stringify(after),
    new Date().toISOString(),
    actor,
  );
}
