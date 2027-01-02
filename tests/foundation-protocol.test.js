import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { openDatabase } from "../src/server/platform/db/index.js";
import { createApp } from "../src/server/app.js";
import { identity } from "../src/server/platform/authz/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { chains } from "../src/server/platform/workflow/chains.js";
import { loadDemo } from "./helpers/seeded.js";
const db = openDatabase(":memory:"),
  config = { mode: "test", demo: true, password: randomUUID() };
const events = [];
const service = workflow({
  db,
  config,
  onWorkflowEvent: (name, payload) => events.push([name, payload]),
});
const actor = (login) =>
  identity(db, db.prepare("SELECT * FROM iam_users WHERE login=?").get(login));
let maker, pm, finance, pd, dir, server;
before(async () => {
  loadDemo(db, config);
  [maker, pm, finance, pd, dir] = [
    "kavitha.n",
    "ramesh.p",
    "lakshmi.v",
    "mahesh.r",
    "ravi.s",
  ].map(actor);
  server = createApp({ db, config }).listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(() => {
  server?.close();
  db.close();
});
const doc = (docId, amount = 49999999999) => ({
  docType: "TEST_DOC",
  docId,
  amount,
  docNo: "T-" + docId,
  projectId: "LVR-A",
});
const act = (user, p, action = "approve", comment) =>
  service.transition(user, p.taskId, "act", { action, comment }, randomUUID());
test("maker, return and resubmit, both cycles, signoff, outbox and audit", () => {
  const input = doc(7);
  let p = service.submit(maker, input, "submit7");
  assert.equal(
    service.submit(maker, input, "submit7").instanceId,
    p.instanceId,
  );
  assert.equal(p.generatedBy.role, "PCE");
  assert.equal(p.generatedBy.designation, maker.designation);
  assert.equal(p.canWithdraw, true);
  assert.deepEqual(p.waitingWith.names, ["Ramesh P"]);
  assert.throws(() => act(maker, p), { status: 403 });
  p = act(pm, p);
  assert.throws(
    () => service.transition(maker, p.instanceId, "withdraw", {}, "late"),
    { status: 403 },
  );
  assert.throws(() => act(finance, p, "return", " abc "), { status: 422 });
  p = act(finance, p, "return", "Check rates");
  assert.equal(p.status, "RETURNED");
  assert.equal(
    service.mine(maker, { status: "sent-back" }).data[0].taskId,
    p.taskId,
  );
  assert.throws(
    () => service.transition(pm, p.instanceId, "resubmit", {}, "wrong"),
    { status: 403 },
  );
  p = service.transition(maker, p.instanceId, "resubmit", {}, "again");
  assert.equal(p.cycle, 2);
  assert.equal(p.waitingWith.role, "PM");
  assert.equal(p.canWithdraw, true);
  p = act(pd, act(finance, act(pm, p)));
  assert.equal(p.status, "APPROVED");
  assert.deepEqual(
    p.steps.map((s) => s.state),
    ["APPROVED", "APPROVED", "APPROVED", "SKIPPED"],
  );
  assert.deepEqual(
    p.history.map((h) => h.cycle),
    [1, 1, 1, 2, 2, 2, 2],
  );
  assert.equal(p.history[2].remark, "Check rates");
  assert.equal(service.protocol(maker, input).waitingWith, null);
  const report = service.signoff(pm, input);
  assert.equal(report.authorisedBy.by, pd.name);
  assert.deepEqual(
    report.approvedBy.map((s) => s.by),
    [pm.name, finance.name],
  );
  assert.equal(events[2][0], "workflow.TEST_DOC.return");
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM core_audit WHERE record_id=?")
      .get(p.instanceId).n,
    7,
  );
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM wf_outbox WHERE delivered_at IS NOT NULL AND event LIKE 'workflow.TEST_DOC.%'",
      )
      .get().n,
    7,
  );
});
test("inclusive director threshold and project scope", () => {
  let p = service.submit(maker, doc(8, 50000000000), "eight");
  assert.throws(() => service.describe(actor("venkat.s"), p.instanceId), {
    status: 403,
  });
  p = act(pd, act(finance, act(pm, p)));
  assert.equal(p.waitingWith.role, "DIR");
  assert.equal(act(dir, p).status, "APPROVED");
});
test("maker with approval role cannot approve, rejection and withdrawal are terminal", () => {
  const p = service.submit(pm, doc(9), "nine");
  assert.throws(() => act(pm, p), { status: 403 });
  assert.equal(
    service.transition(pm, p.instanceId, "withdraw", {}, "stop").status,
    "WITHDRAWN",
  );
  const rejected = act(pm, service.submit(maker, doc(10), "ten"), "reject");
  assert.equal(rejected.status, "REJECTED");
  assert.throws(
    () =>
      service.transition(maker, rejected.instanceId, "resubmit", {}, "retry"),
    { status: 403 },
  );
});
test("templates match seeded versions, module visibility and skipped steps", () => {
  for (const row of service.definitions(actor("sridhar.v")))
    if(row.id==="BUD_CHANGE:3")assert.deepEqual(row.steps.map(s=>[s.role,s.when?.min]),[["PCMGR",undefined],["PD",201],["DIR",501]])
    else if(row.id==="CTR_WO_RELEASE:1")assert.deepEqual(row.steps,chains.CTR_WO.filter(step=>["COMMGR","PROCMGR","FIN"].includes(step.code)))
    // Version 2 closes on the Project Manager when the closing checklist is off.
    else if(row.id==="CTR_WO_CLOSE:1")assert.deepEqual(row.steps,chains.CTR_WO_CLOSE.map(({when,reason,...step})=>step))
    // Version 2 leaves out the Project Manager who wrote the note.
    else if(row.id==="CTR_DEBIT_NOTE:1")assert.deepEqual(row.steps,chains.CTR_DEBIT_NOTE.map(s=>s.code==="PM"?{code:s.code,role:s.role,label:s.label}:s))
    // Version 2 adds the approval of changed order terms (ERP-241).
    else if(row.id==="PROC_ORDER:1")assert.deepEqual(row.steps,chains.PROC_ORDER.map(s=>s.when?.any?{...s,when:s.when.any[0]}:s))
    // Version 2 gives the labour of a Site Supervisor to the Site Engineer (ERP-094).
    else if(row.id==="SITE_DAILY_LABOUR:1")assert.deepEqual(row.steps,chains.SITE_DAILY_LABOUR.slice(1).map(({when,reason,...step})=>step))
    // Version 2 also asks the Project Manager when the client is the cause (ERP-096).
    else if(row.id==="SITE_HINDRANCE:1")assert.deepEqual(row.steps,chains.SITE_HINDRANCE.slice(0,1))
    // Version 3 ends with the CFO when the head office cost is shared (ERP-163).
    else if(row.id==="BUD_POLICY:2")assert.deepEqual(row.steps,chains.BUD_POLICY.slice(0,3))
    // Version 2 shows the document check and the client's answer as steps (ERP-087).
    else if(["ENGG_DRAWING_IFC:1","ENGG_TRANSMITTAL:1"].includes(row.id))assert.deepEqual(row.steps,chains[row.chain].filter(step=>!step.recorded))
    // Version 2 asks the Project Director about a company standard (ERP-121).
    else if(row.id==="HSE_CHECKLIST_CHANGE:1")assert.deepEqual(row.steps,chains.HSE_CHECKLIST_CHANGE.slice(0,1))
    // Version 2 begins with the Safety Engineer where the statement has safety aspects (ERP-117).
    else if(row.id==="QA_METHOD_STATEMENT:1")assert.deepEqual(row.steps,chains.QA_METHOD_STATEMENT.slice(1))
    else if(row.id==="PROC_RELEASE:1")assert.deepEqual(row.steps,chains.PROC_RELEASE.slice(0,2))
    else if(row.id==="FIN_MASTER:1")assert.deepEqual(row.steps.map(s=>[s.code,s.role,s.label,s.when]),[["FIN","ACCMGR","Accounts Manager",{field:"makerRole",except:"ACCMGR"}],["CFO","CFO","Chief Financial Officer",undefined]])
    else if(["BUD_BUDGET:2","BUD_CONTINGENCY:2","BUD_CHANGE:2"].includes(row.id)) assert.deepEqual(row.steps,chains[row.chain].filter(s=>row.chain!=="BUD_CHANGE"||!s.when).map(({dueHours,...step})=>step))
    else assert.deepEqual(row.steps, chains[row.chain]);
  const scoped = workflow({
    db,
    config,
    workflowResolvers: {
      FMC_CHANGE: { canView: (a) => a.userId === finance.userId },
      PLAN_WEEKLY: { canView: () => true },
    },
  });
  const p = scoped.submit(
    finance,
    { ...doc(11), docType: "FMC_CHANGE" },
    "eleven",
  );
  assert.equal(p.waitingWith.role, "CFO");
  assert.throws(() => scoped.describe(pm, p.instanceId), { status: 403 });
  assert.equal(
    scoped
      .submit(maker, { ...doc(12), docType: "PLAN_WEEKLY" }, "twelve")
      .steps.at(-1).state,
    "SKIPPED",
  );
});
test("delegation, authority limits and single action per cycle", () => {
  db.exec(
    `INSERT INTO wf_delegations(id,company_id,role,user_id,delegate_id,starts_at,ends_at,created_by,updated_by,created_at,updated_at) VALUES ('d','CLS','ACCMGR','CLS:lakshmi.v','CLS:ramesh.p','2000','9999','test','test','2026','2026')`,
  );
  const p = act(pm, service.submit(maker, doc(13), "thirteen"));
  assert.throws(() => act(pm, p), { status: 403 });
  db.exec(
    `INSERT INTO wf_authority_limits(id,company_id,role,user_id,max_paise,created_by,updated_by,created_at,updated_at) VALUES ('l','CLS','ACCMGR','CLS:lakshmi.v',1,'test','test','2026','2026')`,
  );
  assert.throws(() => act(finance, p), { status: 403 });
});
test("authenticated protocol API and validation", async () => {
  const base = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  const headers = {
    "Content-Type": "application/json",
    "Idempotency-Key": randomUUID(),
  };
  const login = await fetch(base + "iam/auth/login", {
    method: "POST",
    headers,
    body: JSON.stringify({ user: pm.user, password: config.password }),
  });
  headers.cookie = login.headers
    .getSetCookie()
    .map((s) => s.split(";")[0])
    .join("; ");
  const url = base + "workflow/protocol?docType=TEST_DOC&docId=LVR-A-001";
  assert.equal((await fetch(url)).status, 401);
  const { data } = await (await fetch(url, { headers })).json();
  assert.equal(data.cycle, 2);
  const response = await fetch(
    base + "workflow/tasks/" + data.taskId + "/act",
    {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "return", comment: "no" }),
    },
  );
  assert.equal(response.status, 422);
});
test("activation is scoped to a company and never changes running instances", () => {
  const existing = service.submit(maker, doc(15), "old");
  db.exec(`INSERT INTO wf_definitions(id,chain,revision,steps,created_at,updated_at,created_by,updated_by)
 SELECT 'v2','STANDARD_PROJECT',2,steps,'2026','2026','test','test' FROM wf_definitions WHERE chain='HR_PAY'`);
  assert.throws(() => service.activate(pm, "v2", "denied"), { status: 403 });
  const admin = actor("sridhar.v");
  service.activate(admin, "v2", "activate");
  assert.equal(
    service.describe(pm, existing.instanceId).waitingWith.role,
    "PM",
  );
  assert.equal(service.submit(maker, doc(16), "new").waitingWith.role, "HRMGR");
  assert.equal(
    db
      .prepare(
        "SELECT active FROM wf_definitions WHERE id='STANDARD_PROJECT:1'",
      )
      .get().active,
    1,
  );
  service.activate(admin, "STANDARD_PROJECT:1", "restore");
});
test("workflow routes enforce scope and idempotent actions", async () => {
  const root = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  async function session(user) {
    const login = await fetch(root + "iam/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({ user, password: config.password }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    return async (path, status, body, key = randomUUID()) => {
      const r = await fetch(root + "workflow/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          cookie,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(body),
      });
      assert.equal(r.status, status, path);
      return (await r.json()).data;
    };
  }
  const manager = await session(pm.user),
    owner = await session(maker.user),
    admin = await session("sridhar.v");
  const p = service.submit(maker, doc(17), "seventeen");
  const id = "instances/" + p.instanceId;
  await manager("protocol", 422);
  await manager("protocol/mine?status=missing", 422);
  await manager("protocol/mine?projectId=NH44-B", 403);
  await manager("protocol/signoff?docType=TEST_DOC&docId=NH44-B-001", 403);
  await manager("protocol/signoff?docType=TEST_DOC&docId=17", 200);
  await manager("definitions", 403);
  await manager("definitions/STANDARD_PROJECT:1/activate", 403, {});
  await admin("definitions", 200);
  await admin("definitions/STANDARD_PROJECT:1/activate", 200, {});
  await admin("definitions/missing/activate", 404, {});
  await manager(id, 200);
  await manager(id + "/withdraw", 403, {});
  await manager(id + "/resubmit", 403, {});
  assert.ok(
    (await manager("tasks", 200)).some((row) => row.taskId === p.taskId),
  );
  const path = "tasks/" + p.taskId + "/act",
    body = { action: "return", comment: "Check quantities" };
  await owner(path, 403, body);
  await manager(path, 422, body, "");
  const key = randomUUID();
  const sent = await manager(path, 200, body, key);
  assert.deepEqual(await manager(path, 200, body, key), sent);
  await manager(path, 409, { action: "approve" }, key);
  await manager(path, 409, body);
  await owner(id + "/resubmit", 200, {});
  await owner(id + "/withdraw", 200, {});
  assert.ok(
    (await owner("protocol/mine?status=done", 200)).some(
      (row) => row.id === p.instanceId,
    ),
  );
});
