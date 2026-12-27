import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { withHr } from "../src/server/modules/hr/index.js";
import { files } from "../src/server/modules/core/files/service.js";
async function uploadProof(t, purpose, entityId) {
  const dir = mkdtempDisposableSync(join(tmpdir(), "cls-proof-"));
  t.after(() => dir.remove());
  const actor = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='suresh.k'").get(),
  );
  const service = files(
    withHr({ db, config: { mode: "test", demo: true, fileRoot: dir.path } }),
  );
  const bytes = await sharp({
    create: { width: 80, height: 80, channels: 3, background: "#abcede" },
  })
    .png()
    .toBuffer();
  const file = await service.upload(
    actor,
    {
      projectId,
      purpose,
      name: "proof.png",
      mime: "image/png",
      ...(entityId ? { entityType: "hr_employee", entityId } : {}),
    },
    bytes,
    crypto.randomUUID(),
  );
  return { file, actor, service };
}
import test from "node:test";
import assert from "node:assert/strict";
import { db, client, password, server, messages } from "./helpers/auth.js";
import { hrRoutes } from "../src/server/modules/hr/routes.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { identity } from "../src/server/platform/authz/index.js";
import { readStaff, writeStaff } from "../src/server/modules/hr/staff.js";

const sessions = new Map();
function login(user) {
  if (!sessions.has(user)) sessions.set(user, signIn(user));
  return sessions.get(user);
}
async function signIn(user) {
  const jar = new Map();
  const auth = client(jar);
  const grant = await auth("login", { user, password });
  if (grant.challenge)
    await auth("otp/verify", {
      challenge: grant.challenge,
      code: messages.at(-1).code,
    });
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
    0,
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
  // The HR and Payroll Officer enters new staff. HR still owns the rest.
  assert.equal((await pay("hr/employees/options")).projects.length, 2);
  await pay("hr/workers", "POST", { projectId }, 403);
  await pay(
    "hr/employees/E1001",
    "PUT",
    { ...employee, designationId: "SE", version: 1 },
    403,
  );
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

test("recruitment pages are bounded in SQLite across permitted projects", async (t) => {
  const pay = await login("swathi.g");
  const prepare = t.mock.method(db, "prepare");
  for (const path of ["hr/candidates", "hr/offers"]) {
    const all = await pay(path + "?sort=name");
    assert.ok(all.total > 1);
    prepare.mock.resetCalls();
    const last = await pay(path + "?sort=name&size=1&page=999");
    assert.equal(last.page, all.total);
    assert.deepEqual(last.rows, all.rows.slice(-1));
    const reads = prepare.mock.calls
      .map(({ arguments: [sql] }) => sql)
      .filter(sql => /FROM hr_(candidates|offers) [co]\s/i.test(sql) && /instanceId/i.test(sql) && !/count\(\*\)/i.test(sql));
    assert.equal(reads.length, 1);
    assert.match(reads[0], /LIMIT .*OFFSET /i);
    const match = await pay(path + "?q=" + encodeURIComponent(last.rows[0].name.toUpperCase()));
    assert.ok(match.rows.some(r => r.id === last.rows[0].id));
    assert.equal((await pay(path + "?q=%25_")).total, 0);
  }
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
test("attendance events, scoped histories, anomalies and registers", async (t) => {
  // Keep the self punch and the previous-punch lookup on a working day in India.
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-22T10:00:00+05:30"),
  });
  const call = await login("suresh.k");
  const self = await call("hr/punch");
  assert.deepEqual(
    self.projects.map((r) => [r.person, r.selfie]),
    [
      ["E1011", 1],
      ["E2003", 0],
    ],
  );
  assert.equal(self.rows.length, 2);
  const crew = await call("hr/crew-punch?projectId=LVR-A");
  assert.equal(crew.rows[0].headcountMilli, 18000);
  assert.ok(crew.projects[0].crews.some((r) => r.capacity === 120));
  const kiosk = await call("hr/kiosk?projectId=NH44-B");
  assert.ok(
    kiosk.rows.every((r) => r.project === "NH44-B" && r.person && r.time),
  );
  const issues = await call("hr/anomalies");
  assert.ok(
    issues.rows.some((r) => r.name === "Anil B" && r.label === "Late arrival"),
  );
  assert.ok(
    issues.rows.some(
      (r) => r.name === "Kiran J" && r.label === "Missing out punch",
    ),
  );
  assert.equal((await call("hr/today?projectId=NH44-B&q=Present")).total, 169);
  const month = await call("hr/monthly?month=2026-12&q=E1003");
  assert.equal(month.rows[0].present, 2);
  assert.equal(month.rows[0].recorded, 2);
  await call("hr/monthly?month=2026-13", "GET", undefined, 422);
  const base = { projectId, direction: "in", time: "08:00", day: "2026-12-16" };
  const night = {
    ...base,
    projectId: "NH44-B",
    person: "E2002",
    time: "20:10",
  };
  await call("hr/kiosk", "POST", night);
  await call("hr/kiosk", "POST", {
    ...night,
    day: "2026-12-17",
    time: "05:00",
    direction: "out",
  });
  assert.equal((await call("hr/anomalies?q=E2002")).total, 0);
  assert.equal((await call("hr/monthly?q=E2002")).rows[0].recorded, 2);
  const own = {
    projectId,
    direction: "in",
    inside: true,
    lat: 17500000,
    lng: 78480000,
    accuracy: 10,
    phoneTime: new Date().toISOString(),
    consent: true,
    selfieId: (await uploadProof(t, "ATTENDANCE")).file.id,
  };
  const team = { ...base, crew: "Own workers", headcount: 20 };
  await call("hr/punch", "POST", { ...own, lat: undefined }, 422);
  await call("hr/punch", "POST", { ...own, consent: false }, 422);
  await call("hr/crew-punch", "POST", { ...team, headcount: 121 }, 422);
  await call("hr/kiosk", "POST", { ...base, person: "E2001" }, 422);
  for (const [path, body] of [
    ["hr/crew-punch", team],
    ["hr/kiosk", { ...base, person: "E1001" }],
    ["hr/punch", own],
  ]) {
    const key = crypto.randomUUID();
    await call(path, "POST", body, 422, "");
    const saved = await call(path, "POST", body, 200, key);
    assert.ok(saved.id);
    assert.deepEqual(await call(path, "POST", body, 200, key), saved);
    await call(path, "POST", body, 409);
    await call(path, "POST", { ...body, direction: "out" }, 409, key);
    if (path === "hr/punch") {
      assert.equal(saved.inside, false);
      const row = db
        .prepare("SELECT * FROM hr_punch_evidence WHERE id=?")
        .get(saved.id);
      assert.equal(row.phone_time, own.phoneTime);
      assert.equal(row.selfie_id, own.selfieId);
      assert.equal(
        db
          .prepare("SELECT count(*) n FROM hr_punches WHERE request_key=?")
          .get(key).n,
        1,
      );
      body.selfieId = (await uploadProof(t, "ATTENDANCE")).file.id;
      body.lat = 17400000;
      t.mock.timers.tick(60000);
      body.phoneTime = new Date().toISOString();
    }
    await call(path, "POST", { ...body, direction: "out" });
  }
  const history = await call("hr/punch");
  assert.equal(history.projects[0].previous.direction, "out");
  assert.deepEqual(
    history.rows.slice(0, 2).map((row) => row.direction),
    ["out", "in"],
  );
  assert.equal(
    (await call("hr/today?projectId=LVR-A&q=E1011")).rows[0].label,
    "Present",
  );
  assert.equal(
    (await call("hr/monthly?month=2026-12&q=E1001")).rows[0].present,
    2,
  );
  assert.ok(verifyAudit(db, "CLS"));
});
test("daily entries, corrections, overtime and leave share the approval protocol", async () => {
  const hr = await login("suresh.k"),
    pay = await login("swathi.g"),
    pm = await login("ramesh.p"),
    denied = await login("kiran.j");
  await hr("hr/daily?day=2026-02-30", "GET", undefined, 422);
  const list = await hr("hr/approvals");
  assert.deepEqual(
    new Set(list.rows.map((r) => r.project)),
    new Set(["LVR-A", "NH44-B"]),
  );
  assert.ok(
    list.rows.some(
      (r) => r.instanceId && r.kind === "overtime" && r.hoursMilli === 1500,
    ),
  );
  const initial = await hr("hr/daily?day=2026-12-17&q=E1003");
  assert.equal(initial.rows[0].arrival, "08:04");
  const base = {
    projectId,
    person: "E1001",
    start: "2026-11-10",
    reason: "Site visit",
  };
  for (const [kind, fields, bad] of [
    [
      "regularisation",
      { arrival: "08:20", departure: "17:15" },
      { departure: "08:20" },
    ],
    ["overtime", { hoursMilli: 1250 }, { hoursMilli: 0.5 }],
    [
      "leave",
      { start: "2027-02-01", end: "2027-02-02", leaveType: "Annual" },
      { end: "2027-01-30" },
    ],
  ]) {
    const path = "hr/" + kind,
      body = { ...base, ...fields },
      key = crypto.randomUUID();
    const items = await hr(path);
    assert.equal(items.projects.length, 2);
    assert.ok(
      items.employees.some(
        (e) => e.code === "E1001" && e.project === projectId,
      ),
    );
    assert.ok(items.rows.some((r) => r.project === "NH44-B"));
    await hr(path, "POST", { ...body, ...bad }, 422);
    await hr(path, "POST", { ...body, person: "E2001" }, 422);
    await hr(path, "POST", body, 422, "");
    await pay(path, "POST", body, 403);
    const draft = await hr(path, "POST", body, 200, key);
    assert.deepEqual(await hr(path, "POST", body, 200, key), draft);
    await hr(path, "POST", { ...body, reason: "Other" }, 409, key);
    const record = path + "/" + draft.id;
    const { item } = await hr(record);
    assert.equal(item.reason, body.reason);
    assert.equal(item.state, "DRAFT");
    assert.ok(item.number.startsWith(kind === "leave" ? "LEV" : "ATT"));
    const update = { ...body, reason: "Inspection", version: 1 };
    const edited = await hr(record, "PUT", update);
    assert.equal(edited.version, 2);
    await hr(record, "PUT", update, 409);
    const submit = { projectId, version: 2 };
    const flow = await pay(record + "/submit", "POST", submit);
    await hr(record, "PUT", { ...update, version: 2 }, 409);
    const protocol =
      "workflow/protocol?docType=" + item.docType + "&docId=" + draft.id;
    await denied(protocol, "GET", undefined, 403);
    assert.equal((await pm(protocol)).taskId, flow.taskId);
    const act = "workflow/tasks/" + flow.taskId + "/act";
    await denied(act, "POST", { action: "approve" }, 403);
    const second = await pm(act, "POST", { action: "approve" });
    const approved = await hr(
      "workflow/tasks/" + second.taskId + "/act",
      "POST",
      { action: "approve" },
    );
    assert.equal(approved.status, "APPROVED");
    assert.equal((await hr(record)).item.state, "APPROVED");
    const daily = await hr("hr/daily?day=" + body.start + "&q=E1001");
    assert.equal(
      daily.rows[0].label,
      kind === "leave" ? "On leave" : "Present",
    );
    if (kind === "regularisation")
      assert.equal(daily.rows[0].departure, "17:15");
    if (kind === "overtime") assert.equal(daily.rows[0].hoursMilli, 1250);
  }
  assert.ok(verifyAudit(db, "CLS"));
});
test("period locks block historical writes and check current version and unresolved entries", async () => {
  const hr = await login("suresh.k");
  for (const direction of ["in", "out"])
    await hr("hr/kiosk", "POST", {
      projectId,
      person: "E1002",
      day: "2026-11-09",
      time: direction === "in" ? "08:00" : "17:00",
      direction,
    });
  const periods = await hr("hr/periods?month=2026-12");
  assert.equal(periods.rows.length, 2);
  assert.ok(periods.rows.every((p) => p.pending && p.missing && !p.canLock));
  const input = { projectId, month: "2026-11", locked: true, version: 0 };
  await hr("hr/periods", "POST", { ...input, month: "2026-12" }, 409);
  await hr("hr/periods", "POST", { ...input, month: "2026-13" }, 422);
  const key = crypto.randomUUID();
  const lock = await hr("hr/periods", "POST", input, 200, key);
  assert.equal(lock.version, 1);
  assert.deepEqual(await hr("hr/periods", "POST", input, 200, key), lock);
  await hr("hr/periods", "POST", input, 409);
  const event = {
    projectId,
    person: "E1002",
    day: "2026-11-11",
    time: "08:00",
    direction: "in",
  };
  await hr("hr/kiosk", "POST", event, 409);
  await hr(
    "hr/leave",
    "POST",
    {
      projectId,
      person: "E1001",
      start: "2026-10-31",
      end: "2026-12-01",
      reason: "Travel",
      leaveType: "Annual",
    },
    409,
  );
  await hr("hr/periods", "POST", { ...input, locked: false, version: 1 });
  await hr("hr/kiosk", "POST", event);
  assert.ok(verifyAudit(db, "CLS"));
});
test("approval protocol checks the maker on resubmission and withdrawal", async () => {
  const hr = await login("suresh.k"),
    pay = await login("swathi.g"),
    pm = await login("ramesh.p"),
    denied = await login("kiran.j");
  for (const action of ["resubmit", "withdraw"]) {
    const draft = await hr("hr/overtime", "POST", {
      projectId,
      person: "E1002",
      start: action === "resubmit" ? "2026-10-12" : "2026-10-13",
      hoursMilli: 750,
      reason: "Delivery",
    });
    const flow = await pay("hr/overtime/" + draft.id + "/submit", "POST", {
      projectId,
      version: 1,
    });
    const path = "workflow/instances/" + flow.instanceId + "/" + action;
    if (action === "resubmit")
      await pm("workflow/tasks/" + flow.taskId + "/act", "POST", {
        action: "return",
        comment: "Please check the hours",
      });
    await denied(path, "POST", {}, 403);
    await hr(path, "POST", {}, 403);
    const decision = await pay(path, "POST", {});
    assert.equal(
      decision.status,
      action === "resubmit" ? "SUBMITTED" : "WITHDRAWN",
    );
  }
  assert.ok(verifyAudit(db, "CLS"));
});
test("personal leave is linked to staff, calendar omits reasons and balances count approved days", async () => {
  const hr = await login("suresh.k"),
    pay = await login("swathi.g");
  const mine = await hr("hr/leave/my");
  assert.deepEqual(
    mine.rows.map((r) => r.person),
    ["E1011", "E2003"],
  );
  assert.ok(mine.rows.every((r) => r.state === "DRAFT" && r.days === 2));
  const theirs = await pay("hr/leave/my");
  assert.ok(theirs.rows.every((r) => ["E1002", "E2010"].includes(r.person)));
  const calendar = await hr("hr/leave/calendar?month=2026-12");
  assert.equal(calendar.rows.filter((r) => r.state === "APPROVED").length, 2);
  assert.ok(
    calendar.rows.every(
      (r) => !("reason" in r) && r.days > 0 && r.state !== "DRAFT",
    ),
  );
  await hr("hr/leave/calendar?month=2026-99", "GET", undefined, 422);
  const approvals = await hr("hr/leave/approvals");
  const pending = approvals.rows.find((r) => r.id === "HR-2");
  assert.equal(pending.reviewer, "PM");
  assert.equal(pending.docId, "CLS:HR-2");
  await hr("hr/leave/my?id=HR-2", "GET", undefined, 404);
  const [casual] = (
    await hr("hr/leave/balances?projectId=LVR-A&year=2026&q=E1002")
  ).rows.filter((r) => r.leaveType === "Casual leave");
  assert.deepEqual(
    [
      casual.entitlementMilli,
      casual.usedMilli,
      casual.remainingMilli,
      casual.carryMilli,
    ],
    [12000, 4000, 8000, 0],
  );
  await hr("hr/leave/balances?year=2", "GET", undefined, 422);
});
test("leave rules support editing and independent review, approved closes carry once and freeze the year", async () => {
  const hr = await login("suresh.k"),
    pay = await login("swathi.g"),
    manager = await login("venkat.s");
  const projectId = "NH44-B",
    path = "hr/leave/types",
    body = {
      projectId,
      name: "Study leave",
      year: 2026,
      entitlementMilli: 3000,
      capMilli: 1500,
    };
  const initial = await hr(path);
  assert.equal(initial.total, 4);
  assert.ok(initial.rows.every((r) => r.state === "APPROVED" && r.instanceId));
  await hr(path, "POST", { ...body, capMilli: 3001 }, 422);
  await hr(path, "POST", body, 422, "");
  const key = crypto.randomUUID();
  const rule = await pay(path, "POST", body, 200, key);
  assert.deepEqual(await pay(path, "POST", body, 200, key), rule);
  await pay(path, "POST", body, 409);
  const url = path + "/" + rule.id;
  const edit = await pay(url, "PUT", {
    ...body,
    version: 1,
    entitlementMilli: 4000,
  });
  assert.equal(edit.version, 2);
  await pay(url, "PUT", { ...body, version: 1 }, 409);
  const approve = async (flow) => {
    const next = await manager(
      "workflow/tasks/" + flow.taskId + "/act",
      "POST",
      { action: "approve" },
    );
    const final = await hr("workflow/tasks/" + next.taskId + "/act", "POST", {
      action: "approve",
    });
    assert.equal(final.status, "APPROVED");
  };
  await approve(await pay(url + "/submit", "POST", { projectId, version: 2 }));
  await pay(url, "PUT", { ...body, version: 2 }, 409);
  const close = "hr/leave/year-end";
  const info = await hr(close + "?year=2026");
  assert.ok(info.rows.find((r) => r.project === "LVR-A").pending > 0);
  assert.ok(info.rows.find((r) => r.project === projectId).canSubmit);
  await pay(close, "POST", { projectId: "LVR-A", year: 2026 }, 409);
  const request = { projectId, year: 2026 },
    closeKey = crypto.randomUUID();
  const flow = await pay(close, "POST", request, 200, closeKey);
  assert.equal(
    (await pay(close, "POST", request, 200, closeKey)).instanceId,
    flow.instanceId,
  );
  await pay(close, "POST", request, 409);
  const balance = async () =>
    (
      await hr("hr/leave/balances?projectId=NH44-B&year=2027&q=E2001")
    ).rows.find((r) => r.leaveType === "Study leave");
  assert.equal((await balance()).openingMilli, 0);
  await approve(flow);
  assert.equal((await balance()).openingMilli, 1500);
  assert.equal((await balance()).remainingMilli, 5500);
  await hr(
    "hr/leave",
    "POST",
    {
      projectId,
      person: "E2001",
      start: "2026-12-31",
      end: "2027-01-01",
      leaveType: "Annual",
      reason: "Test",
    },
    409,
  );
  assert.ok(verifyAudit(db, "CLS"));
});
test("worker options, project contractor, proof status and safe registration", async () => {
  const call = await login("suresh.k"),
    pay = await login("swathi.g"),
    path = "hr/workers";
  const options = await call(path + "/options");
  assert.deepEqual(
    options.contractors.map((c) => c.name),
    ["Lakeview Staffing", "Krishna Labour"],
  );
  assert.equal((await call(path)).total, 446);
  const missing = await call(path + "?projectId=NH44-B&q=Missing%20ID");
  assert.equal(missing.total, 4);
  assert.ok(
    missing.rows.every(
      (r) =>
        r.kind === "Subcontract" &&
        r.gang === "Krishna Labour" &&
        r.docs["ID proof"] === "Missing",
    ),
  );
  await call(path + "/E1001", "GET", undefined, 404);
  const body = {
    name: "Worker test",
    trade: "Fitter",
    joined: "2027-01-02",
    kind: "Subcontract",
    gang: "Lakeview Staffing",
    projectId,
  };
  await pay(path, "POST", body, 403);
  await call(path, "POST", { ...body, gang: "Krishna Labour" }, 422);
  const row = await call(path, "POST", body, 200, "worker-create");
  assert.deepEqual(await call(path, "POST", body, 200, "worker-create"), row);
  const url = path + "/" + row.id;
  await call(url + "?projectId=NH44-B", "GET", undefined, 404);
  const edit = { ...body, trade: "Mason", kind: "Own workers", version: 1 };
  assert.equal((await call(url, "PUT", edit)).version, 2);
  await call(url, "PUT", edit, 409);
  const { person, attachments } = await call(url);
  assert.equal(person.job, "Mason");
  assert.equal(person.joined, body.joined);
  assert.deepEqual(attachments, []);
  assert.deepEqual(Object.values(person.docs), Array(4).fill("Missing"));
  assert.ok(verifyAudit(db, "CLS"));
});
test("contractor counts and licence renewals stay within project", async () => {
  const call = await login("suresh.k"),
    path = "hr/contractors";
  const { rows } = await call(path);
  assert.deepEqual(
    rows.map((r) => [r.name, r.state, r.workers, r.missing]),
    [
      ["Lakeview Staffing", "Valid", 168, 2],
      ["Krishna Labour", "Expiring", 98, 4],
    ],
  );
  const body = { projectId, name: "New supplier", expires: "2027-02-01" };
  await call(path, "POST", { ...body, expires: "bad" }, 422);
  const item = await call(path, "POST", body, 200, "contractor-test");
  assert.deepEqual(
    await call(path, "POST", body, 200, "contractor-test"),
    item,
  );
  const url = path + "/" + item.id;
  await call(url + "?projectId=NH44-B", "GET", undefined, 404);
  const edit = { projectId, expires: "2027-12-01", version: 1 };
  assert.equal((await call(url, "PUT", edit)).version, 2);
  assert.equal((await call(url)).rows[0].expires, edit.expires);
  await call(url, "PUT", edit, 409);
});
test("project daily wages reject low or fractional paise and require independent review", async () => {
  const pay = await login("swathi.g"),
    manager = await login("venkat.s"),
    hr = await login("suresh.k"),
    path = "hr/wages";
  const { rows } = await pay(path);
  assert.deepEqual(
    rows.map((r) => [r.name, r.state, r.minimumPaise, r.marginPaise]),
    [
      ["Mason", "APPROVED", 85000, 10000],
      ["Helper", "APPROVED", 60000, 5000],
    ],
  );
  const body = {
    projectId: "NH44-B",
    name: "Fitter",
    skill: "Skilled",
    minimumPaise: 70000,
    dailyPaise: 75050,
    effective: "2027-01-01",
  };
  for (const dailyPaise of [69999, 75050.5])
    await pay(path, "POST", { ...body, dailyPaise }, 422);
  const row = await pay(path, "POST", body, 200, "wage-test");
  assert.deepEqual(await pay(path, "POST", body, 200, "wage-test"), row);
  const url = path + "/" + row.id;
  const edit = { ...body, version: 1, dailyPaise: 81000 };
  assert.equal((await pay(url, "PUT", edit)).version, 2);
  const flow = await pay(url + "/submit", "POST", {
    projectId: body.projectId,
    version: 2,
  });
  await pay(url, "PUT", { ...edit, version: 2 }, 409);
  const task = "workflow/tasks/" + flow.taskId + "/act";
  await manager(task, "POST", { action: "return" }, 422);
  await manager(task, "POST", {
    action: "return",
    comment: "Confirm the revised daily wage",
  });
  const retry = await pay(
    "workflow/instances/" + flow.instanceId + "/resubmit",
    "POST",
    {},
  );
  const next = await manager(
    "workflow/tasks/" + retry.taskId + "/act",
    "POST",
    { action: "approve" },
  );
  await hr("workflow/tasks/" + next.taskId + "/act", "POST", {
    action: "approve",
  });
  const approved = (await hr(path + "?q=Fitter")).rows[0];
  assert.equal(approved.state, "APPROVED");
  assert.equal(approved.marginPaise, 11000);
  assert.ok(verifyAudit(db, "CLS"));
});
test("labour routes reject malformed requests and projects outside scope", async () => {
  const hr = await login("suresh.k");
  const routes = hrRoutes.filter(([, path]) =>
    /^\/hr\/(workers|contractors|wages)/.test(path),
  );
  assert.equal(routes.length, 13);
  for (const [method, path] of routes) {
    const url = path.slice(1).replace(":id", "W1035");
    if (method === "get") {
      await hr(url + "?size=0", "GET", undefined, 422);
      await hr(url + "?projectId=OTHER", "GET", undefined, 403);
    } else {
      await hr(url, method.toUpperCase(), {}, 422);
      await hr(
        url,
        method.toUpperCase(),
        {
          projectId: "OTHER",
          name: "Test",
          kind: "Own workers",
          trade: "Mason",
          version: 1,
        },
        403,
      );
    }
  }
});

import { developmentRoutes } from "../src/server/modules/hr/development.js";
test("pages 43–60 expose scoped records, typed fields and validation on every endpoint", async () => {
  const call = await login("suresh.k");
  const expected = {
    cards: "person category details",
    self: "person kind details",
    history: "arrival departure",
    profile: "value person",
    letters: "day person",
    team: "name category",
    calendar: "total day",
    session: "total day",
    certificates: "day person",
    skills: "skill person",
    compliance: "required completed pending",
    mine: "day person",
    course: "mandatory instanceId",
    performance: "progress targetMilli",
    teamGoals: "progress name",
    goal: "achievedMilli day",
    appraisal: "details person",
    reviews: "details person",
  };
  assert.equal(developmentRoutes.length, 39);
  for (const [verb, path, action] of developmentRoutes) {
    const url = "hr" + path.replace(":id", "unknown");
    for (const [projectId, status] of [
      ["!", 422],
      ["OUTSIDE", 403],
    ]) {
      if (verb === "get")
        await call(url + "?projectId=" + projectId, "GET", undefined, status);
      else
        await call(url, verb.toUpperCase(), { projectId, version: 1 }, status);
    }
    if (verb !== "get") continue;
    for (const project of ["LVR-A", "NH44-B"]) {
      const data = await call(url + "?projectId=" + project);
      assert.ok(data.total > 0, path);
      for (const r of data.rows) {
        assert.equal(r.project, project);
        for (const field of [
          "title",
          "state",
          "id",
          ...expected[action.split(":")[0]].split(" "),
        ])
          assert.ok(field in r, path + " " + field);
      }
    }
  }
});
test("personal pages use the signed-in staff link and keep project and employee data separate", async () => {
  const hr = await login("suresh.k"),
    pay = await login("swathi.g");
  const mine = await hr("hr/my-hr");
  assert.equal(mine.total, 4);
  assert.ok(mine.rows.every((r) => ["E1011", "E2003"].includes(r.person)));
  await pay(
    "hr/my-hr/profile?id=" + mine.rows.find((r) => r.kind === "profile").id,
    "GET",
    undefined,
    404,
  );
  await pay("hr/my-hr/profile", "POST", { projectId, person: "E1011" }, 403);
  assert.equal(
    (await hr("hr/my-hr/attendance?projectId=LVR-A")).rows.find(
      (r) => r.id === "2026-12-18",
    ).arrival,
    "08:00",
  );
  assert.equal(
    (await hr("hr/labour/cards")).total,
    (await hr("hr/workers")).total,
  );
  assert.ok(
    (await hr("hr/training/mine")).rows.every((r) =>
      ["E1011", "E2003"].includes(r.person),
    ),
  );
  assert.equal((await hr("hr/training/session?id=HR-3")).rows[0].legacy, true);
  const compliance = (await hr("hr/training/compliance")).rows;
  assert.deepEqual(
    compliance.map((r) => [r.required, r.completed, r.pending]),
    ["LVR-A", "NH44-B"].map((project) => {
      const n = db
        .prepare(
          "SELECT count(*) n FROM hr_people WHERE project_id=? AND kind='Staff' AND deleted_at IS NULL",
        )
        .get(project).n;
      return [n, 2, n - 2];
    }),
  );
});
test("development writes replay, validate and lock, including training and an independent approval cycle", async () => {
  const pay = await login("swathi.g"),
    manager = await login("venkat.s"),
    hr = await login("suresh.k");
  const projectId = "NH44-B",
    person = "E2001",
    day = "2027-03-02";
  let course;
  for (const [path, fields] of [
    ["my-hr/profile", { value: "New contact" }],
    ["my-hr/letters", { day }],
    ["training/setup", { mandatory: true }],
    [
      "performance/goals",
      { person, day, targetMilli: 9000, achievedMilli: 1000 },
    ],
    ["performance/review", { person }],
    ["training/certifications", { person, day }],
    ["training/session", { day }],
  ]) {
    const url = "hr/" + path,
      key = crypto.randomUUID();
    const body = {
      projectId,
      title: "Example " + path,
      details: "Test details",
      ...fields,
      ...(path === "training/session" ? { course } : {}),
    };
    await pay(url, "POST", { projectId }, 422);
    const row = await pay(url, "POST", body, 200, key);
    assert.deepEqual(await pay(url, "POST", body, 200, key), row);
    const record = url + "/" + row.id;
    const edit = { ...body, details: "Changed", version: 1 };
    assert.equal((await pay(record, "PUT", edit)).version, 2);
    await pay(record, "PUT", edit, 409);
    if (path === "training/certifications") continue;
    if (path === "training/session") {
      const input = {
        projectId,
        person,
        version: 2,
        outcome: "Completed",
        skill: "Advanced",
      };
      await pay(
        record + "/attendance",
        "PUT",
        { ...input, person: "E1001" },
        422,
      );
      assert.equal(
        (await pay(record + "/attendance", "PUT", input)).version,
        3,
      );
      const session = (await pay(url + "?id=" + row.id)).rows[0];
      assert.equal(session.attendees[0].skill, "Advanced");
      assert.equal(session.completed, 1);
      continue;
    }
    const submit = await pay(record + "/submit", "POST", {
      projectId,
      version: 2,
    });
    await pay(record, "PUT", { ...edit, version: 2 }, 409);
    const act = (id) => "workflow/tasks/" + id + "/act";
    let task = submit.taskId;
    if (path === "my-hr/profile") {
      assert.equal(
        (await manager("hr/my-team?projectId=NH44-B&id=" + row.id)).rows[0]
          .value,
        fields.value,
      );
      await hr(
        "hr/my-team?projectId=NH44-B&id=" + row.id,
        "GET",
        undefined,
        404,
      );
      await manager(act(task), "POST", {
        action: "return",
        comment: "Confirm the contact",
      });
      assert.equal(
        (
          await pay(record, "PUT", {
            ...edit,
            version: 2,
            value: "Updated contact",
          })
        ).version,
        3,
      );
      task = (
        await pay(
          "workflow/instances/" + submit.instanceId + "/resubmit",
          "POST",
          {},
        )
      ).taskId;
    }
    const next = await manager(act(task), "POST", { action: "approve" });
    assert.equal(
      (await hr(act(next.taskId), "POST", { action: "approve" })).status,
      "APPROVED",
    );
    if (path === "training/setup") course = row.id;
    if (path === "performance/goals") {
      await pay(record + "/progress", "PUT", {
        projectId,
        version: 2,
        achievedMilli: 4500,
      });
      assert.equal((await pay(url + "?id=" + row.id)).rows[0].progress, 50);
    }
  }
  assert.ok(verifyAudit(db, "CLS"));
});

test("HR 61–66 real records, permission checks, ownership, retries and standard approval protocol", async () => {
  const pay = await login("swathi.g"),
    admin = await login("suresh.k"),
    pm = await login("ramesh.p"),
    finance = await login("lakshmi.v"),
    pd = await login("mahesh.r"),
    director = await login("ravi.s"),
    denied = await login("kiran.j");
  const samples = {
    "performance/feedback": {
      person: "E1011",
      day: "2026-12-19",
      details: "Follow up next week",
    },
    "performance/kpis": {
      title: "Testing",
      details: "Tests completed",
      cycle: "Monthly",
    },
    "expenses/claim": {
      title: "Rail ticket",
      details: "Return fare",
      day: "2026-12-19",
      amountPaise: 12345678,
    },
    "expenses/travel": {
      title: "Hyderabad",
      details: "Review",
      day: "2026-12-19",
      until: "2026-12-20",
    },
    "expenses/advance": {
      title: "December visit",
      day: "2026-12-19",
      amountPaise: 50000000000,
    },
  };
  for (const path of ["expenses", ...Object.keys(samples)]) {
    const url = "hr/" + path,
      expense = path.startsWith("expenses");
    await denied(url, "GET", undefined, 403);
    await admin(url + "?size=0", "GET", undefined, 422);
    await admin(url + "?projectId=OUTSIDE", "GET", undefined, 403);
    const list = await admin(url);
    assert.deepEqual(
      list.projects.map((p) => p.code),
      ["LVR-A", "NH44-B"],
    );
    for (const p of list.projects) {
      const r = list.rows.find((r) => r.project === p.code);
      assert.ok(r?.id && r.title && r.state && r.version && r.details);
      if (expense) assert.ok(p.employee && r.number && r.day);
      if (r.kind === "claim" || r.kind === "advance")
        assert.ok(Number.isInteger(r.amountPaise));
      if (r.kind === "travel") assert.ok(r.until >= r.day);
      if (r.kind === "feedback") assert.ok(p.people.length && r.name);
      if (r.kind === "kpi") assert.ok(r.cycle);
    }
    if (path === "expenses") continue;
    const user = expense ? pay : admin;
    const body = { projectId, ...samples[path] },
      key = crypto.randomUUID();
    await user(url, "POST", { projectId }, 422);
    await user(url, "POST", { ...body, projectId: "OUTSIDE" }, 403);
    await user(
      url,
      "POST",
      {
        ...body,
        amountPaise: -1,
        until: "2025-10-01",
        person: expense ? undefined : "E2003",
        cycle: "Bad",
      },
      422,
    );
    const row = await user(url, "POST", body, 200, key);
    assert.deepEqual(await user(url, "POST", body, 200, key), row);
    await user(
      url,
      "POST",
      { ...body, details: "Other", title: "Other" },
      409,
      key,
    );
    const item = url + "/" + row.id;
    const edit = { ...body, version: row.version };
    await denied(item, "PUT", edit, 403);
    await user(item, "PUT", { ...edit, projectId: "NH44-B" }, 404);
    const changed = await user(item, "PUT", edit);
    assert.equal(changed.version, 2);
    await user(item, "PUT", edit, 409);
    const record = (await user(url + "?id=" + row.id)).rows[0];
    assert.equal(record.version, 2);
    if (!expense) continue;
    await admin(url + "?id=" + row.id, "GET", undefined, 404);
    await admin(item, "PUT", edit, 404);
    const submit = { projectId, version: 2 };
    await denied(item + "/submit", "POST", submit, 403);
    let flow = await pay(item + "/submit", "POST", submit);
    assert.equal(flow.waitingWith.role, "PM");
    const protocol = "workflow/protocol?docType=HR_EXPENSE&docId=" + row.id;
    await denied(protocol, "GET", undefined, 403);
    assert.equal((await pm(protocol)).details.kind, record.kind);
    await denied(
      "workflow/tasks/" + flow.taskId + "/act",
      "POST",
      { action: "approve" },
      403,
    );
    await pay(
      "workflow/tasks/" + flow.taskId + "/act",
      "POST",
      { action: "approve" },
      403,
    );
    await pay(item, "PUT", { ...edit, version: 2 }, 409);
    const act = (who, action = "approve") =>
      who("workflow/tasks/" + flow.taskId + "/act", "POST", {
        action,
        comment: "Confirm the visit",
      });
    if (path === "expenses/claim") {
      flow = await act(pm, "return");
      await denied(
        "workflow/instances/" + flow.instanceId + "/resubmit",
        "POST",
        {},
        403,
      );
      await pay(item, "PUT", { ...edit, version: 2, amountPaise: 10 }, 422);
      await pay(item, "PUT", { ...edit, version: 2, details: "Updated fare" });
      flow = await pay(
        "workflow/instances/" + flow.instanceId + "/resubmit",
        "POST",
        {},
      );
      assert.equal(flow.cycle, 2);
    }
    flow = await act(pm);
    assert.equal(flow.waitingWith.role, "ACCMGR");
    flow = await act(finance);
    assert.equal(flow.waitingWith.role, "PD");
    flow = await act(pd);
    if (path === "expenses/advance") {
      assert.equal(flow.waitingWith.role, "DIR");
      flow = await act(director);
    }
    assert.equal(flow.status, "APPROVED");
    assert.equal(
      (await pay("hr/expenses?id=" + row.id)).rows[0].state,
      "APPROVED",
    );
  }
  const draft = await pay("hr/expenses/advance", "POST", {
    ...samples["expenses/advance"],
    projectId,
  });
  const pending = await pay(
    "hr/expenses/advance/" + draft.id + "/submit",
    "POST",
    { projectId, version: draft.version },
  );
  const withdraw = "workflow/instances/" + pending.instanceId + "/withdraw";
  await denied(withdraw, "POST", {}, 403);
  assert.equal((await pay(withdraw, "POST", {})).status, "WITHDRAWN");
  assert.ok(verifyAudit(db, "CLS"));
});

test("HR 67–78 scoped registers, case lifecycle, privacy and clearance", async () => {
  const hr = await login("suresh.k"),
    pay = await login("swathi.g"),
    pd = await login("mahesh.r"),
    pm = await login("ramesh.p"),
    finance = await login("lakshmi.v"),
    denied = await login("kiran.j");
  const { casePages } = await import("../src/shared/hrCases.js");
  for (const [key, path] of casePages) {
    const read = key === "review" ? pd : hr,
      url = "hr/" + path;
    await denied(url, "GET", undefined, 403);
    await read(url + "?size=0", "GET", undefined, 422);
    await read(url + "?projectId=OUTSIDE", "GET", undefined, 403);
    const { rows } = await read(url);
    for (const project of ["LVR-A", "NH44-B"]) {
      const r = rows.find(
        (x) =>
          x.project === project &&
          (!["review", "analysis"].includes(key) || x.state === "SUBMITTED"),
      );
      assert.ok(r?.title && r.state, path);
      if (key === "analysis") {
        assert.equal(r.count, 1);
        assert.equal(r.amountPaise, project === projectId ? 120000 : 85000);
      } else {
        assert.ok(r.id && r.details && r.day);
        assert.equal((await read(url + "?id=" + r.id)).rows[0].id, r.id);
      }
      if (key === "review") assert.ok(r.number && r.name && r.amountPaise);
    }
  }
  await pm("hr/expenses/approvals?projectId=NH44-B", "GET", undefined, 403);
  const claim = (await pm("hr/expenses/approvals")).rows.find(
    (r) => r.state === "SUBMITTED",
  );
  const protocol = "workflow/protocol?docType=HR_EXPENSE&docId=" + claim.id;
  assert.equal((await pm(protocol)).details.title, claim.title);
  await hr(protocol, "GET", undefined, 403);
  await pay("hr/exit/separations", "GET", undefined, 403);
  await pay("hr/disciplinary", "GET", undefined, 403);
  const ownComplaint = (await hr("hr/grievances/new")).rows[0];
  await hr(
    "hr/grievances/grievance/" + ownComplaint.id + "/resolve",
    "POST",
    {
      projectId: ownComplaint.project,
      version: ownComplaint.version,
      response: "Closed",
    },
    403,
  );
  const staff = (await pay("hr/expenses")).rows[0];
  const person = (await pay("hr/expenses?projectId=" + projectId)).rows[0]
    .person;
  assert.ok(staff.name && person);
  for (const path of [
    "expenses/policies",
    "exit/resign",
    "grievances/new",
    "disciplinary",
  ]) {
    const url = "hr/" + path,
      user = ["grievances/new", "exit/resign"].includes(path) ? pay : hr;
    const body = {
      projectId,
      title: "Travel rules",
      day: "2026-12-28",
      details: "Check the attendance log",
      ...(path === "disciplinary" ? { person } : {}),
    };
    const key = crypto.randomUUID();
    await user(url, "POST", { ...body, day: "2026-02-31" }, 422);
    await user(url, "POST", { ...body, projectId: "OUTSIDE" }, 403);
    if (user === hr) await pay(url, "POST", body, 403);
    const row = await user(url, "POST", body, 200, key);
    assert.deepEqual(await user(url, "POST", body, 200, key), row);
    await user(url, "POST", { ...body, details: "Changed" }, 409, key);
    const item = url + "/" + row.id;
    const edit = { ...body, version: 1, details: "Updated details" };
    await user(item, "PUT", { ...edit, version: 0 }, 422);
    await user(item, "PUT", { ...edit, projectId: "NH44-B" }, 404);
    assert.equal((await user(item, "PUT", edit)).version, 2);
    await user(item, "PUT", edit, 409);
    if (path === "expenses/policies") continue;
    const data = { projectId, version: 2 };
    const action = item + (path === "disciplinary" ? "/issue" : "/submit");
    await user(action, "POST", { ...data, version: 0 }, 422);
    await user(action, "POST", { ...data, projectId: "NH44-B" }, 404);
    if (path === "disciplinary")
      await pay("hr/disciplinary/mine?id=" + row.id, "GET", undefined, 404);
    if (path === "grievances/new")
      await hr("hr/grievances?id=" + row.id, "GET", undefined, 404);
    let result = await user(action, "POST", data);
    if (path === "exit/resign") {
      const protocol = "workflow/protocol?docType=HR_EXIT&docId=" + row.id;
      await denied(protocol, "GET", undefined, 403);
      assert.equal((await pm(protocol)).details.details, edit.details);
      await pay(
        "hr/exit/clearances/" + row.id + "/complete",
        "POST",
        { ...data, response: "Early" },
        409,
      );
      await pay(item, "PUT", { ...edit, version: 2 }, 409);
      result = await pm("workflow/tasks/" + result.taskId + "/act", "POST", {
        action: "return",
        comment: "Clarify last day",
      });
      await pay(item, "PUT", { ...edit, day: "2026-12-30", version: 2 });
      result = await pay(
        "workflow/instances/" + result.instanceId + "/resubmit",
        "POST",
        {},
      );
      assert.equal(result.cycle, 2);
      assert.equal((await pm(protocol)).details.day, "2026-12-30");

      for (const who of [pm, finance, pd])
        result = await who("workflow/tasks/" + result.taskId + "/act", "POST", {
          action: "approve",
        });
      assert.equal(result.status, "APPROVED");
    }
    const [target, who, version] =
      path === "exit/resign"
        ? ["exit/clearances", pay, 3]
        : path === "disciplinary"
          ? ["disciplinary/mine", pay, 3]
          : ["grievances/grievance", hr, 3];
    const suffix = {
      "exit/clearances": "complete",
      "disciplinary/mine": "respond",
      "grievances/grievance": "resolve",
    }[target];
    const route = "hr/" + target + "/" + row.id + "/" + suffix;
    const answer = { projectId, version, response: "Reviewed and confirmed" };
    await who(route, "POST", { projectId, version }, 422);
    await who(route, "POST", { ...answer, projectId: "NH44-B" }, 404);
    await (who === hr ? pay : hr)(
      route,
      "POST",
      answer,
      who === hr ? 403 : 404,
    );
    await who(route, "POST", answer);
    await who(route, "POST", answer, 409);
    assert.equal(
      (await who("hr/" + target + "?id=" + row.id)).rows[0].response,
      answer.response,
    );
  }
  assert.ok(verifyAudit(db, "CLS"));
});
test("designation HTTP reads, second-person proof review and scoped 30-day alerts", async (t) => {
  const hr = await login("suresh.k"),
    pay = await login("swathi.g");
  assert.ok(
    (await hr("hr/employees/counts?by=designation")).rows.some(
      (r) => r.code === "none",
    ),
  );
  await hr("hr/employees/counts?by=bad", "GET", undefined, 422);
  assert.equal(
    (await hr("hr/employees/E1001/designation-history")).rows[0].designationId,
    "SE",
  );
  const { id } = await hr("hr/employees", "POST", {
    ...employee,
    name: "Second review",
  });
  const item = "hr/employees/" + id;
  const { recordId } = (await hr(item)).person;
  const end = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  for (const [kind, state] of [
    ["ID proof", "VERIFIED"],
    ["Bank account", "REJECTED"],
  ]) {
    const { service, actor, file } = await uploadProof(t, "ID_PROOF", recordId);
    const link = service.attach(
      actor,
      {
        entityType: "hr_employee",
        entityId: recordId,
        fileId: file.id,
        kind,
        validTo: end,
      },
      crypto.randomUUID(),
    );
    const url = item + "/documents/" + link.id + "/verify";
    const b = { projectId, state };
    assert.equal(
      (await pay(item)).attachments.find((a) => a.docId === link.id).state,
      "PRESENT",
    );
    await hr(url, "POST", b, 403);
    await pay(url, "POST", { ...b, projectId: "NH44-B" }, 404);
    await pay(url, "POST", { ...b, state: "FAKE" }, 422);
    assert.equal((await pay(url, "POST", b)).state, state);
    await pay(url, "POST", b, 409);
  }
  const p = (await hr(item)).person;
  assert.equal(p.docs["ID proof"], "Verified");
  assert.equal(p.docs["Bank account"], "Missing");
  const alerts = await hr("hr/expiry?days=30&projectId=LVR-A");
  assert.deepEqual(
    alerts.rows.filter((r) => r.person === id).map((r) => r.state),
    ["Due"],
  );
  assert.ok(alerts.rows.every((r) => r.project === projectId));
  await hr("hr/expiry?days=-1", "GET", undefined, 422);
  await hr("hr/expiry?projectId=OUTSIDE", "GET", undefined, 403);
  assert.ok(verifyAudit(db, "CLS"));
});

test("HR route declarations have registered permissions and unique paths", async () => {
  const { default: permissions } = await import(
    "../docs/erp/PERMISSION_BASELINE.json",
    { with: { type: "json" } }
  );
  const seen = new Set();
  for (const [method, path, , right] of hrRoutes) {
    const key = method + " " + path;
    assert.ok(permissions[right]?.length, key);
    assert.ok(!seen.has(key), key);
    seen.add(key);
  }
});

test("HR case and expense pages select only the requested rows across authorized projects", async (t) => {
  const hr = await login("suresh.k");
  const pd = await login("mahesh.r");
  const prepare = t.mock.method(db, "prepare");
  for (const path of ["expenses/policies", "expenses/approvals", "expenses/analysis", "grievances"]) {
    const get = path === "expenses/approvals" ? pd : hr;
    const url = "hr/" + path;
    const all = await get(url + "?size=100");
    assert.ok(all.total > 1, path);
    for (const sort of ["", "name"]) {
      prepare.mock.resetCalls();
      const last = await get(url + "?size=1&page=999&sort=" + sort);
      const expected = [...all.rows];
      if (sort) expected.sort((a, b) => a.title.localeCompare(b.title));
      assert.equal(last.page, all.total);
      assert.equal(last.total, all.total);
      assert.deepEqual(last.rows, expected.slice(-1));
      const reads = prepare.mock.calls.map(({ arguments: [sql] }) => sql)
        .filter((sql) => /FROM hr_(cases|personnel_entries) [ce]\b/i.test(sql) &&
          !/^SELECT (count\(\*\)|DISTINCT title)/i.test(sql));
      assert.equal(reads.length, 1, path);
      assert.match(reads[0], /LIMIT \? OFFSET \?/i);
    }
    const title = all.rows[0].title;
    const match = await get(url + "?q=" + encodeURIComponent(title.toUpperCase()));
    assert.ok(match.rows.some((r) => r.title === title));
    assert.equal((await get(url + "?q=%25_")).total, 0);
  }
});
