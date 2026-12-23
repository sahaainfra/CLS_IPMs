import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
test("Planning chain, maker, cycle, Finance return rule, PD and signoff", async () => {
  const api = await login("sravani.t");
  const flow = async (p) =>
    (await api("plan/baselines?projectId=" + p)).rows[0].protocol;
  const lake = await flow("LVR-A");
  assert.equal(lake.steps.find((s) => s.code === "FIN").state, "SKIPPED");
  const p = await flow("NH44-B");
  assert.equal(p.generatedBy.name, "Prasad N");
  assert.equal(p.cycle, 2);
  assert.equal(p.waitingWith.names[0], "Lakshmi V");
  const finance = await login("lakshmi.v");
  await finance(
    "workflow/tasks/" + p.taskId + "/act",
    "POST",
    { action: "return", comment: "No" },
    422,
  );
  for (const next of [finance, await login("mahesh.r")])
    await next(
      "workflow/tasks/" + (await flow("NH44-B")).taskId + "/act",
      "POST",
      { action: "approve" },
    );
  const r = await api("plan/reports/milestones?projectId=NH44-B");
  assert.deepEqual(
    r.signoff.approvedBy.map((s) => s.by || s.name),
    ["Venkat S", "Lakshmi V"],
  );
  assert.equal(
    r.signoff.authorisedBy.by || r.signoff.authorisedBy.name,
    "Mahesh R",
  );
});
