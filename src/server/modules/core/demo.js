import { seedReasons } from "../../platform/revisions/repository.js";
import { writeAudit } from "../../platform/audit/index.js";
export function createCompany(db, company) {
  const { code, name, address, gstin } = company;
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO core_companies(id,company_id,name,address,gstin,created_at,updated_at,created_by,updated_by)
 VALUES(?,?,?,?,?,?,?,'seed','seed') ON CONFLICT(id) DO NOTHING`,
    )
    .run(code, code, name, address, gstin, now, now);
  seedReasons(db, code, now);
  if (result.changes)
    writeAudit(db, code, "core_companies", code, null, company);
}
export function storeDemoRecord(db, company, record) {
  const id = record.id || record.code;
  if (db.prepare("SELECT 1 FROM core_demo_records WHERE id=?").get(id)) return;
  const kind = record.id ? "task" : "project";
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO core_demo_records(id,company_id,kind,payload,login,password_hash,created_at,updated_at,created_by,updated_by)
 VALUES(?,?,?,?,?,?,?,?,'seed','seed')`,
  ).run(id, company, kind, JSON.stringify(record), null, null, now, now);
  writeAudit(db, company, "core_demo_records", id, null, record);
}

export function demoProjects({ db, config }, actor) {
  return !config.demo
    ? []
    : db
        .prepare(
          "SELECT id,payload FROM core_demo_records WHERE company_id=? AND kind='project' AND deleted_at IS NULL ORDER BY id",
        )
        .all(actor.companyId)
        .map(({ id, payload }) => ({
          id,
          code: id,
          name: JSON.parse(payload).name,
        }));
}
