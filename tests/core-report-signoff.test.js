import test from "node:test";
import assert from "node:assert/strict";
import {
  db,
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
