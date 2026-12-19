import { frameSmoke } from "./frame-smoke.mjs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { loadConfig } from "../src/server/platform/config/index.js";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { actorMiddleware } from "../src/server/platform/auth/index.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { withDemoRevisions } from "../src/server/modules/core/revisionDemo.js";
import { createApp } from "../src/server/app.js";
import { seedDemo } from "../seeds/demo/index.js";
import { smokeEstimate, photoFacts } from "../seeds/demo/smoke.js";

// Only the ephemeral test server has this owner adapter. All approvals,
// comparisons, uploads and reads go to the application's registered routes.
const mailbox = new Map();
function testApp(deps) {
  deps.deliver = (m) => {
    mailbox.set(m.to.slice(-4), m.code);
    mailbox.set("latest", m.code);
  };
  const app = express();
  app.post(
    "/api/v1/test/estimate/:operation",
    actorMiddleware(deps),
    (req, res) => {
      const op = req.params.operation;
      if (!["baseline", "revise"].includes(op)) return res.sendStatus(404);
      res.json({
        data: smokeEstimate(
          deps,
          req.actor,
          req.get("Idempotency-Key"),
          op === "baseline",
        ),
      });
    },
  );
  app.use(createApp(deps));
  return app;
}
async function signIn(base, user, password) {
  let cookie = "";
  async function api(path, body) {
    const headers = { cookie };
    const options = { headers };
    if (body !== undefined) {
      options.method = "POST";
      headers["Idempotency-Key"] = randomUUID();
      if (body instanceof FormData) options.body = body;
      else {
        headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
      }
    }
    const response = await fetch(base + path, options);
    assert.equal(
      response.status,
      200,
      user + " " + path + " HTTP " + response.status,
    );
    if (!cookie)
      cookie = response.headers
        .getSetCookie()
        .map((s) => s.split(";")[0])
        .join("; ");
    return (await response.json()).data;
  }
  const grant = await api("iam/auth/login", { user, password });
  if (grant.next === "otp")
    await api("iam/auth/otp/verify", {
      challenge: grant.challenge,
      code: mailbox.get(grant.masked.slice(-4)),
    });
  const me = await api("iam/me");
  assert.equal(me.user, user);
  return Object.assign(api, { person: me.name });
}
async function walk(base, config) {
  const login = (user) => signIn(base, user, config.password);
  const maker = await login("kavitha.n");
  console.log("Signed in as", maker.person);
  const protocol = (id) => maker("workflow/instances/" + id);
  const needs = (user) => user("ui/home/needs-you");
  const act = async (user, p, action = "approve", comment) => {
    const next = await user("workflow/tasks/" + p.taskId + "/act", {
      action,
      comment,
    });
    assert.equal(next.history.at(-1).by, user.person);
    assert.equal(next.history.at(-1).action, action);
    console.log(
      p.docNo,
      "cycle",
      p.cycle,
      user.person,
      action,
      comment ?? next.status,
    );
    return next;
  };
  let p = await maker("test/estimate/baseline", {});
  assert.equal(p.generatedBy.name, maker.person);
  assert.equal(p.cycle, 1);
  console.log(p.docNo, "submitted by", maker.person);
  const pm = await login("ramesh.p"),
    finance = await login("lakshmi.v"),
    director = await login("mahesh.r");
  const assigned = async (user) =>
    assert.ok((await needs(user)).items.some((row) => row.docNo === p.docNo));
  await assigned(pm);
  p = await act(pm, p);
  await assigned(finance);
  const remark = "Please check the earthwork rate";
  p = await act(finance, p, "return", remark);
  assert.equal(p.status, "RETURNED");
  await assigned(maker);
  p = await maker("workflow/instances/" + p.instanceId + "/resubmit", {});
  assert.equal(p.cycle, 2);
  console.log(maker.person, "resubmitted for cycle", p.cycle);
  const approve = async (p) => {
    for (const user of [pm, finance, director]) p = await act(user, p);
    assert.equal(p.status, "APPROVED");
  };
  await approve(p);
  const result = await maker(
    "workflow/protocol?" +
      new URLSearchParams({ docType: "TEST_REVISION", docId: p.docNo }),
  );
  assert.equal(result.instanceId, p.instanceId);
  assert.equal(result.status, "APPROVED");
  assert.equal(
    result.history.find((row) => row.action === "return").remark,
    remark,
  );
  assert.deepEqual(
    result.history.map((row) => [row.cycle, row.action]),
    [
      [1, "submit"],
      [1, "approve"],
      [1, "return"],
      [2, "resubmit"],
      [2, "approve"],
      [2, "approve"],
      [2, "approve"],
    ],
  );
  console.log("Protocol confirmed both cycles and the return remark");
  const history = () =>
    maker("core/revisions?entityType=TEST_REVISION&entityKey=LVR-A-SMOKE");
  const [original] = await history();
  assert.equal(original.revNo, 0);
  assert.equal(original.workflowInstanceId, result.instanceId);
  const draft = await maker("test/estimate/revise", {});
  assert.equal(draft.parentRevisionId, original.id);
  const submitted = await maker(
    "core/demo-revisions/LVR-A/" + draft.id + "/submit",
    {},
  );
  await approve(await protocol(submitted.workflowInstanceId));
  const [current, previous] = await history();
  assert.equal(current.id, draft.id);
  assert.equal(previous.id, original.id);
  assert.equal(previous.status, "SUPERSEDED");
  assert.ok(current.inForce);
  const comparison = await maker(
    "core/revisions/compare?a=" + original.id + "&b=" + current.id,
  );
  assert.deepEqual(
    [comparison.from, comparison.to, comparison.totals.difference],
    [0, 1, 2000000],
  );
  console.log(
    "Rev 0 superseded by Rev 1. Difference",
    comparison.totals.difference,
    "paise",
  );
  const target = { entityType: "core_revisions", entityId: current.id };
  const form = new FormData();
  form.append(
    "facts",
    JSON.stringify({
      ...target,
      ...photoFacts,
      taken_at: new Date().toISOString(),
    }),
  );
  const bytes = await sitePhoto();
  form.append("file", new Blob([bytes], { type: "image/jpeg" }), "site.jpg");
  const photo = await maker("core/files", form);
  assert.equal(photo.meta.accuracy_m, photoFacts.accuracy_m);
  assert.equal(photo.meta.lat, photoFacts.lat);
  assert.equal(photo.meta.lng, photoFacts.lng);
  assert.ok((await needs(maker)).items.some((i) => i.id === photo.id));
  const link = await maker("core/record-files", {
    ...target,
    fileId: photo.id,
    kind: "PROOF_AFTER_APPROVAL",
  });
  const query = new URLSearchParams(target);
  assert.ok(
    (await maker("core/record-files?" + query)).some(
      (row) => row.linkId === link.id,
    ),
  );
  assert.ok(!(await needs(maker)).items.some((i) => i.id === photo.id));
  const audit = await maker("core/audit/record?" + query);
  assert.ok(
    audit.some((row) => row.action === "attach" && row.by === maker.person),
  );
  console.log(
    "GPS photo uploaded and attached to Rev 1. Audit confirmed attachment by",
    maker.person,
  );
  const steward = await login("padma.l");
  const preview = () => steward("core/numbering/preview?series=item%3ACEM");
  const { next } = await preview();
  assert.equal(next, "CEM-00020");
  assert.equal((await preview()).next, next);
  console.log(steward.person, "previewed", next, "without consuming it");
  for (const user of [maker, pm, finance, director, steward]) {
    const { items, totals } = await needs(user);
    assert.equal(items.length, totals.needsYou);
    assert.ok(
      items.every(
        (i) => !i.done && i.docNo !== p.docNo && i.docNo !== current.recordId,
      ),
    );
    console.log(
      user.person,
      "Needs you",
      totals.needsYou,
      "late",
      totals.lateItems,
    );
  }
}
const folder = mkdtempDisposableSync(join(tmpdir(), "cls-smoke-"));
const db = openDatabase(":memory:");
let server;
try {
  const config = {
    ...loadConfig({
      NODE_ENV: "test",
      ERP_DEMO_SEED: "true",
      DEMO_PASSWORD: randomUUID(),
      DATABASE_PATH: ":memory:",
    }),
    fileRoot: folder.path,
  };
  migrateUp(db);
  seedDemo(db, config);
  assert.equal(seedDemo(db, config), 0);
  server = testApp(withDemoRevisions({ db, config })).listen(0, "127.0.0.1");
  await once(server, "listening");
  await frameSmoke(
    "http://127.0.0.1:" + server.address().port + "/api/v1/",
    config,
    mailbox,
  );
  await walk("http://127.0.0.1:" + server.address().port + "/api/v1/", config);
  assert.ok(verifyAudit(db, "CLS"));
  console.log("PASS Foundation API walk and audit chain");
} finally {
  server?.close();
  db.close();
  folder.remove();
}
