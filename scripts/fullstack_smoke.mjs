import { flags, isEnabled } from "../src/server/modules/core/flags.js";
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
  async function api(path, body, { method = "POST", status = 200, key } = {}) {
    const headers = { cookie };
    const options = { headers };
    if (body !== undefined) {
      options.method = method;
      headers["Idempotency-Key"] = key ?? randomUUID();
      if (body instanceof FormData) options.body = body;
      else {
        headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
      }
    }
    const response = await fetch(base + path, options);
    assert.equal(
      response.status,
      status,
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
async function payWalk(base, config) {
  const login = (user) => signIn(base, user, config.password);
  const maker = await login("swathi.g"),
    hr = await login("suresh.k"),
    director = await login("ravi.s");
  const signedIds = new Set();
  const projectId = "LVR-A",
    q = "?projectId=" + projectId + "&month=2026-12";
  for (const key of [
    "pf",
    "esi",
    "pt",
    "tds",
    "cash-pay",
    "no-bank",
    "bank-transfer",
    "attendance-vs-pay",
    "lop",
    "overtime",
    "cost-by-designation",
  ]) {
    const data = await maker("pay/reports/" + key + q);
    assert.ok(data.rows.length && data.totals, key);
    if (key === "cost-by-designation") continue;
    for (const format of ["xlsx", "pdf"]) {
      const reportKey = "pay-" + key;
      const signed = await maker("core/report-signoffs", {
        reportKey,
        projectId,
        period: data.from + " – " + data.to,
        filters: { projectId, month: data.from },
        fileName: [reportKey, data.from, projectId].join("-") + "." + format,
        rowCount: data.rows.length,
        docType: data.docType,
        docId: data.docId,
      });
      assert.equal(signed.company.name, "CLS Infra");
      for (const field of ["pan", "gstin"])
        if (signed.company[field])
          assert.match(signed.company[field], /^••••.{4}$/);
      assert.equal(signed.signOff.length, 3);
      signedIds.add(signed.id);
    }
  }
  assert.equal(signedIds.size, 20);
  const auditor = await login("sridhar.v");
  const journal = await auditor("core/report-downloads?projectId=" + projectId);
  assert.equal(journal.filter((entry) => signedIds.has(entry.id)).length, 20);
  await maker("core/report-downloads", undefined, { status: 403 });
  console.log(
    "PASS 10 payroll statements in both formats and 20 download records",
  );
  assert.ok(
    (await maker("pay/cost-overview?projectId=LVR-A&from=2026-04&to=2026-12")).summary
      .year,
  );
  assert.ok((await maker("pay/reports/yearly-cost?fy=2026-27")).rows.length);
  assert.equal((await maker("pay/my-statement" + q)).length, 1);
  assert.equal((await maker("pay/warnings" + q)).length, 2);
  const scope="?projectId="+projectId;
  const steward = await login("gopal.r");
  assert.equal((await steward("mdm/register" + scope))[0].counts.inUse, 3980);
  const dashboard = await steward("mdm/home" + scope);
  for (const tile of dashboard.tiles) {
    const key = tile.link.startsWith("/admin/items") ? "items" : tile.key === "requests" ? "change-requests" : "duplicates";
    const list = await steward("mdm/pages/" + key + scope + "&filter=" + tile.key);
    assert.equal(list.total, tile.value);
  }
  console.log("PASS Item Master tile links match all four filtered lists");
}
async function walk(base, config) {
  const sessions = new Map();
  const login = (user) => {
    if (!sessions.has(user))
      sessions.set(user, signIn(base, user, config.password));
    return sessions.get(user);
  };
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
  await companyWalk(login, act);
  await iamWalk(login, act);
  await hrWalk(login, act);
}

async function hrWalk(login, act) {
  const hr = await login("suresh.k");
  const pay = await login("swathi.g");
  const denied = await login("kiran.j");
  const projectId = "LVR-A";
  const counts = "hr/employees/counts?by=designation";
  await denied(counts, undefined, { status: 403 });
  const { rows } = await hr(counts);
  assert.equal(
    rows.reduce((sum, job) => sum + job.count, 0),
    52,
  );
  assert.equal(rows.find((job) => job.designationId === "none").count, 0);
  assert.equal(
    (await hr("hr/employees/E1001/designation-history")).rows[0].designationId,
    "SE",
  );
  const alerts = await hr("hr/expiry?days=30&projectId=" + projectId);
  assert.ok(alerts.rows.some((row) => row.document === "Driving licence"));
  assert.ok((await hr("hr/home?projectId=" + projectId)).work.length);
  const path = "hr/expenses/claim";
  const body = {
    projectId,
    title: "Rail ticket",
    details: "Return fare",
    day: "2026-12-19",
    amountPaise: 12345678,
  };
  const key = randomUUID();
  const row = await pay(path, body, { key });
  assert.deepEqual(await pay(path, body, { key }), row);
  const item = path + "/" + row.id;
  let flow = await pay(item + "/submit", { projectId, version: row.version });
  const pm = await login("ramesh.p");
  flow = await act(pm, flow, "return", "Attach fare details");
  await pay(
    item,
    { ...body, version: row.version, details: "Rail fare and reservation" },
    { method: "PUT" },
  );
  flow = await pay("workflow/instances/" + flow.instanceId + "/resubmit", {});
  assert.equal(flow.cycle, 2);
  for (const user of [pm, await login("lakshmi.v"), await login("mahesh.r")])
    flow = await act(user, flow);
  assert.equal(flow.status, "APPROVED");
  assert.ok(flow.history.some((event) => event.action === "return"));
  assert.equal(
    (await pay("hr/expenses?id=" + row.id)).rows[0].state,
    "APPROVED",
  );
  console.log(
    "PASS HR dashboard, designation, expiry, permission denial, claim retry and cycle 2",
  );
}
async function iamWalk(login, act) {
  const owner = await login("admin.cls"),
    maker = await login("sridhar.v"),
    pm = await login("ramesh.p"),
    other = await login("kiran.j");
  const menu = (await owner("ui/navigation")).paths;
  for (const path of [
    "/welcome",
    "/account/profile",
    "/account/security",
    "/account/sessions",
    "/iam/home",
    "/admin/users",
    "/admin/roles",
    "/admin/assignments",
    "/admin/effective-access",
    "/admin/security/policy",
    "/admin/organisation",
    "/admin/projects",
    "/admin/org-chart",
    "/admin/cost-centres",
    "/admin/security/login-history",
  ])
    assert.ok(menu.includes(path), path);
  const profile = await owner("iam/account?view=profile");
  const key = randomUUID(),
    body = { ...profile, name: "IAM review" };
  const saved = await owner("iam/profile", body, { key });
  await owner("iam/profile", body, { key, status: 409 });
  assert.equal((await owner("iam/account?view=welcome")).name, body.name);
  await owner("iam/profile", { ...profile, version: saved.version });
  assert.ok(
    (await owner("iam/account?view=sessions")).sessions.some((s) => s.current),
  );
  assert.ok((await owner("iam/account?view=security")).minLength >= 8);
  await other("iam/account?projectId=NH44-B", undefined, { status: 403 });
  const pages = [
    "roles",
    "assignments",
    "effective-access",
    "organisation",
    "projects",
    "org-chart",
    "cost-centres",
    "login-history",
  ];
  for (const path of [...pages, "policy", "home"])
    await other("iam/" + path, undefined, { status: 403 });
  assert.ok((await owner("iam/policy")).policy.mandatoryRoles.includes("DIR"));
  const numbers = new Set();
  for (const [project, totals] of [
    ["all", [86, 5, 7, 92]],
    ["LVR-A", [52, 2, 4, 94]],
    ["NH44-B", [34, 3, 3, 88]],
  ]) {
    const q = "?projectId=" + project;
    const home = await owner("iam/home" + q);
    assert.deepEqual(
      home.tiles.map((t) => t.value),
      totals,
    );
    assert.equal(
      (await owner("iam/home" + q + "&view=users")).accounts.length,
      totals[0],
    );
    assert.equal(
      (await owner("ui/launchpad" + q)).modules.find((m) => m.module === "iam")
        .open,
      project === "all" ? 4 : 2,
    );
    if (project === "all") continue;
    for (const page of pages) {
      const { rows } = await owner("iam/" + page + q);
      assert.ok(rows.length && rows.every((r) => r.project === project), page);
    }
    const register = await owner("iam/access" + q);
    for (const r of register.rows) {
      assert.ok(r.number.startsWith("IAM-"));
      numbers.add(r.number);
      assert.ok(
        home.work.some(
          (w) => w.number === r.number && w.approval === r.approval,
        ),
      );
    }
  }
  assert.equal(numbers.size, 6);
  const item = (await owner("iam/home?projectId=LVR-A")).work.find(
    (r) => r.stepBar.at === 1,
  );
  const path = "workflow/instances/" + item.instanceId;
  let p = await pm(path);
  await pm(
    "workflow/tasks/" + p.taskId + "/act",
    { action: "return" },
    { status: 422 },
  );
  const remark = "Please verify the requested start date";
  p = await act(pm, p, "return", remark);
  assert.equal(p.status, "RETURNED");
  p = await maker(path + "/resubmit", {});
  assert.equal(p.cycle, 2);
  p = await act(pm, p);
  assert.ok(
    (await owner("ui/home/needs-you")).items.some(
      (r) => r.id === item.instanceId,
    ),
  );
  p = await act(owner, p);
  assert.equal(p.status, "APPROVED");
  assert.equal(p.history.at(-4).remark, remark);
  assert.deepEqual(
    p.history.slice(-4).map((h) => h.action),
    ["return", "resubmit", "approve", "approve"],
  );
  assert.equal(
    (await owner("iam/home")).work.find((w) => w.id === item.id).status,
    "Done",
  );
  assert.ok(
    !(await owner("ui/home/needs-you")).items.some(
      (r) => r.id === item.instanceId,
    ),
  );
  console.log(
    "PASS IAM dashboard, all 14 pages, profile replay, issued numbers and approval cycle 2",
  );
}

async function companyWalk(login, act) {
  const admin = await login("sridhar.v");
  const owner = await login("admin.cls");
  const director = await login("ravi.s");
  const denied = await login("kiran.j");
  for (const [project, expected] of [
    ["all", [42, "2026-27", 22, 3]],
    ["LVR-A", [24, "Open", 12, 1]],
    ["NH44-B", [18, "Open", 10, 2]],
  ]) {
    const home = await admin("core/home?projectId=" + project);
    assert.deepEqual(
      home.tiles.map((t) => t.value),
      expected,
    );
  }
  await denied("core/home", undefined, { status: 403 });
  for (const name of [
    "company-settings",
    "financial-years",
    "numbering",
    "parameters",
    "holidays",
  ]) {
    const path = "core/" + name;
    await denied(path, undefined, { status: 403 });
    const { projects, rows } = await admin(path);
    assert.deepEqual(
      projects.map((p) => p.code),
      ["LVR-A", "NH44-B"],
    );
    for (const { code } of projects)
      assert.ok(rows.some((r) => r.project === code && r.title && r.label));
  }
  const head = await admin("core/letterhead");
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
  const path = "core/print-settings";
  await denied(path, undefined, { status: 403 });
  const { today, people } = await admin(path);
  const print = {
    effectiveFrom: today,
    footerText: "Office copy",
    margins: 17,
  };
  await admin(path, { ...print, margins: 100 }, { method: "PUT", status: 422 });
  await admin(path, print, { method: "PUT" });
  assert.equal((await admin(path)).footerText, print.footerText);
  const chains = "core/signoff-chains";
  assert.equal(Object.keys(await admin(chains)).length, 7);
  const boxes = [
    {
      role: "PM",
      personId: people.find((p) => p.role === "PM").id,
      deputyId: people.find((p) => p.role === "PLAN").id,
    },
    { role: "PM" },
    { role: "DIR" },
  ];
  const proposal = { boxes, limitPaise: 250000, effectiveFrom: today };
  const change = chains + "/projects";
  await director(change, proposal, { method: "PUT", status: 403 });
  const put = { method: "PUT", key: randomUUID() };
  const result = await admin(change, proposal, put);
  assert.deepEqual(await admin(change, proposal, put), result);
  const query = "workflow/protocol?docType=CORE_SIGNOFF&docId=" + result.id;
  const remark = "Review the deputy";
  let p = await act(owner, await owner(query), "return", remark);
  p = await admin("workflow/instances/" + p.instanceId + "/resubmit", {});
  assert.equal(p.cycle, 2);
  p = await act(owner, p);
  p = await act(director, p);
  assert.deepEqual(
    p.history.slice(-4).map((h) => h.action),
    ["return", "resubmit", "approve", "approve"],
  );
  assert.equal(p.history.at(-4).remark, remark);
  const current = (await admin(chains)).projects;
  assert.deepEqual(
    current.roles,
    boxes.map((b) => b.role),
  );
  assert.equal(current.limitPaise, proposal.limitPaise);
  assert.equal(current.boxes[0].deputyId, boxes[0].deputyId);
  const records = "core/report-signoffs";
  for (const ext of ["pdf", "xlsx"]) {
    const request = {
      reportKey: "sample",
      period: "2026-27",
      filters: "All stages",
      fileName: "sample-2026-12-all." + ext,
      rowCount: 2,
    };
    const row = await director(records, request);
    assert.equal(row.printSettings.footerText, print.footerText);
    assert.equal(row.signOff[2].designation, "Director");
    assert.equal(row.signOff[2].name, "");
  }
  const saved = await admin(records + "?reportKey=sample&period=2026-27");
  assert.equal(saved.length, 2);
  assert.deepEqual(
    await admin("core/report-downloads?reportKey=sample"),
    saved,
  );
  await denied("core/report-downloads", undefined, { status: 403 });
  console.log("PASS Company setup, approval cycle 2 and both report downloads");
}
const folder = mkdtempDisposableSync(join(tmpdir(), "cls-smoke-"));
async function run(scenario) {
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
    for (const flag of flags.filter(
      (f) =>
        f.startsWith("ff.core.") ||
        f.startsWith("ff.iam.") ||
        f.startsWith("ff.hr."),
    )) {
      for (const mode of ["development", "test"]) {
        assert.ok(isEnabled(db, flag, mode), flag);
        assert.ok(isEnabled(db, flag, mode, "CLS"), flag);
      }
    }
    server = testApp(withDemoRevisions({ db, config })).listen(0, "127.0.0.1");
    await once(server, "listening");
    await scenario(
      "http://127.0.0.1:" + server.address().port + "/api/v1/",
      config,
      mailbox,
    );
    assert.ok(verifyAudit(db, "CLS"));
    console.log("PASS", scenario.name, "and audit chain");
  } finally {
    server?.close();
    db.close();
  }
}
// Frame recovery changes the passwords used in the other scenarios.
try {
  await run(payWalk);
  await run(frameSmoke);
  await run(walk);
} finally {
  folder.remove();
}
