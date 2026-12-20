import test from "node:test";
import assert from "node:assert/strict";
import { db, actor, deps, login } from "./helpers/catchup.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { on } from "../src/server/platform/events/index.js";
test("final acts only, cycle two and payroll document visibility", async () => {
  const view = await login("swathi.g"),
    url = "ui/approval-alerts";
  assert.equal(
    (await view(url)).filter((r) => r.doc_type === "HR_PAYROLL").length,
    1,
  );
  const other = await login("kiran.j");
  assert.ok(!(await other(url)).some((r) => r.doc_type === "HR_PAYROLL"));
  const f = workflow(deps),
    maker = actor("kavitha.n");
  let calls = 0;
  const off = on("workflow.TEST_DOC.approved", () => calls++);
  let p = f.submit(
    maker,
    {
      docType: "TEST_DOC",
      docId: "cycle-test",
      docNo: "T-2",
      projectId: "LVR-A",
      amount: 1,
    },
    "submit",
  );
  const act = (user, action = "approve") =>
    f.transition(
      actor(user),
      p.taskId,
      "act",
      { action, comment: "Check work" },
      crypto.randomUUID(),
    );
  p = act("ramesh.p", "return");
  p = f.transition(maker, p.instanceId, "resubmit", {}, "redo");
  for (const u of ["ramesh.p", "lakshmi.v", "mahesh.r"]) p = act(u);
  off();
  assert.equal(calls, 1);
  assert.deepEqual(
    db
      .prepare("SELECT cycle FROM ntf_approval_alerts WHERE instance_id=?")
      .all(p.instanceId)
      .map((r) => r.cycle),
    [2],
  );
});
import {
  defineEvent,
  emit,
  registerFinalAct,
} from "../src/server/platform/events/index.js";
test("named release replaces ordinary approval exactly once", () => {
  const name = "test.doc.released",
    payload = {
      docType: "TEST_DOC",
      docId: "release-test",
      projectId: "LVR-A",
    };
  defineEvent(name, { module: "test" });
  registerFinalAct(payload.docType, name);
  const f = workflow(deps),
    user = actor("mahesh.r");
  let p = f.submit(
    actor("kavitha.n"),
    { ...payload, docNo: "T-3", amount: 1 },
    "release",
  );
  for (const u of ["ramesh.p", "lakshmi.v", "mahesh.r"])
    p = f.transition(
      actor(u),
      p.taskId,
      "act",
      { action: "approve", comment: "Checked" },
      crypto.randomUUID(),
    );
  const alerts = () =>
    db
      .prepare("SELECT final_act FROM ntf_approval_alerts WHERE instance_id=?")
      .all(p.instanceId);
  assert.equal(alerts().length, 0);
  emit(deps, user, name, payload);
  emit(deps, user, name, payload);
  assert.deepEqual(
    alerts().map((x) => x.final_act),
    [name],
  );
});
