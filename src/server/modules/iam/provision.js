import { hash } from "../../platform/auth/crypto.js";
import { writeAudit } from "../../platform/audit/index.js";
export function provision(
  db,
  { company, name, role, login, mobile, projects, password, language="en" },
) {
  const id = company + ":" + login;
  const at = new Date().toISOString();
  const audit = (table, record, data) =>
    writeAudit(db, company, table, record, null, data);
  if (
    db
      .prepare(
        "INSERT OR IGNORE INTO iam_policy(id,company_id,created_at,updated_at,created_by,updated_by) VALUES(?,?,?,?,'seed','seed')",
      )
      .run(company, company, at, at).changes
  )
    audit("iam_policy", company, { minLength: 8, requireDigit: true });
  const { designation } = db
    .prepare("SELECT designation FROM iam_roles WHERE id=?")
    .get(role);
  if (!db.prepare("SELECT 1 FROM iam_users WHERE id=?").get(id)) {
    db.prepare(
      "INSERT INTO iam_users(id,company_id,created_at,updated_at,created_by,updated_by,name,designation,login,mobile,email,password_hash,demo,language) VALUES(?,?,?,?,'seed','seed',?,?,?,?,?,?,1,?)",
    ).run(
      id,
      company,
      at,
      at,
      name,
      designation,
      login,
      mobile,
      login + "@example.invalid",
      hash(password),
      language,
    );
    audit("iam_users", id, { name, designation, login, language });
  }
  for (const project of projects) {
    const key = [id, role, project || "company"].join(":");
    if (
      db
        .prepare(
          "INSERT INTO iam_assignments(id,company_id,created_at,updated_at,created_by,updated_by,user_id,role_code,project_id) VALUES(?,?,?,?,'seed','seed',?,?,?) ON CONFLICT(id) DO NOTHING",
        )
        .run(key, company, at, at, id, role, project).changes
    )
      audit("iam_assignments", key, { role, project });
  }
}
