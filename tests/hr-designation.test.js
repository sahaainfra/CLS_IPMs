import test from "node:test";
import assert from "node:assert/strict";
import { db } from "./helpers/auth.js";
import { identity } from "../src/server/platform/authz/index.js";
import { readStaff, writeStaff } from "../src/server/modules/hr/staff.js";
import { signoffTitle } from "../src/server/modules/hr/designations.js";
const deps = { db, config: { mode: "test" } };
const actor = (name) =>
  identity(db, db.prepare("SELECT * FROM iam_users WHERE login=?").get(name));
test("designation required per company, scoped counts, optional legacy staff and dated changes", () => {
  const hr = actor("suresh.k"),
    projectId = "LVR-A",
    base = { projectId, name: "Test", joined: "2025-01-01" };
  const create = (body, key) =>
    writeStaff(deps, hr, "createEmployee", body, key);
  const counts = () =>
    readStaff(deps, hr, "designationCounts", { projectId, by: "designation" })
      .data.rows;
  assert.equal(
    counts().reduce((n, r) => n + r.count, 0),
    34,
  );
  assert.throws(() => create(base, "no-job"), {
    status: 422,
    message: "Pick a designation",
  });
  db.exec(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='hr.designation.required'",
  );
  const legacy = create(base, "old");
  db.exec(
    "UPDATE core_feature_flags SET enabled=1 WHERE flag='hr.designation.required'",
  );
  assert.equal(counts().find((d) => d.code === "none").count, 1);
  assert.equal(
    readStaff(deps, hr, "employees", { projectId, designationId: "none" }).data
      .rows[0].id,
    legacy.id,
  );
  const person = create({ ...base, designationId: "SE" }, "job");
  writeStaff(
    deps,
    hr,
    "editEmployee",
    { ...base, version: 1, designationId: "PM", reason: "Promotion" },
    "promotion",
    person.id,
  );
  const rows = readStaff(deps, hr, "history", { projectId }, person.id).data
    .rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[1].toDate, rows[0].fromDate);
  assert.equal(rows[0].grade, "G8");
  assert.equal(rows[0].reason, "Promotion");
  assert.equal(rows[0].approvedBy, hr.userId);
  assert.throws(
    () => readStaff(deps, hr, "history", { projectId: "NH44-B" }, person.id),
    { status: 404 },
  );
});
test("sign-off uses a profile designation when there is no staff link", () => {
  const a = actor("ramesh.p");
  db.prepare(
    "INSERT INTO iam_profiles(id,user_id,company_id,display_name,contact_phone,contact_email,created_at,created_by,updated_at,updated_by,designation_id) VALUES(?,?,'CLS','Test','','','2026','seed','2026','seed','CLS:QS')",
  ).run(a.userId, a.userId);
  assert.equal(
    signoffTitle(db, "CLS", a.userId, "LVR-A", a.designation),
    "Quantity surveyor",
  );
});
