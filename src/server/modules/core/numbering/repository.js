import { randomUUID } from "node:crypto";
import { audit } from "../../../platform/audit/index.js";
export function repository(db, actor, at) {
  const company = actor.companyId,
    user = actor.userId;
  const one = (sql, ...args) => db.prepare(sql).get(company, ...args);
  const writeAudit = audit(db);
  function insert(table, values, action) {
    const row = {
      id: randomUUID(),
      company_id: company,
      ...values,
      created_at: at,
      created_by: user,
      updated_at: at,
      updated_by: user,
    };
    const fields = Object.keys(row);
    const after = db
      .prepare(
        "INSERT INTO " +
          table +
          " (" +
          fields.join() +
          ") VALUES (" +
          fields.map(() => "?").join() +
          ") RETURNING *",
      )
      .get(...Object.values(row));
    writeAudit(actor, { entity: table, entityId: row.id, action, after });
    return after;
  }
  function advance(table, before, next) {
    const after = db
      .prepare(
        "UPDATE " +
          table +
          " SET next_no=?,updated_at=?,updated_by=?,version=version+1 WHERE company_id=? AND id=? RETURNING *",
      )
      .get(next, at, user, company, before.id);
    writeAudit(actor, {
      entity: table,
      entityId: before.id,
      action: "advance",
      before,
      after,
    });
    return after;
  }
  return {
    approvedAssignment: (id, project, year) =>
      one(
        `SELECT 1 FROM core_project_series s
     JOIN core_financial_years y ON y.company_id=s.company_id AND y.project_id=s.project_id AND y.year_code=s.year_code AND y.state='Open' AND y.deleted_at IS NULL
     JOIN core_setup_records r ON s.record_id=r.id AND r.deleted_at IS NULL
     JOIN wf_instances w ON w.company_id=s.company_id AND w.project_id=s.project_id AND w.doc_id=r.id
      AND w.doc_type='CORE_SERIES' AND w.status='APPROVED' AND w.deleted_at IS NULL
     WHERE s.company_id=? AND s.series_id=? AND s.project_id=? AND s.year_code=? AND s.deleted_at IS NULL`,
        id,
        project,
        year,
      ),
    series: (key) =>
      one(
        "SELECT * FROM core_number_series WHERE company_id=? AND series=? AND deleted_at IS NULL",
        key,
      ),
    prefix: (key) =>
      one(
        "SELECT id FROM core_number_series WHERE company_id=? AND prefix=?",
        key,
      ),
    counter: (id, project, fy) =>
      one(
        "SELECT * FROM core_number_counters WHERE company_id=? AND series_id=? AND project_scope=? AND fy_scope=?",
        id,
        project,
        fy,
      ),
    replay: (id, key) =>
      one(
        "SELECT * FROM core_number_issues WHERE company_id=? AND series_id=? AND created_by=? AND request_key=?",
        id,
        user,
        key,
      ),
    issued: (number) =>
      one(
        "SELECT id FROM core_number_issues WHERE company_id=? AND number=?",
        number,
      ),
    hasIssues: (id) =>
      !!one(
        "SELECT id FROM core_number_issues WHERE company_id=? AND series_id=? LIMIT 1",
        id,
      ),
    updateOwner(before, permission) {
      const after = db
        .prepare(
          "UPDATE core_number_series SET create_permission=?,updated_at=?,updated_by=?,version=version+1 WHERE company_id=? AND id=? RETURNING *",
        )
        .get(permission, at, user, company, before.id);
      writeAudit(actor, {
        entity: "core_number_series",
        entityId: before.id,
        action: "configure",
        before,
        after,
      });
      return after;
    },
    renameCategory(before, prefix) {
      const after = db
        .prepare(
          "UPDATE core_number_series SET series=?,prefix=?,updated_at=?,updated_by=?,version=version+1 WHERE company_id=? AND id=? RETURNING *",
        )
        .get("item:" + prefix, prefix, at, user, company, before.id);
      writeAudit(actor, {
        entity: "core_number_series",
        entityId: before.id,
        action: "change_prefix",
        before,
        after,
      });
      return after;
    },
    addSeries: (values) => insert("core_number_series", values, "configure"),
    addIssue: (values) => insert("core_number_issues", values, "issue"),
    advanceSeries: (row, next) => advance("core_number_series", row, next),
    advanceCounter: (row, scope, next) =>
      row
        ? advance("core_number_counters", row, next)
        : insert(
            "core_number_counters",
            { ...scope, next_no: next },
            "advance",
          ),
  };
}
export function codeRows(db, company) {
  return db
    .prepare(
      "SELECT series,create_permission FROM core_number_series WHERE company_id=? AND deleted_at IS NULL AND (series LIKE 'item:%' OR series LIKE 'machine:%') ORDER BY created_at,series",
    )
    .all(company);
}
