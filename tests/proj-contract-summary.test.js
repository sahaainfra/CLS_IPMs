import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
import {
  timeline,
  difference,
} from "../src/client/modules/proj/contractTerms.js";
test("Only approved changes affect the value or end date, and EOT has a separate register", async () => {
  const get = await login("sravani.t"),
    pm = await login("ramesh.p"),
    pd = await login("mahesh.r"),
    site = await login("kiran.j"),
    deny = await login("swathi.g");
  const base = "proj/projects/LVR-A",
    p = await get(base);
  assert.equal(p.advanceToRecoverPaise, 2250000000);
  assert.equal(
    (await get("proj/projects/NH44-B")).advanceToRecoverPaise,
    5680000000,
  );
  const time = timeline(p, "2026-12-18");
  assert.deepEqual([time.gone, time.left, time.status], [70, 286, "Behind"]);
  assert.equal(timeline(p, "2027-10-12").left, -12);
  assert.equal(
    timeline(await get("proj/projects/NH44-B"), "2026-12-18").left,
    378,
  );
  assert.equal(
    time.dates.find(([k]) => k === "DLP · Whole project")[1],
    "2028-09-30",
  );
  assert.ok(time.dates.some(([, d]) => d === "12 months after handover"));
  assert.equal((await get(base + "/print")).signOff.length, 3);
  for (const tail of ["", "/history", "/print", "/eot", "/setup-check"])
    await deny(base + tail, "GET", undefined, 403);
  for (const tail of ["/amend", "/transitions", "/eot", "/milestones"])
    await site(base + tail, "POST", {}, 403);
  await get(base, "PATCH", p, 409);
  const pending = p.history.at(-1);
  assert.equal(pending.status, "SUBMITTED");
  await get("workflow/instances/" + pending.workflowId + "/withdraw", "POST", {
    action: "withdraw",
    comment: "Replace draft for review",
  });
  await get(base + "/amend", "POST", { reason: "bad" }, 422);
  const body = {
    newCompletion: "2027-12-31",
    reason: "Client design change",
    cause: "Design",
  };
  const e = await get(base + "/eot", "POST", body, 200, "eot");
  assert.deepEqual(e, await get(base + "/eot", "POST", body, 200, "eot"));
  assert.equal((await get(base + "/eot"))[0].asked_days, 92);
  assert.equal((await get(base)).contract.revisedCompletion, undefined);
  const event = (await get(base + "/history")).at(-1);
  assert.deepEqual(
    [event.status, event.reason, event.askedBy],
    ["SUBMITTED", "EOT: Client design change", "Sravani T"],
  );
  const act = (user, taskId) =>
    user("workflow/tasks/" + taskId + "/act", "POST", { action: "approve" });
  await pm("workflow/tasks/" + e.taskId + "/act", "POST", {
    action: "return",
    comment: "Confirm drawing release",
  });
  const sentBack = (await get(base + "/history")).at(-1);
  assert.equal(sentBack.status, "RETURNED");
  assert.equal(sentBack.remarks.at(-1).note, "Confirm drawing release");
  assert.ok(sentBack.canResubmit);
  await get(base + "/eot", "POST", body, 409);
  const submitted = await get(
    "workflow/instances/" + sentBack.workflowId + "/resubmit",
    "POST",
    { comment: "Release confirmed" },
  );
  const next = await act(pm, submitted.taskId);
  await act(pd, next.taskId);
  const updated = await get(base);
  assert.equal(updated.contract.revisedCompletion, body.newCompletion);
  assert.equal(updated.extensions.at(-1).granted_days, 92);
  assert.equal(updated.history.at(-1).approvedBy, "Mahesh R");
  assert.equal(
    difference(event.before.revisedCompletion, event.after.revisedCompletion),
    92,
  );
  const change = await get(base + "/amend", "POST", {
    reason: "Additional scope",
    changes: { valuePaise: 150400000000, retentionPct: 4 },
  });
  assert.equal((await get(base)).contract.valuePaise, p.originalPaise);
  let id = change.taskId;
  for (const who of [pm, await login("lakshmi.v"), pd, await login("ravi.s")])
    id = (await act(who, id)).taskId;
  const result = await get(base);
  assert.equal(result.originalPaise, 148000000000);
  assert.equal(result.contract.valuePaise, 150400000000);
  assert.equal(result.contract.retentionPct, 4);
  assert.equal(result.extensions.length, 2);
  assert.equal(result.history.at(-1).before.retentionPct, 5);
  assert.equal(result.history.at(-1).after.retentionPct, 4);
  assert.equal(db.prepare("SELECT count(*) n FROM proj_eot").get().n, 2);
  assert.deepEqual(
    (await get("core/record-files?entityType=proj_projects&entityId=LVR-A"))
      .rows ?? [],
    [],
  );
});
