import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { advance } from "./helpers/auth.js";
const path = "pay/components",
  projectId = "LVR-A",
  list = path + "?projectId=" + projectId;
const act = (who, taskId, action = "approve") =>
  who("workflow/tasks/" + taskId + "/act", "POST", {
    action,
    comment: "Review the component date",
  });
test("component master, history and revision check permission, project, input and feature flag", async () => {
  const maker = await login("swathi.g"),
    pm = await login("ramesh.p"),
    denied = await login("kiran.j");
  const all = await maker(path);
  assert.equal(all.rows.length, 18);
  assert.equal((await pm(path)).rows.length, 9);
  assert.equal(
    (await maker(list + "&type=deduction&q=provident")).rows[0].code,
    "PF",
  );
  const other = all.rows.find((x) => x.projectId !== projectId);
  const url = path + "/" + other.id;
  for (const [endpoint, method] of [
    [path + "?projectId=NH44-B", "GET"],
    [url + "/history", "GET"],
    [url + "/revisions", "POST"],
  ]) {
    for (const user of [pm, denied])
      await user(endpoint, method, method === "POST" ? {} : undefined, 403);
  }
  await maker(path + "?type=unknown", "GET", undefined, 422);
  await maker(path + "/bad/history", "GET", undefined, 422);
  await maker(url + "/history?projectId=" + projectId, "GET", undefined, 403);
  await maker(url + "/revisions", "POST", { projectId }, 403);
  const b = {
    revisionId: other.revisionId,
    reasonType: "CORRECTION",
    reason: "Correct the title",
    changes: { name: "Revised" },
  };
  for (const changes of [
    { order: -1 },
    { effectiveFrom: "2026-02-30" },
    { type: "other" },
    { code: "A" },
    { active: 1 },
    { calculation: "?" },
    {},
  ])
    await maker(url + "/revisions", "POST", { ...b, changes }, 422);
  await maker(url + "/revisions", "POST", { ...b, reason: "short" }, 422);
  await maker(url + "/revisions", "POST", { ...b, reasonType: "NO" }, 422);
  assert.equal((await maker(url + "/history")).rows.length, 1);
  const flag = db.prepare(
    "UPDATE core_feature_flags SET enabled=? WHERE flag='ff.mdm.p16608' AND scope='company'",
  );
  flag.run(0);
  try {
    await maker(list, "GET", undefined, 404);
    await maker(url + "/history", "GET", undefined, 404);
    await maker(url + "/revisions", "POST", b, 404);
  } finally {
    flag.run(1);
  }
});
test("HR_PAY send-back, resubmission and final approval only affect eligible runs and preserve frozen versions", async () => {
  advance(16 * 60 * 1000);
  const maker = await login("swathi.g"),
    hr = await login("suresh.k"),
    dir = await login("ravi.s");
  const basic = async () => (await maker(list + "&q=Basic")).rows[0];
  const old = await basic();
  const url = path + "/" + old.id;
  const b = {
    revisionId: old.revisionId,
    projectId,
    reasonType: "CORRECTION",
    reason: "Update the payroll definition",
    changes: {
      name: "Basic revised",
      effectiveFrom: "2026-12-20",
      pfWage: false,
    },
  };
  const runPath = "pay/pages/runs?projectId=" + projectId;
  const runs = async () => (await maker(runPath)).rows;
  const run = async (day) =>
    (await runs())
      .find((x) => x.effective_on === day)
      .componentVersions.find((x) => x.code === "BASIC");
  assert.deepEqual(await run("2026-11-30"), old);
  const key = crypto.randomUUID(),
    pending = await maker(url + "/revisions", "POST", b, 200, key);
  assert.deepEqual(
    await maker(url + "/revisions", "POST", b, 200, key),
    pending,
  );
  await maker(
    url + "/revisions",
    "POST",
    { ...b, changes: { active: false } },
    409,
    key,
  );
  await maker(url + "/revisions", "POST", b, 409);
  assert.equal(pending.status, "SUBMITTED");
  const instance = "workflow/instances/" + pending.workflowInstanceId;
  const first = await hr(instance);
  assert.equal(first.waitingWith.role, "HRMGR");
  assert.ok(first.details.pay.includes(b.changes.name));
  await act(hr, first.taskId, "return");
  assert.deepEqual(await basic(), old);
  const again = await maker(instance + "/resubmit", "POST", {});
  const second = await act(hr, again.taskId);
  assert.equal(second.waitingWith.role, "DIR");
  assert.deepEqual(await run("2026-12-31"), old);
  const draft = (await runs()).find((x) => x.effective_on === "2026-12-31");
  const frozen = "pay/pages/runs/" + draft.id;
  const sent = await maker(frozen + "/submit", "POST", {
    version: draft.version,
  });
  await act(dir, second.taskId);
  const current = await basic();
  assert.equal(current.revNo, 1);
  assert.equal(current.pfWage, false);
  assert.equal((await maker(url + "/history")).rows[1].supersededBy, 1);
  await maker(url + "/revisions", "POST", b, 409);
  assert.deepEqual(await run("2026-11-30"), old);
  assert.deepEqual(await run("2026-12-14"), old);
  await act(dir, (await act(hr, sent.taskId)).taskId);
  assert.deepEqual((await maker(frozen)).componentVersions[0], old);
  const next = await maker("pay/pages/runs", "POST", {
    projectId,
    title: "New pay",
    details: draft.details,
    effectiveOn: draft.effective_on,
  });
  assert.deepEqual(next.componentVersions[0], current);
  const stop = await maker(url + "/revisions", "POST", {
    ...b,
    revisionId: current.revisionId,
    changes: { active: false },
  });
  await act(
    dir,
    (
      await act(
        hr,
        (await hr("workflow/instances/" + stop.workflowInstanceId)).taskId,
      )
    ).taskId,
  );
  assert.equal(
    (await maker("pay/pages/runs/" + next.id)).componentVersions.some(
      (x) => x.code === "BASIC",
    ),
    false,
  );
  assert.deepEqual((await maker(frozen)).componentVersions[0], old);
});
