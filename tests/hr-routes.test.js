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

test("recruitment scope, offer money, retries, edits and two independent reviewers", async () => {
  const pay = await login("swathi.g"),
    hr = await login("suresh.k"),
    pm = await login("ramesh.p");
  for (const [verb, pattern] of hrRoutes) {
    if (!/^\/hr\/(candidates|offers)/.test(pattern)) continue;
    const path = pattern.slice(1).replace(":id", "unknown");
    for (const [projectId, status] of [
      ["!", 422],
      ["OUTSIDE", 403],
    ]) {
      const body = {
        projectId,
        version: 1,
        name: "Applicant",
        designation: "Engineer",
        stage: "Screening",
        experienceMilli: 0,
        candidateId: "unknown",
        payPaise: 50000000,
        joining: "2027-01-01",
      };
      if (verb === "get")
        await pay(path + "?projectId=" + projectId, "GET", undefined, status);
      else await pay(path, verb.toUpperCase(), body, status);
    }
  }
  const candidates = await pay("hr/candidates");
  assert.equal(candidates.total, 4);
  assert.ok(candidates.choices.some((r) => r.id === "HR-7"));
  const bridge = (await hr("hr/offers?projectId=NH44-B")).rows[0];
  assert.equal(bridge.name, "Uma A");
  assert.equal(bridge.stage, "SUBMITTED");
  assert.equal(
    (await hr("hr/offers?projectId=LVR-A")).rows[0].payPaise,
    62500000,
  );
  const data = {
    name: "Recruit One",
    designation: "Surveyor",
    stage: "Interview",
    experienceMilli: 3500,
    projectId,
    requisition: "HR-7",
  };
  await pay("hr/candidates", "POST", { ...data, requisition: "HR-6" }, 422);
  const c = await pay("hr/candidates", "POST", data, 200, "candidate");
  assert.deepEqual(
    await pay("hr/candidates", "POST", data, 200, "candidate"),
    c,
  );
  await pay(
    "hr/candidates",
    "POST",
    { ...data, name: "Other" },
    409,
    "candidate",
  );
  const cp = "hr/candidates/" + c.id;
  await pay(cp + "?projectId=NH44-B", "GET", undefined, 404);
  assert.equal((await pay(cp)).item.experienceMilli, 3500);
  assert.equal(
    (await pay(cp, "PUT", { ...data, version: 1, stage: "Selected" })).version,
    2,
  );
  assert.equal((await pay(cp)).item.stage, "Selected");
  assert.equal((await pay("hr/requisitions/HR-7")).item.candidates, 3);
  const input = {
    projectId,
    candidateId: c.id,
    joining: "2027-03-01",
    payPaise: 70000025,
  };
  for (const change of [
    { projectId: "NH44-B" },
    { joining: "2027-02-30" },
    { payPaise: 0.1 },
  ])
    await pay("hr/offers", "POST", { ...input, ...change }, 422);
  const o = await pay("hr/offers", "POST", input, 200, "offer");
  assert.deepEqual(await pay("hr/offers", "POST", input, 200, "offer"), o);
  await pay("hr/offers", "POST", input, 409);
  const path = "hr/offers/" + o.id;
  assert.equal(
    (await pay(path, "PUT", { ...input, version: 1, payPaise: 72000050 }))
      .version,
    2,
  );
  assert.equal((await pay(path)).item.payPaise, 72000050);
  await pay(path, "PUT", { ...input, version: 1 }, 409);
  const submit = () =>
    pay(
      path + "/submit",
      "POST",
      { projectId, version: 2 },
      200,
      "offer-submit",
    );
  const flow = await submit();
  assert.equal((await submit()).instanceId, flow.instanceId);
  await pay(path, "PUT", { ...input, version: 2 }, 409);
  await pay(cp, "PUT", { ...data, version: 2 }, 409);
  const next = await pm("workflow/tasks/" + flow.taskId + "/act", "POST", {
    action: "approve",
  });
  await hr("workflow/tasks/" + next.taskId + "/act", "POST", {
    action: "approve",
  });
  assert.equal((await pay(path)).item.stage, "APPROVED");
  assert.ok(verifyAudit(db, "CLS"));
});

test("onboarding reads employee proofs and saves site checks by project", async () => {
  const hr = await login("suresh.k");
  const data = await hr("hr/onboarding");
  assert.equal(data.total, (await hr("hr/employees")).total);
  const first = data.rows[0];
  assert.equal(first.id, "E1001");
  assert.equal(first.induction, true);
  assert.equal(first.docs["ID proof"], "Verified");
  assert.ok(first.docId);
  const path = "hr/onboarding/E1001",
    body = {
      projectId,
      version: first.version,
      induction: true,
      safetyKit: true,
    };
  await hr("hr/onboarding?projectId=!", "GET", undefined, 422);
  await hr("hr/onboarding?projectId=OUTSIDE", "GET", undefined, 403);
  await hr(path, "PUT", { ...body, projectId: "NH44-B" }, 404);
  await hr(path, "PUT", { ...body, safetyKit: "yes" }, 422);
  const saved = await hr(path, "PUT", body, 200, "kit");
  assert.deepEqual(await hr(path, "PUT", body, 200, "kit"), saved);
  await hr(path, "PUT", { ...body, induction: false }, 409);
  assert.equal((await hr("hr/onboarding?q=E1001")).rows[0].safetyKit, true);
  assert.equal((await hr("hr/onboarding?projectId=NH44-B")).total, 18);
  assert.ok(verifyAudit(db, "CLS"));
});
test("attendance rules validate scope and times, preserve versions and require independent approval", async () => {
  const pay = await login("swathi.g"),
    pm = await login("ramesh.p"),
    hr = await login("suresh.k");
  const root = "hr/attendance/";
  const assignments = await pay(root + "assignments");
  assert.equal(assignments.employees.length, (await hr("hr/employees")).total);
  assert.equal(assignments.policies.length, 2);
  const policyId = assignments.policies.find((p) => p.project === projectId).id;
  const data = {
    shifts: { name: "Evening", start: "19:00", end: "03:00", breakMinutes: 30 },
    policies: { name: "Short day", graceMinutes: 10, minimumHoursMilli: 7500 },
    assignments: { employee: "E1002", policyId, effectiveFrom: "2027-01-02" },
  };
  const invalid = {
    shifts: { breakMinutes: 480 },
    policies: { minimumHoursMilli: 24001 },
    assignments: { employee: "E2001" },
  };
  const edits = {
    shifts: { start: "18:30" },
    policies: { minimumHoursMilli: 6500 },
    assignments: { effectiveFrom: "2027-02-02" },
  };
  for (const [kind, fields] of Object.entries(data)) {
    const url = root + kind,
      body = { ...fields, projectId };
    const list = await hr(url);
    assert.equal(list.total, 2);
    assert.ok(list.rows.every((r) => r.state === "APPROVED"));
    for (const suffix of ["", "/unknown"]) {
      await pay(url + suffix + "?page=0", "GET", undefined, 422);
      await pay(url + suffix + "?projectId=OUTSIDE", "GET", undefined, 403);
    }
    for (const [method, suffix] of [
      ["POST", ""],
      ["PUT", "/unknown"],
      ["POST", "/unknown/submit"],
    ]) {
      await pay(
        url + suffix,
        method,
        { ...body, version: 1, projectId: "OUTSIDE" },
        403,
      );
      await pay(
        url + suffix,
        method,
        { ...body, version: 1, projectId: "!" },
        422,
      );
    }
    await pay(url, "POST", { ...body, ...invalid[kind] }, 422);
    const created = await pay(url, "POST", body, 200, kind + "-new");
    assert.deepEqual(await pay(url, "POST", body, 200, kind + "-new"), created);
    const path = url + "/" + created.id;
    const update = { ...body, version: 1, ...edits[kind] };
    const edited = await pay(path, "PUT", update);
    assert.equal(edited.version, 2);
    await pay(path, "PUT", update, 409);
    const item = (await pay(path)).item;
    for (const [key, value] of Object.entries(edits[kind]))
      assert.equal(item[key], value);
    if (kind === "policies")
      await pay(
        root + "assignments",
        "POST",
        { ...data.assignments, projectId, policyId: item.id },
        422,
      );
    if (kind === "assignments") await pay(url, "POST", update, 409);
    const submit = () =>
      pay(
        path + "/submit",
        "POST",
        { projectId, version: 2 },
        200,
        kind + "-submit",
      );
    const flow = await submit();
    assert.equal((await submit()).instanceId, flow.instanceId);
    await pay(path, "PUT", { ...update, version: 2 }, 409);
    const next = await pm("workflow/tasks/" + flow.taskId + "/act", "POST", {
      action: "approve",
    });
    await hr("workflow/tasks/" + next.taskId + "/act", "POST", {
      action: "approve",
    });
    assert.equal((await pay(path)).item.state, "APPROVED");
  }
  assert.ok(verifyAudit(db, "CLS"));
});
