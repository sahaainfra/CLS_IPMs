import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, server } from "./helpers/auth.js";
import { hrRoutes } from "../src/server/modules/hr/routes.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { identity } from "../src/server/platform/authz/index.js";
import { readStaff, writeStaff } from "../src/server/modules/hr/staff.js";

async function login(user) {
  const jar = new Map();
  await client(jar)("login", { user, password });
  return async (
    path,
    method = "GET",
    body,
    status = 200,
    key = crypto.randomUUID(),
  ) => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/" + path,
      {
        method,
        headers: {
          cookie: [...jar.values()].join("; "),
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(body),
      },
    );
    const json = await res.json();
    assert.equal(
      res.status,
      status,
      method + " " + path + " " + JSON.stringify(json.error),
    );
    return json.data;
  };
}
const projectId = "LVR-A";
const employee = {
  name: "Test staff",
  designationId: "SE",
  joined: "2026-12-20",
  projectId,
};
const vacancy = {
  projectId,
  title: "Site engineer",
  positions: 2,
  due: "2027-01-14",
  owner: "E1002",
  justification: "Additional shift",
  urgent: false,
};
test("every HR staff route denies a site engineer, including writes", async () => {
  const denied = await login("kiran.j");
  for (const [method, path] of hrRoutes)
    await denied(
      path
        .slice(1)
        .replace(":id", path.includes("employees") ? "E1001" : "HR-7") +
        "?projectId=LVR-A",
      method.toUpperCase(),
      method === "get" ? undefined : { projectId },
      403,
    );
});
test("staff reads both projects, search, grouping, validation and restricted scope", async () => {
  const read = await login("suresh.k");
  const overview = await read("hr/overview");
  assert.deepEqual(
    overview.rows.map((p) => p.groups[0].value),
    [34, 18],
  );
  assert.equal((await read("hr/workforce")).total, 498);
  assert.equal(
    (await read("hr/workforce?projectId=NH44-B&q=Present")).total,
    169,
  );
  assert.equal(
    (await read("hr/employees?group=job&designation=none")).total,
    3,
  );
  assert.equal(
    (await read("hr/employees?designation=SE&sort=name")).rows[0].designation,
    "Site engineer",
  );
  assert.equal(
    (await read("hr/employees?q=Harish%20M&projectId=LVR-A")).rows[0].id,
    "E1001",
  );
  const record = await read("hr/employees/E1001?projectId=LVR-A");
  assert.equal(record.person.grade, "G4");
  assert.equal(record.person.docs["ID proof"], "Verified");
  assert.equal(record.alerts[0].what, "Driving licence");
  const options = await read("hr/employees/options");
  assert.ok(options.designations.some((d) => d.code === "SE"));
  assert.equal(options.projects.length, 2);
  await read("hr/employees/E1001?projectId=NH44-B", "GET", undefined, 404);
  for (const query of [
    "projectId=!",
    "page=0",
    "size=101",
    "sort=invalid",
    "q=a&q=b",
  ])
    await read("hr/employees?" + query, "GET", undefined, 422);
  const actor = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='suresh.k'").get(),
  );
  const local = { ...actor, roles: [{ code: "HRMGR", projectId }] },
    deps = { db, config: { mode: "test" } };
  assert.equal(readStaff(deps, local, "workforce", {}).data.total, 322);
  assert.throws(
    () =>
      writeStaff(
        deps,
        local,
        "createEmployee",
        { ...employee, projectId: "NH44-B" },
        "test",
      ),
    { status: 403 },
  );
  assert.throws(
    () => readStaff(deps, local, "employees", { projectId: "NH44-B" }),
    { status: 403 },
  );
  const pay = await login("swathi.g");
  await pay("hr/employees/options", "GET", undefined, 403);
  await pay("hr/employees", "POST", employee, 403);
  assert.deepEqual((await pay("hr/employees")).editable, []);
});
test("employee number, retry, edit conflict, proof defaults, audit and flag", async () => {
  const call = await login("suresh.k");
  for (const fields of [
    { name: " " },
    { designationId: "FAKE" },
    { joined: "2026-02-31" },
  ])
    await call("hr/employees", "POST", { ...employee, ...fields }, 422);
  await call("hr/employees", "POST", employee, 422, "");
  const created = await call(
    "hr/employees",
    "POST",
    employee,
    200,
    "staff-key",
  );
  assert.match(created.id, /^EMP-/);
  assert.deepEqual(
    await call("hr/employees", "POST", employee, 200, "staff-key"),
    created,
  );
  await call(
    "hr/employees",
    "POST",
    { ...employee, name: "Changed" },
    409,
    "staff-key",
  );
  const path = "hr/employees/" + created.id;
  const edit = { ...employee, version: 1, name: "New name" };
  assert.equal((await call(path, "PUT", edit)).version, 2);
  await call(path, "PUT", edit, 409);
  const { person } = await call(path);
  assert.equal(person.name, "New name");
  assert.equal(person.joined, employee.joined);
  assert.deepEqual(Object.values(person.docs), Array(4).fill("Missing"));
  assert.ok(verifyAudit(db, "CLS"));
  db.exec("BEGIN");
  try {
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.hr.p0701' AND scope='company'",
    );
    await call(path, "GET", undefined, 404);
  } finally {
    db.exec("ROLLBACK");
  }
});
test("requisition register, draft edits, approval replay and manager decision", async () => {
  const call = await login("suresh.k");
  const data = await call("hr/requisitions");
  assert.deepEqual(
    data.rows.map((r) => [r.project, r.positions, r.step]),
    [
      ["LVR-A", 2, "Manager"],
      ["NH44-B", 1, "Request"],
    ],
  );
  assert.equal((await call("hr/requisitions/HR-6")).item.title, "Surveyor");
  await call("hr/requisitions", "POST", { ...vacancy, positions: 0 }, 422);
  await call("hr/requisitions", "POST", { ...vacancy, owner: "E2012" }, 422);
  const made = await call("hr/requisitions", "POST", vacancy, 200, "hire-key");
  assert.deepEqual(
    await call("hr/requisitions", "POST", vacancy, 200, "hire-key"),
    made,
  );
  const path = "hr/requisitions/" + made.id;
  const edited = await call(path, "PUT", {
    ...vacancy,
    version: 1,
    positions: 3,
  });
  assert.equal((await call(path)).item.positions, 3);
  const body = { projectId, version: edited.version };
  const flow = await call(path + "/submit", "POST", body, 200, "hire-submit");
  assert.ok(flow.instanceId);
  assert.equal(
    (await call(path + "/submit", "POST", body, 200, "hire-submit")).instanceId,
    flow.instanceId,
  );
  await call(path, "PUT", { ...vacancy, version: 2 }, 409);
  const pm = await login("ramesh.p");
  const approved = await pm("workflow/tasks/" + flow.taskId + "/act", "POST", {
    action: "approve",
  });
  assert.equal(approved.steps[1].state, "WAITING");
  assert.equal((await call(path)).item.step, "HR");
  const seeded = (await call("hr/requisitions/HR-7")).item;
  const first = await pm(
    "workflow/protocol?docType=HR_WORK&docId=" +
      encodeURIComponent(seeded.docId),
  );
  const second = await pm("workflow/tasks/" + first.taskId + "/act", "POST", {
    action: "approve",
  });
  const final = await call("workflow/tasks/" + second.taskId + "/act", "POST", {
    action: "approve",
  });
  assert.equal(final.status, "APPROVED");
  assert.ok(verifyAudit(db, "CLS"));
});
