import { login } from "./helpers/catchup.js";
import test from "node:test";
import assert from "node:assert/strict";
test("Budget approval cycles retain maker, Finance return and current reviewer", async () => {
  const get = await login("kavitha.n");
  const p = (await get("bud/budgets/BUD-0007")).protocol;
  assert.equal(p.cycle, 2);
  assert.equal(
    p.history.find((h) => h.action === "return").at.slice(0, 10),
    "2025-04-21",
  );
  assert.equal(p.history.at(-1).at.slice(0, 10), "2025-04-28");
  const r = (await get("bud/budgets/BUD-0011")).protocol;
  assert.equal(r.waitingWith.names[0], "Mahesh R");
  assert.deepEqual(r.canAct, []);
  assert.equal(r.generatedBy.name, "Kavitha N");
  assert.ok(r.generatedBy.role && r.generatedBy.designation);
});
test("An earlier-step return preserves the previous check and requires new approvals", async () => {
  const pd = await login("mahesh.r"),
    pm = await login("ramesh.p"),
    path = "bud/budgets/BUD-0011";
  const original = (await pd(path)).protocol;
  const act = "workflow/tasks/" + original.taskId + "/act";
  await pd(
    act,
    "POST",
    { action: "return", returnTo: 4, comment: "Review pricing" },
    422,
  );
  await pd(act, "POST", {
    action: "return",
    returnTo: 2,
    comment: "Review pricing",
  });
  const review = (await pm(path)).protocol;
  assert.equal(review.cycle, 2);
  assert.equal(review.steps[0].state, "APPROVED");
  assert.equal(review.waitingWith.role, "PM");
  await pm("workflow/tasks/" + review.taskId + "/act", "POST", {
    action: "approve",
    comment: "Confirmed pricing",
  });
  const finance = await login("lakshmi.v");
  const task = (await finance(path)).protocol;
  assert.equal(task.waitingWith.role, "ACCMGR");
  await finance("workflow/tasks/" + task.taskId + "/act", "POST", {
    action: "return",
    returnTo: 1,
    comment: "Repeat the first check",
  });
  const restart = (await pd(path)).protocol;
  assert.equal(restart.steps[0].state, "WAITING");
  assert.equal(restart.steps[2].state, "PENDING");
  assert.equal(restart.history.at(-1).remark, "Repeat the first check");
});
