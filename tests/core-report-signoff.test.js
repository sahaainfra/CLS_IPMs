import test from "node:test";
import assert from "node:assert/strict";
import {
  db,
  messages,
  client,
  password,
  server,
  advance,
  clock,
} from "./helpers/auth.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { identity } from "../src/server/platform/authz/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { SIGN_OFF_CHAINS } from "../src/client/platform/print/printStandard.js";
async function login(user) {
  const jar = new Map();
  const grant = await client(jar)("login", { user, password });
  if (grant.challenge)
    await client(jar)("otp/verify", {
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
      user + " " + method + " " + path + " " + json.error?.message,
    );
    return json.data;
  };
}
test("letterhead, chain seed, permissions, protocol history, retry and download ledger", async () => {
  advance(Date.parse("2026-12-18T12:00:00Z") - clock());
  const user = await login("kiran.j"),
    admin = await login("sridhar.v"),
    planner = await login("kavitha.n");
  for (const path of [
    "letterhead",
    "signoff-chains",
    "report-signoffs",
    "report-downloads",
  ]) {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/core/" + path,
    );
    assert.equal(res.status, 401);
  }
  const head = await user("core/letterhead");
  assert.equal(head.name, "CLS Infra");
  assert.deepEqual(Object.keys(head).sort(), [
    "address",
    "cin",
    "gstin",
    "logo",
    "logoFileId",
    "name",
    "pan",
    "version",
  ]);
  const chains = await user("core/signoff-chains");
  for (const [k, v] of Object.entries(SIGN_OFF_CHAINS))
    assert.deepEqual(chains[k].roles, v);
  const path = "core/report-signoffs",
    log = "core/report-downloads";
  const body = {
    reportKey: "project-register",
    period: "Apr-Jun",
    filters: "All stages",
    fileName: "project-register-2026-06-all.xlsx",
    rowCount: 2,
    approvedBy: "Fake",
  };
  await user(path, "POST", body, 403);
  await user(path + "?reportKey=project-register", "GET", undefined, 403);
  await user(log, "GET", undefined, 403);
  await admin(path, "POST", { ...body, rowCount: -1 }, 422);
  await admin(path, "POST", body, 422, "");
  await admin(path, "POST", { ...body, fileName: "../file.pdf" }, 422);
  await admin(path, "POST", { ...body, projectId: "OUTSIDE" }, 403);
  const record = await admin(path, "POST", body, 200, "sample");
  assert.deepEqual(await admin(path, "POST", body, 200, "sample"), record);
  await admin(path, "POST", { ...body, rowCount: 3 }, 409, "sample");
  assert.deepEqual(
    record.signOff.map((s) => s.name),
    ["Sridhar V", "", ""],
  );
  assert.equal(record.signOff[1].designation, "Project Manager");
  assert.deepEqual(
    await admin(path + "?reportKey=project-register&period=Apr-Jun"),
    [record],
  );
  assert.deepEqual(await admin(log), [record]);
  const actor = (login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    );
  const service = workflow({ db, config: { mode: "test", demo: true }, clock });
  const doc = { docType: "TEST_DOC", docId: "25", projectId: "LVR-A" };
  let p = service.submit(
    actor("kavitha.n"),
    { ...doc, docNo: "T-25", amount: 500 },
    "submit25",
  );
  const single = {
    ...body,
    ...doc,
    reportKey: "projects",
    fileName: "projects-2026-06-LVR-A.pdf",
    rowCount: 1,
  };
  for (const name of ["ramesh.p", "lakshmi.v", "mahesh.r"]) {
    p = service.transition(
      actor(name),
      p.taskId,
      "act",
      { action: "approve" },
      crypto.randomUUID(),
    );
    if (name === "ramesh.p") {
      const draft = await planner(path, "POST", single);
      assert.equal(draft.approved, false);
      assert.equal(draft.signOff[1].name, "");
    }
  }
  const result = await planner(path, "POST", single);
  assert.equal(result.approved, true);
  assert.deepEqual(
    result.signOff.map((s) => s.name),
    ["Kavitha N", "Ramesh P / Lakshmi V", "Mahesh R"],
  );
  await planner(
    path,
    "POST",
    { ...single, projectId: "NH44-B", fileName: "projects-2026-06-NH44-B.pdf" },
    403,
  );
  assert.equal(
    (await planner(path + "?reportKey=projects&period=Apr-Jun")).length,
    2,
  );
  assert.deepEqual(
    await planner(path + "?reportKey=projects&period=Jul-Sep"),
    [],
  );
  assert.equal((await admin(log)).length, 3);
  assert.ok(verifyAudit(db, "CLS"));
});
test("effective company print settings and independent two-step review", async () => {
  const admin = await login("sridhar.v"),
    owner = await login("admin.cls"),
    director = await login("ravi.s"),
    outsider = await login("kiran.j");
  const path = "core/print-settings",
    chains = "core/signoff-chains",
    change = chains + "/projects";
  const settings = await admin(path);
  assert.ok(settings.canManage);
  assert.equal((await director(path)).canManage, false);
  await outsider(path, "GET", undefined, 403);
  await director(path, "PUT", {}, 403);
  await director(change, "PUT", {}, 403);
  const body = {
    margins: 17,
    footerText: "Office copy",
    showGstin: false,
    effectiveFrom: settings.today,
  };
  await admin(path, "PUT", { ...body, margins: 100 }, 422);
  await admin(path, "PUT", { ...body, effectiveFrom: "2026-02-30" }, 422);
  const next = await admin(path, "PUT", body, 200, "print1");
  assert.deepEqual(await admin(path, "PUT", body, 200, "print1"), next);
  await admin(path, "PUT", {
    ...body,
    footerText: "Later",
    effectiveFrom: "2099-01-01",
  });
  assert.equal((await admin(path)).footerText, body.footerText);
  assert.equal(
    db.prepare("SELECT count(*) n FROM core_print_settings").get().n,
    2,
  );
  const request = {
    reportKey: "sample",
    fileName: "sample-2026-12-all.pdf",
    period: "2026-27",
    rowCount: 2,
  };
  const sample = await admin("core/report-signoffs", "POST", request);
  assert.equal(sample.printSettings.margins, 17);
  assert.equal(sample.company.gstin, "");
  assert.equal(
    (await admin("core/report-downloads?reportKey=sample")).length,
    1,
  );
  const boxes = ["PM", "PM", "DIR"].map((role) => ({ role }));
  boxes[0].personId = settings.people.find((p) => p.role === "PM").id;
  boxes[0].deputyId = settings.people.find((p) => p.role === "PLAN").id;
  const proposal = { boxes, limitPaise: 250000, effectiveFrom: settings.today };
  await admin(change, "PUT", { ...proposal, limitPaise: -1 }, 422);
  const result = await admin(change, "PUT", proposal, 200, "change1");
  assert.deepEqual(
    await admin(change, "PUT", proposal, 200, "change1"),
    result,
  );
  await admin(change, "PUT", proposal, 409);
  const query = "workflow/protocol?docType=CORE_SIGNOFF&docId=" + result.id;
  const act = (p) => "workflow/tasks/" + p.taskId + "/act";
  await outsider(query, "GET", undefined, 403);
  const first = await owner(query);
  assert.equal(first.steps[0].role, "ITADM");
  assert.equal(first.details.boxes[0].personId, boxes[0].personId);
  await admin(act(first), "POST", { action: "approve" }, 403);
  await director(act(first), "POST", { action: "approve" }, 403);
  const second = await owner(act(first), "POST", { action: "approve" });
  assert.equal(second.waitingWith.role, "DIR");
  assert.deepEqual((await admin(chains)).projects.roles, ["PLAN", "PM", "PD"]);
  await director(act(second), "POST", { action: "approve" });
  const current = (await admin(chains)).projects;
  assert.deepEqual(current.roles, ["PM", "PM", "DIR"]);
  assert.equal(current.limitPaise, proposal.limitPaise);
  assert.equal(current.boxes[0].deputyId, boxes[0].deputyId);
  assert.equal((await outsider(chains)).projects.boxes, undefined);
  const after = await admin("core/report-signoffs", "POST", request);
  assert.equal(after.signOff[2].designation, "Director");
  assert.equal(after.signOff[2].name, "");
  const scheduled = await admin(change, "PUT", {
    ...proposal,
    boxes: [{ role: "PLAN" }, { role: "PM" }, { role: "PD" }],
    effectiveFrom: "2099-01-01",
  });
  const review = await owner(
    "workflow/protocol?docType=CORE_SIGNOFF&docId=" + scheduled.id,
  );
  const finalStep = await owner(act(review), "POST", { action: "approve" });
  await director(act(finalStep), "POST", { action: "approve" });
  assert.equal((await admin(chains)).projects.scheduled, "2099-01-01");
  assert.deepEqual((await admin(chains)).projects.roles, ["PM", "PM", "DIR"]);
  assert.equal(
    db.prepare("SELECT count(*) n FROM core_signoff_versions").get().n,
    2,
  );
  assert.ok(verifyAudit(db, "CLS"));
});
