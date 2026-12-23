import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
test("Finance can return to the PM and preserve the first reviewer", async () => {
  const api = await login("lakshmi.v");
  const head = async () =>
    (await api("plan/baselines?projectId=NH44-B")).rows[0];
  const doc = await head();
  assert.equal(doc.payload.savedPaise, 1419000000);
  assert.equal(doc.payload.overheadPaise, 250819672);
  await api("core/record-files?entityType=plan_documents&entityId=" + doc.id);
  await api("workflow/tasks/" + doc.protocol.taskId + "/act", "POST", {
    action: "return",
    returnTo: 2,
    comment: "Check the dates",
  });
  const { protocol } = await head();
  assert.equal(protocol.cycle, 3);
  assert.equal(protocol.steps[0].state, "APPROVED");
  assert.equal(protocol.waitingWith.names[0], "Venkat S");
});
